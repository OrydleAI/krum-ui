import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { useStream } from "@langchain/langgraph-sdk/react";
import { Client, type Message } from "@langchain/langgraph-sdk";
import { getConfig } from "@/lib/langgraph/config";
import { v4 as uuidv4 } from "uuid";
import type { 
  TodoItem, 
  StreamStateType, 
  Interrupt, 
  InterruptData,
  ApprovalCheckpoint, 
  AgentType, 
  WorkflowStatus,
  PendingToolCall,
  ToolCall,
} from "../lib/types/agent-state";
import { createClient } from "@/lib/langgraph/client";
import { useAuthContext } from "@/providers/langgraph-auth";
import {
  buildResumeRunStorageKey,
  buildStoppedStorageKey,
} from "@/lib/utils/initial-message";
import { 
  processMessagesWithToolCalls, 
  getAllToolCalls,
  type ProcessedMessage,
} from "@/lib/utils/tool-calls";
import { buildMessageExecutionContextMap } from "@/lib/utils/subagent-events";

const RUNTIME_DISABLED_MESSAGE =
  "Agent runtime is disabled in this environment.";

type CreatedRun = {
  runId: string;
  threadId: string;
};

type SendMessageOptions = {
  streamResumable?: boolean;
};

function getErrorMessage(error: any): string {
  const msg = error?.message || "";
  
  if (msg.includes('401') || msg.includes('authentication')) {
    return "Authentication failed. Please check your API keys.";
  }
  if (msg.includes('404') || msg.includes('not found')) {
    return "LangGraph deployment not found. Please check your deployment URL.";
  }
  if (msg.includes('CORS') || (error?.name === 'TypeError' && msg.includes('Failed to fetch'))) {
    return "Cannot connect to LangGraph server. Make sure it's running: langgraph dev";
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return "Network error. Please check your connection and deployment URL.";
  }
  return msg || "An error occurred while chatting";
}

function isRetryableError(error: any): boolean {
  const msg = error?.message || "";
  return msg.includes('network') || 
         msg.includes('fetch') || 
         msg.includes('connection') || 
         error?.code === 'NETWORK_ERROR';
}

function canUseSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
}

function clearStoppedMarker(threadId: string | null): void {
  if (!threadId || !canUseSessionStorage()) return;
  window.sessionStorage.removeItem(buildStoppedStorageKey(threadId));
}

function setStoppedMarker(threadId: string | null): void {
  if (!threadId || !canUseSessionStorage()) return;
  window.sessionStorage.setItem(buildStoppedStorageKey(threadId), "1");
}

function hasStoppedMarker(threadId: string | null): boolean {
  if (!threadId || !canUseSessionStorage()) return false;
  return window.sessionStorage.getItem(buildStoppedStorageKey(threadId)) === "1";
}

function isActiveTaskStatus(status: unknown): boolean {
  const normalized = String(status ?? "").toLowerCase();
  return normalized === "pending" ||
    normalized === "running" ||
    normalized === "in_progress" ||
    normalized === "queued";
}

export function useChat(
  threadId: string | null,
  setThreadId: (
    value: string | ((old: string | null) => string | null) | null,
  ) => void,
  onTodosUpdate: (todos: TodoItem[]) => void,
  onFilesUpdate: (files: Record<string, string>) => void,
  projectId?: number | null,
  enabled: boolean = true,
) {
  const deployment = useMemo(() => {
    if (!enabled) return null;
    return getConfig();
  }, [enabled]);
  const { session } = useAuthContext();
  const accessToken = process.env.NEXT_PUBLIC_LANGGRAPH_API_KEY || "demo-token";

  const [chatError, setChatError] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [shouldRetry, setShouldRetry] = useState(false);
  const [isStopped, setIsStopped] = useState(false);
  const [lastCreatedRun, setLastCreatedRun] = useState<CreatedRun | null>(null);
  const [reconnectBlockedByStop, setReconnectBlockedByStop] = useState(false);
  
  // Interrupt/Approval state
  const [pendingInterrupt, setPendingInterrupt] = useState<Interrupt | null>(null);
  const [approvalCheckpoints, setApprovalCheckpoints] = useState<ApprovalCheckpoint[]>([]);
  const [isWaitingApproval, setIsWaitingApproval] = useState(false);
  
  // Agent tracking state
  const [currentAgent, setCurrentAgent] = useState<AgentType | null>(null);
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus | null>(null);
  const [pendingToolCall, setPendingToolCall] = useState<PendingToolCall | null>(null);
  const previousProcessedMessagesRef = useRef<ProcessedMessage[]>([]);
  const messageExecutionContextsRef = useRef<Map<string, {
    sourceNode?: string;
    parentTaskId?: string;
    parentSubagentType?: string;
  }>>(new Map());

  const agentId = useMemo(() => {
    if (!enabled) {
      return "__disabled__";
    }

    if (!deployment?.agentId) {
      throw new Error(`No agent ID configured in environment`);
    }
    return deployment.agentId;
  }, [deployment, enabled]);

  // Ref to store current client for resume operations
  const clientRef = useRef(
    enabled
      ? createClient(accessToken || "")
      : new Client({ apiUrl: "http://127.0.0.1:1", apiKey: "" }),
  );
  const joinedRunRef = useRef<string | null>(null);

  // Update client ref when access token changes
  useEffect(() => {
    if (!enabled) return;
    clientRef.current = createClient(accessToken || "");
  }, [accessToken, enabled]);

  useEffect(() => {
    if (!enabled) {
      setReconnectBlockedByStop(false);
      return;
    }

    setReconnectBlockedByStop(hasStoppedMarker(threadId));
  }, [enabled, threadId]);

  // Add retry effect
  useEffect(() => {
    if (!enabled) {
      setShouldRetry(false);
      setRetryCount(0);
      return;
    }

    if (shouldRetry && retryCount < 3) {
      const retryDelay = Math.min(1000 * Math.pow(2, retryCount), 5000);
      const timer = setTimeout(() => {
        console.log(`Retrying connection attempt ${retryCount + 1}/3`);
        setRetryCount(prev => prev + 1);
        setShouldRetry(false);
        setChatError(null);
      }, retryDelay);

      return () => clearTimeout(timer);
    }
  }, [shouldRetry, retryCount, enabled]);

  const handleUpdateEvent = useCallback(
    (data: { [node: string]: Partial<StreamStateType> }) => {
      const validAgents = new Set(['supervisor', 'pm', 'architect', 'engineer']);
      
      Object.entries(data).forEach(([nodeName, nodeData]) => {
        if (nodeData?.todos) onTodosUpdate(nodeData.todos);
        if (nodeData?.files) onFilesUpdate(nodeData.files);
        
        // Track current agent from node name or state
        const nodeAgent = nodeName?.toLowerCase();
        if (validAgents.has(nodeAgent)) {
          setCurrentAgent(nodeAgent as AgentType);
        }
        if (nodeData?.current_agent) {
          setCurrentAgent(nodeData.current_agent as AgentType);
        }
        // Track next_agent from state
        if (nodeData?.next_agent && nodeData.next_agent !== 'FINISH') {
          setCurrentAgent(nodeData.next_agent as AgentType);
        }
        // Track pending_tool_call
        if (nodeData?.pending_tool_call) {
          setPendingToolCall(nodeData.pending_tool_call as PendingToolCall);
        } else if (nodeData?.agent_needs_continue === false) {
          setPendingToolCall(null);
        }
        // Check for approval requirement (for future HITL support)
        if (nodeData?.requires_human_approval) {
          setIsWaitingApproval(nodeData.requires_human_approval);
        }
      });
    },
    [onTodosUpdate, onFilesUpdate],
  );

  const stream = useStream<StreamStateType>({
    assistantId: agentId,
    client: clientRef.current,
    reconnectOnMount: enabled && !reconnectBlockedByStop,
    threadId: enabled ? (threadId ?? null) : null,
    fetchStateHistory: true,
    onUpdateEvent: handleUpdateEvent,
    onThreadId: setThreadId,
    onCreated: (run: any) => {
      if (!run?.run_id || !run?.thread_id) return;

      const createdRun = { runId: run.run_id as string, threadId: run.thread_id as string };
      setLastCreatedRun(createdRun);
      setIsStopped(false);
      clearStoppedMarker(createdRun.threadId);
      setReconnectBlockedByStop(false);

      if (canUseSessionStorage()) {
        window.sessionStorage.setItem(
          buildResumeRunStorageKey(createdRun.threadId),
          createdRun.runId,
        );
      }
    },
    onFinish: (_: unknown, run: any) => {
      const finishedThreadId = (run?.thread_id as string | undefined) ?? threadId ?? null;
      if (!finishedThreadId || !canUseSessionStorage()) return;
      window.sessionStorage.removeItem(buildResumeRunStorageKey(finishedThreadId));
    },
    defaultHeaders: {
      "x-auth-scheme": "langsmith",
    },
    onError: (error: any) => {
      if (!enabled) return;
      console.error("Stream error:", error);
      setChatError(getErrorMessage(error));
      
      if (retryCount < 3 && isRetryableError(error)) {
        setShouldRetry(true);
      }
    },
  });

  // Check for interrupts in stream state
  useEffect(() => {
    const checkForInterrupts = async () => {
      if (!enabled) return;
      if (!threadId || !projectId) return;
      
      try {
        const state = await clientRef.current.threads.getState(threadId);
        
        // Update from values (krum-langgraph uses next_agent instead of current_agent)
        if (state.values) {
          const values = state.values as unknown as StreamStateType;
          // Map next_agent to currentAgent
          if (values.next_agent && values.next_agent !== 'FINISH') {
            setCurrentAgent(values.next_agent as AgentType);
          }
          if (values.requires_human_approval !== undefined) {
            setIsWaitingApproval(values.requires_human_approval);
          }
        }
        
        // Check for pending interrupts
        // @ts-ignore - interrupts might not be typed in SDK
        if (state.tasks && Array.isArray(state.tasks)) {
          // @ts-ignore
          const interruptTasks = state.tasks.filter((task: any) => 
            task.interrupts && task.interrupts.length > 0
          );
          
          if (interruptTasks.length > 0) {
            // @ts-ignore
            const interrupt = interruptTasks[0].interrupts[0];
            const interruptValue = interrupt.value as InterruptData | undefined;
            
            setPendingInterrupt({
              id: interrupt.id || `interrupt-${Date.now()}`,
              value: interruptValue || {} as InterruptData,
              resumable: interrupt.resumable ?? true,
              ns: interrupt.ns,
            });
            setIsWaitingApproval(true);
            
            // Create approval checkpoint from interrupt
            if (interruptValue?.type === 'approval' && interruptValue?.agent) {
              const checkpoint: ApprovalCheckpoint = {
                id: interrupt.id || `checkpoint-${Date.now()}`,
                agentName: interruptValue.agent,
                agentOutput: interruptValue.full_content || interruptValue.content || 'No content',
                timestamp: new Date(),
                status: "pending",
                interruptId: interrupt.id,
              };
              
              setApprovalCheckpoints(prev => {
                // Avoid duplicates
                if (prev.some(cp => cp.id === checkpoint.id)) {
                  return prev;
                }
                return [...prev, checkpoint];
              });
            }
          } else {
            setPendingInterrupt(null);
          }
        }
      } catch (error) {
        console.error("Error checking for interrupts:", error);
      }
    };

    // Check for interrupts when stream stops loading
    if (enabled && !stream.isLoading && threadId) {
      checkForInterrupts();
    }
  }, [stream.isLoading, threadId, projectId, enabled]);

  // Reset retry count on successful connection
  useEffect(() => {
    if (!chatError && !stream.isLoading && retryCount > 0) {
      setRetryCount(0);
    }
  }, [chatError, stream.isLoading, retryCount]);

  useEffect(() => {
    if (!enabled || !threadId || reconnectBlockedByStop) return;
    if (!canUseSessionStorage()) return;

    const storedRunId = window.sessionStorage.getItem(buildResumeRunStorageKey(threadId));
    if (!storedRunId || joinedRunRef.current === storedRunId) return;

    const maybeJoin = async () => {
      try {
        const state = await clientRef.current.threads.getState(threadId);
        const tasks = Array.isArray((state as any)?.tasks) ? (state as any).tasks : [];

        const hasMatchingActiveTask = tasks.some((task: any) => {
          const taskRunId = task?.run_id ?? task?.id;
          return taskRunId === storedRunId && isActiveTaskStatus(task?.status);
        });

        const hasAnyActiveTask = tasks.some((task: any) => isActiveTaskStatus(task?.status));
        if (!hasMatchingActiveTask && !hasAnyActiveTask) {
          window.sessionStorage.removeItem(buildResumeRunStorageKey(threadId));
          return;
        }

        const joinStream = (stream as any).joinStream;
        if (typeof joinStream !== "function") return;

        joinStream(storedRunId);
        joinedRunRef.current = storedRunId;
      } catch (error) {
        console.warn("Failed to validate/join stored run, clearing resume key", error);
        window.sessionStorage.removeItem(buildResumeRunStorageKey(threadId));
      }
    };

    void maybeJoin();
  }, [enabled, reconnectBlockedByStop, stream, threadId]);

  const sendMessage = useCallback(
    (message: string, options?: SendMessageOptions) => {
      if (!enabled) {
        setChatError(RUNTIME_DISABLED_MESSAGE);
        return;
      }

      setChatError(null);
      clearStoppedMarker(threadId);
      setReconnectBlockedByStop(false);
      setIsStopped(false);
      setLastMessage(message);
      setPendingInterrupt(null);
      setIsWaitingApproval(false);

      const humanMessage: Message = {
        id: uuidv4(),
        type: "human",
        content: message,
      };
      
      try {
        stream.submit(
          { 
            messages: [humanMessage],
          },
          {
            optimisticValues(prev) {
              const prevMessages = prev.messages ?? [];
              const newMessages = [...prevMessages, humanMessage];
              return { 
                ...prev, 
                messages: newMessages,
              };
            },
            config: {
              recursion_limit: 100,
              configurable: {
                project_id: projectId,  // Pass in configurable - accessible via get_config()
              },
            },
            streamSubgraphs: true,
            streamResumable: options?.streamResumable ?? true,
            streamSubgraphs: true,
          },
        );
      } catch (error: any) {
        console.error("Failed to send message:", error);
        setChatError(error.message || "Failed to send message");
      }
    },
    [stream, enabled, projectId, threadId],
  );

  /**
   * Resume workflow from an interrupt (approve/reject/provide value)
   */
  const resumeFromInterrupt = useCallback(
    async (resumeValue: boolean | string | Record<string, any>, feedback?: string) => {
      if (!enabled) {
        setChatError(RUNTIME_DISABLED_MESSAGE);
        return;
      }

      if (!threadId || !pendingInterrupt) {
        console.error("Cannot resume: no thread or pending interrupt");
        return;
      }

      setChatError(null);
      clearStoppedMarker(threadId);
      setReconnectBlockedByStop(false);
      setIsStopped(false);
      
      try {
        // Update the checkpoint status optimistically
        const checkpointId = pendingInterrupt.id;
        if (checkpointId) {
          const approved = typeof resumeValue === 'boolean' ? resumeValue : true;
          
          setApprovalCheckpoints(prev =>
            prev.map(cp =>
              cp.id === checkpointId || cp.interruptId === checkpointId
                ? { ...cp, status: approved ? "approved" : "rejected", feedback }
                : cp
            )
          );
        }

        // Prepare resume value - for approvals, it's typically a boolean
        // For edits, it might be an object with edited_content
        let finalResumeValue = resumeValue;
        
        if (feedback && typeof resumeValue === 'boolean') {
          // Include feedback in resume value if provided
          finalResumeValue = {
            approved: resumeValue,
            feedback: feedback
          };
        }

        // Resume the workflow using the stream
        stream.submit(
          null,  // No new input - state restored from checkpoint
          {
            command: {
              resume: finalResumeValue
            },
            config: {
              recursion_limit: 100,
              configurable: {
                project_id: projectId,  // Re-pass project_id on resume
              },
            },
            streamSubgraphs: true,
          }
        );
        
        // Clear pending interrupt
        setPendingInterrupt(null);
        setIsWaitingApproval(false);
        
      } catch (error: any) {
        console.error("Failed to resume from interrupt:", error);
        setChatError(error.message || "Failed to resume workflow");
      }
    },
    [threadId, pendingInterrupt, stream, projectId, enabled],
  );

  /**
   * Approve the current pending interrupt
   */
  const approveInterrupt = useCallback(
    (feedback?: string) => {
      return resumeFromInterrupt(true, feedback);
    },
    [resumeFromInterrupt],
  );

  /**
   * Reject the current pending interrupt
   */
  const rejectInterrupt = useCallback(
    (feedback?: string) => {
      return resumeFromInterrupt(false, feedback);
    },
    [resumeFromInterrupt],
  );

  const stopStream = useCallback(() => {
    if (!enabled) return;
    stream.stop();
    setIsStopped(true);
    setStoppedMarker(threadId);
    setReconnectBlockedByStop(true);
  }, [stream, enabled, threadId]);

  /**
   * Resume a stopped workflow by submitting null input
   * This continues from the last checkpoint
   */
  const resumeWorkflow = useCallback(() => {
    if (!enabled) {
      setChatError(RUNTIME_DISABLED_MESSAGE);
      return;
    }

    if (!threadId) {
      console.error("Cannot resume: no thread");
      return;
    }
    
    setIsStopped(false);
    setChatError(null);
    clearStoppedMarker(threadId);
    setReconnectBlockedByStop(false);
    
    // Submit null to continue from last checkpoint
    stream.submit(null, {
      config: {
        recursion_limit: 100,
        configurable: {
          project_id: projectId,  // Re-pass project_id on resume
        },
      },
      streamSubgraphs: true,
    });
  }, [threadId, stream, projectId, enabled]);

  const retryConnection = useCallback(() => {
    if (!enabled) {
      setChatError(RUNTIME_DISABLED_MESSAGE);
      return;
    }

    console.log("Manual retry connection triggered");
    setChatError(null);
    setRetryCount(0);
    setShouldRetry(true);
  }, [enabled]);

  /**
   * Get current pending checkpoint for approval UI
   */
  const getPendingCheckpoint = useCallback((): ApprovalCheckpoint | null => {
    return approvalCheckpoints.find(cp => cp.status === "pending") || null;
  }, [approvalCheckpoints]);

  /**
   * Process messages with tool calls - extracts tool calls from AI messages
   * and matches tool results. Tool calls persist with their status.
   */
  const processedMessages = useMemo<ProcessedMessage[]>(() => {
    const nextProcessedMessages = processMessagesWithToolCalls(stream.messages, {
      interrupted: Boolean(stream.interrupt),
      previousProcessedMessages: previousProcessedMessagesRef.current,
    });
    previousProcessedMessagesRef.current = nextProcessedMessages;
    return nextProcessedMessages;
  }, [stream.messages, stream.interrupt]);

  /**
   * Flat array of all tool calls with their current status
   */
  const allToolCalls = useMemo<ToolCall[]>(() => {
    return getAllToolCalls(processedMessages);
  }, [processedMessages]);

  const messageExecutionContexts = useMemo(() => {
    const computed = buildMessageExecutionContextMap(
      processedMessages,
      stream.getMessagesMetadata,
    );
    const merged = new Map(messageExecutionContextsRef.current);
    const activeMessageIds = new Set<string>();

    for (let index = 0; index < processedMessages.length; index += 1) {
      const processedMessage = processedMessages[index];
      const message = processedMessage.message;
      const messageId = message.id ?? `${message.type}-${index}`;
      activeMessageIds.add(messageId);

      const nextContext = computed.get(messageId);
      const previousContext = merged.get(messageId);
      if (!nextContext) continue;

      merged.set(messageId, {
        sourceNode: nextContext.sourceNode ?? previousContext?.sourceNode,
        parentTaskId: nextContext.parentTaskId ?? previousContext?.parentTaskId,
        parentSubagentType:
          nextContext.parentSubagentType ?? previousContext?.parentSubagentType,
      });
    }

    for (const existingId of Array.from(merged.keys())) {
      if (!activeMessageIds.has(existingId)) {
        merged.delete(existingId);
      }
    }

    messageExecutionContextsRef.current = merged;
    return new Map(merged);
  }, [processedMessages, stream.getMessagesMetadata]);

  return {
    // Message state
    messages: stream.messages,
    processedMessages,
    allToolCalls,
    isLoading: stream.isLoading,
    sendMessage,
    stopStream,
    resumeWorkflow,
    isStopped,
    chatError,
    lastMessage,
    retryConnection,
    isRetrying: shouldRetry,
    lastCreatedRun,
    reconnectBlockedByStop,
    
    // Interrupt/Approval state
    pendingInterrupt,
    approvalCheckpoints,
    isWaitingApproval,
    approveInterrupt,
    rejectInterrupt,
    resumeFromInterrupt,
    getPendingCheckpoint,
    
    // Agent state
    currentAgent,
    workflowStatus,
    
    // Single tool call pattern - current tool being executed
    pendingToolCall,
    
    // Stream state access
    streamState: stream.values,

    // Stream utilities used for message source attribution
    stream,
    getMessagesMetadata: stream.getMessagesMetadata,
    messageExecutionContexts,
    // Backward-compatible alias for timeline consumers.
    subagentEvents: messageExecutionContexts,
  };
}
