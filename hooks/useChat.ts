import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { useStream } from "@langchain/langgraph-sdk/react";
import { Client, type Message } from "@langchain/langgraph-sdk";
import type { SubagentStream } from "@langchain/langgraph-sdk/react";
import { getConfig } from "@/lib/langgraph/config";
import { v4 as uuidv4 } from "uuid";
import type {
  TodoItem,
  StreamStateType,
  Interrupt,
  InterruptData,
  ApprovalCheckpoint,
  AgentType,
  PendingToolCall,
  ToolCall,
  MessageExecutionContext,
} from "../lib/types/agent-state";
import { createClient } from "@/lib/langgraph/client";
import { useAuthContext } from "@/providers/langgraph-auth";
import {
  buildResumeRunStorageKey,
  buildStoppedStorageKey,
} from "@/lib/utils/initial-message";
import type { ProcessedMessage } from "@/lib/utils/tool-calls";
import { buildMessageExecutionContextMap } from "@/lib/utils/subagent-events";
import { updateThreadActivity } from "@/lib/actions/threads";
import { extractStringFromMessageContent } from "@/lib/utils";

const RUNTIME_DISABLED_MESSAGE =
  "Agent runtime is disabled in this environment.";

const VALID_AGENT_NAMES = new Set(["supervisor", "pm", "architect", "engineer", "diagram"]);

type CreatedRun = {
  runId: string;
  threadId: string;
};

type SendMessageOptions = {
  streamResumable?: boolean;
};

function getErrorMessage(error: any): string {
  const msg = error?.message || "";
  const status = error?.status || error?.statusCode || 0;
  
  if (status === 401 || msg.includes('401') || msg.includes('authentication')) {
    return "Authentication failed. Check NEXT_PUBLIC_LANGGRAPH_API_KEY in .env.local.";
  }
  if (status === 404 || msg.includes('404') || msg.includes('not found')) {
    return `Assistant not found. Check NEXT_PUBLIC_LANGGRAPH_AGENT_ID (should match langgraph.json graph name, e.g. "krum-agent").`;
  }
  if (status === 422 || msg.includes('422')) {
    return "Invalid request to LangGraph server. Check your graph configuration.";
  }
  if (msg.includes('CORS') || (error?.name === 'TypeError' && msg.includes('Failed to fetch'))) {
    return "Cannot connect to LangGraph server. Make sure it's running: langgraph dev";
  }
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('connect')) {
    return "Cannot reach LangGraph server. Ensure it's running at the configured deployment URL.";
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
  
  // Network connectivity state
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [staleTimeRemaining, setStaleTimeRemaining] = useState<number | null>(null);
  
  // Interrupt/Approval state
  const [pendingInterrupt, setPendingInterrupt] = useState<Interrupt | null>(null);
  const [approvalCheckpoints, setApprovalCheckpoints] = useState<ApprovalCheckpoint[]>([]);
  const [isWaitingApproval, setIsWaitingApproval] = useState(false);
  
  const [currentAgent, setCurrentAgent] = useState<AgentType | null>(null);
  const [pendingToolCall, setPendingToolCall] = useState<PendingToolCall | null>(null);
  const messageExecutionContextsRef = useRef<Map<string, {
    sourceNode?: string;
    parentTaskId?: string;
    parentSubagentType?: string;
  }>>(new Map());

  // Local queue tracking (SDK v1.7 doesn't expose stream.queue)
  const [queuedMessages, setQueuedMessages] = useState<Array<{ id: string; content: string }>>([]);

  // Message preservation: caches processed messages so interrupted/dropped
  // AI messages stay visible after multitaskStrategy "interrupt" replaces the run.
  const prevProcessedRef = useRef<Map<string, { message: Message; toolCalls: ToolCall[] }>>(new Map());

  // Subgraph reload: stores internal messages fetched from subgraph checkpoints
  const subgraphMessagesRef = useRef<Map<string, Message[]>>(new Map());
  const [subgraphReloadTick, setSubgraphReloadTick] = useState(0);
  const subgraphFetchedRef = useRef<Set<string>>(new Set());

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
      setIsStopped(false);
      return;
    }

    const stopped = hasStoppedMarker(threadId);
    setReconnectBlockedByStop(stopped);
    setIsStopped(stopped);
    // Clear message preservation cache on thread switch
    prevProcessedRef.current.clear();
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

  // handleUpdateEvent — matches master branch pattern.
  // Direct setState calls are safe here: React 18 batches updates from
  // event callbacks, and the SDK calls onUpdateEvent during stream event
  // processing (not during render).
  const handleUpdateEvent = useCallback(
    (data: { [node: string]: Partial<StreamStateType> }) => {
      Object.entries(data).forEach(([nodeName, nodeData]) => {
        if (nodeData?.todos) onTodosUpdate(nodeData.todos);
        if (nodeData?.files) onFilesUpdate(nodeData.files);

        const nodeAgent = nodeName?.toLowerCase();
        if (VALID_AGENT_NAMES.has(nodeAgent)) {
          setCurrentAgent(nodeAgent as AgentType);
        }
        if (nodeData?.current_agent) {
          setCurrentAgent(nodeData.current_agent as AgentType);
        }
        if (nodeData?.next_agent && nodeData.next_agent !== 'FINISH') {
          setCurrentAgent(nodeData.next_agent as AgentType);
        }
        if (nodeData?.pending_tool_call) {
          setPendingToolCall(nodeData.pending_tool_call as PendingToolCall);
        } else if (nodeData?.agent_needs_continue === false) {
          setPendingToolCall(null);
        }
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
    // NOTE: filterSubagentMessages is intentionally OFF. When enabled, the SDK
    // silently drops messages for the first subagent due to a registration timing
    // gap (SubagentManager.registerFromToolCalls hasn't fired yet when messages
    // arrive). Keeping it off means all messages stay in stream.messages and our
    // manual attribution (buildMessageExecutionContextMap + nestedMessages) handles
    // routing. The SDK still tracks subagent status via updates events.
    subagentToolNames: ["task"],
    // Batch rapid state updates to prevent render storms during streaming.
    // Official SDK option: https://docs.langchain.com/oss/javascript/langchain/streaming/frontend
    throttle: 50,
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
    // Deep agent options (filterSubagentMessages, subagentToolNames) are not in
    // the base UseStreamOptions type — cast needed until SDK exports the overload.
  } as any);

  // Network online/offline listener — auto-retry on reconnect
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOnline = () => {
      setIsOffline(false);
      // Auto-retry when network comes back if there was a connection error
      if (chatError && retryCount < 3) {
        console.log("Network restored — auto-retrying connection");
        setChatError(null);
        setShouldRetry(true);
      }
    };
    const handleOffline = () => {
      setIsOffline(true);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [chatError, retryCount]);

  // Stale stream detection: if isLoading stays true for 5+ minutes with
  // no new messages, force-stop so the UI doesn't appear stuck forever.
  const STALE_TIMEOUT_SECS = 5 * 60;
  const staleStreamTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const staleCountdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const staleDeadlineRef = useRef<number | null>(null);
  const lastMessageCountRef = useRef(0);

  // Stale stream detection — only depends on isLoading (NOT stream.messages.length).
  // Message count is checked inside the timeout callback via ref to avoid re-render loops.
  useEffect(() => {
    const clearTimers = () => {
      if (staleStreamTimerRef.current) {
        clearTimeout(staleStreamTimerRef.current);
        staleStreamTimerRef.current = null;
      }
      if (staleCountdownRef.current) {
        clearInterval(staleCountdownRef.current);
        staleCountdownRef.current = null;
      }
      staleDeadlineRef.current = null;
    };

    clearTimers();
    setStaleTimeRemaining(null);

    if (!stream.isLoading) {
      return;
    }

    // Snapshot current message count when loading starts
    lastMessageCountRef.current = stream.messages?.length ?? 0;

    const deadline = Date.now() + STALE_TIMEOUT_SECS * 1000;
    staleDeadlineRef.current = deadline;
    setStaleTimeRemaining(STALE_TIMEOUT_SECS);

    staleCountdownRef.current = setInterval(() => {
      if (!staleDeadlineRef.current) return;
      const remaining = Math.max(0, Math.ceil((staleDeadlineRef.current - Date.now()) / 1000));
      setStaleTimeRemaining(remaining);
      if (remaining <= 0 && staleCountdownRef.current) {
        clearInterval(staleCountdownRef.current);
        staleCountdownRef.current = null;
      }
    }, 1000);

    staleStreamTimerRef.current = setTimeout(() => {
      const latestCount = stream.messages?.length ?? 0;
      if (stream.isLoading && latestCount === lastMessageCountRef.current) {
        console.warn("Stale stream detected — no new messages for 5 minutes. Stopping.");
        stream.stop();
        setChatError("Stream appears stale — no activity for 5 minutes. Click retry to reconnect.");
      }
      clearTimers();
      setStaleTimeRemaining(null);
    }, STALE_TIMEOUT_SECS * 1000);

    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream.isLoading]);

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
            const rawValue = interrupt.value as any;
            
            // Normalize: deepagents HITL sends HITLRequest {action_requests, review_configs}
            // Legacy format sends InterruptData {type, agent, ...}
            let interruptValue: InterruptData;
            if (rawValue?.action_requests && Array.isArray(rawValue.action_requests)) {
              // HITLRequest format from HumanInTheLoopMiddleware
              const actions = rawValue.action_requests as Array<{name: string; args: Record<string, any>; description?: string}>;
              const toolNames = actions.map((a: {name: string}) => a.name).join(', ');
              const description = actions.map((a: {description?: string; name: string; args: Record<string, any>}) =>
                a.description || `Tool: ${a.name}\nArgs: ${JSON.stringify(a.args)}`
              ).join('\n\n');
              interruptValue = {
                type: 'approval',
                agent: 'engineer' as AgentType,
                question: `Approve ${toolNames}?`,
                content: description,
                full_content: description,
                context: { hitl_request: rawValue },
                timestamp: new Date().toISOString(),
                instructions: `The agent wants to execute: ${toolNames}. Review the details and approve or reject.`,
              };
            } else {
              interruptValue = (rawValue || {}) as InterruptData;
            }
            
            setPendingInterrupt({
              id: interrupt.id || `interrupt-${Date.now()}`,
              value: interruptValue,
              resumable: interrupt.resumable ?? true,
              ns: interrupt.ns,
            });
            setIsWaitingApproval(true);
            
            // Create approval checkpoint from interrupt
            if (interruptValue?.type === 'approval') {
              const checkpoint: ApprovalCheckpoint = {
                id: interrupt.id || `checkpoint-${Date.now()}`,
                agentName: interruptValue.agent || 'engineer',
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

  // Store stream ref for join logic to avoid depending on unstable `stream` object
  const streamRef = useRef(stream);
  streamRef.current = stream;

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

        const joinStream = (streamRef.current as any).joinStream;
        if (typeof joinStream !== "function") return;

        joinStream(storedRunId);
        joinedRunRef.current = storedRunId;
      } catch (error) {
        console.warn("Failed to validate/join stored run, clearing resume key", error);
        window.sessionStorage.removeItem(buildResumeRunStorageKey(threadId));
      }
    };

    void maybeJoin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, reconnectBlockedByStop, threadId]);

  /**
   * Check if any subagents are currently running.
   */
  const hasActiveSubagents = useCallback((): boolean => {
    const currentSubagents = (stream as any).subagents as Map<string, SubagentStream> | undefined;
    if (!currentSubagents) return false;
    for (const [, sub] of currentSubagents) {
      if (sub.status === "running") return true;
    }
    return false;
  }, [stream]);

  /**
   * Cancel the active run and persist the in-flight AI message to the
   * thread state via updateState.
   *
   * Only used for mid-generation (supervisor's model node producing tokens).
   * For mid-task-call (subagents running), LangGraph automatically persists
   * subgraph state — use multitaskStrategy: "interrupt" instead, which
   * preserves all completed node checkpoints including subgraph progress.
   *
   * Must be awaited before submitting a new message or resuming.
   */
  const cancelAndPersistPartial = useCallback(async (): Promise<void> => {
    if (!threadId || !stream.isLoading) return;

    const msgs = stream.messages;
    const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;

    // Stop stream — this calls client.runs.cancel() on the server
    stream.stop();

    // Persist the partial AI message into the thread state so the next
    // run sees it. asNode: "model" tells LangGraph this message came
    // from the model node.
    if (lastMsg?.type === "ai" && threadId) {
      try {
        await clientRef.current.threads.updateState(threadId, {
          values: { messages: [lastMsg] },
          asNode: "model",
        });
      } catch (error) {
        console.warn("[useChat] Failed to persist partial AI message:", error);
      }
    }
  }, [threadId, stream]);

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

      const doSubmit = (): void => {
        try {
          console.log(`[useChat] Submitting to assistant="${agentId}" project=${projectId} thread=${threadId || "new"}`);
          stream.submit(
            { messages: [humanMessage] },
            {
              multitaskStrategy: "interrupt",
              optimisticValues(prev) {
                return { ...prev, messages: [...(prev.messages ?? []), humanMessage] };
              },
              config: {
                recursion_limit: 100,
                configurable: { project_id: projectId },
              },
              streamSubgraphs: true,
              streamResumable: options?.streamResumable ?? true,
            },
          );

          if (threadId && projectId) {
            updateThreadActivity(threadId, projectId, 0).catch(() => {});
          }
        } catch (error: any) {
          console.error("Failed to send message:", error);
          setChatError(error.message || "Failed to send message");
        }
      };

      // Mid-generation (no subagents): cancel + persist partial AI message
      // before submitting so the agent has context of what it was generating.
      if (stream.isLoading && !hasActiveSubagents()) {
        cancelAndPersistPartial().then(doSubmit).catch(doSubmit);
      } else {
        doSubmit();
      }
    },
    [stream, enabled, projectId, threadId, cancelAndPersistPartial, hasActiveSubagents],
  );

  /**
   * Send a message with an explicit multitask strategy.
   * Used when the user sends while an agent is already running.
   */
  const sendMessageWithStrategy = useCallback(
    (message: string, strategy: "interrupt" | "enqueue") => {
      if (!enabled) {
        setChatError(RUNTIME_DISABLED_MESSAGE);
        return;
      }

      setChatError(null);
      clearStoppedMarker(threadId);
      setReconnectBlockedByStop(false);
      setIsStopped(false);
      setLastMessage(message);

      const msgId = uuidv4();
      const humanMessage: Message = {
        id: msgId,
        type: "human",
        content: message,
      };

      if (strategy === "enqueue") {
        setQueuedMessages(prev => [...prev, { id: msgId, content: message }]);
        return;
      }

      const doSubmit = (): void => {
        try {
          stream.submit(
            { messages: [humanMessage] },
            {
              multitaskStrategy: "interrupt",
              optimisticValues(prev) {
                return { ...prev, messages: [...(prev.messages ?? []), humanMessage] };
              },
              config: {
                recursion_limit: 100,
                configurable: { project_id: projectId },
              },
              streamSubgraphs: true,
              streamResumable: true,
            },
          );

          if (threadId && projectId) {
            updateThreadActivity(threadId, projectId, 0).catch(() => {});
          }
        } catch (error: any) {
          console.error("Failed to send message:", error);
          setChatError(error.message || "Failed to send message");
        }
      };

      if (stream.isLoading && !hasActiveSubagents()) {
        cancelAndPersistPartial().then(doSubmit).catch(doSubmit);
      } else {
        doSubmit();
      }
    },
    [stream, enabled, projectId, threadId, cancelAndPersistPartial, hasActiveSubagents],
  );

  const removeQueuedMessage = useCallback((id: string) => {
    setQueuedMessages(prev => prev.filter(m => m.id !== id));
  }, []);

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

        // Prepare resume value for HumanInTheLoopMiddleware.
        // HITL expects: { decisions: [{ type: "approve" }] } or
        //               { decisions: [{ type: "reject", message?: "..." }] }
        // One decision per action_request in the original HITLRequest.
        let finalResumeValue: any;
        const isHitlInterrupt = pendingInterrupt.value?.context?.hitl_request;
        
        if (isHitlInterrupt) {
          const actionCount = isHitlInterrupt.action_requests?.length || 1;
          const approved = typeof resumeValue === 'boolean' ? resumeValue : true;
          
          if (approved) {
            const decisions = Array.from({ length: actionCount }, () => ({ type: "approve" as const }));
            finalResumeValue = { decisions };
          } else {
            const message = feedback || "User rejected the operation.";
            const decisions = Array.from({ length: actionCount }, () => ({ type: "reject" as const, message }));
            finalResumeValue = { decisions };
          }
        } else {
          // Legacy/generic interrupt format
          finalResumeValue = resumeValue;
          if (feedback && typeof resumeValue === 'boolean') {
            finalResumeValue = { approved: resumeValue, feedback };
          }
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

    if (!hasActiveSubagents()) {
      // Mid-generation: cancel and persist partial AI message via updateState.
      cancelAndPersistPartial().catch(() => {});
    } else {
      // Mid-task-call: cancel the run. LangGraph preserves subgraph checkpoints.
      stream.stop();
    }

    setIsStopped(true);
    setStoppedMarker(threadId);
    setReconnectBlockedByStop(true);
  }, [enabled, threadId, stream, cancelAndPersistPartial, hasActiveSubagents]);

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

    // Start a new run with null input — continues from the last checkpoint.
    // Must use multitaskStrategy: "interrupt" because the server defaults
    // to "enqueue" which queues behind the cancelled run and never executes.
    stream.submit(null, {
      multitaskStrategy: "interrupt",
      config: {
        recursion_limit: 100,
        configurable: {
          project_id: projectId,
        },
      },
      streamSubgraphs: true,
      streamResumable: true,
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

  // SDK-native subagent APIs — with filterSubagentMessages: true and
  // throttle: 50, accessing these directly is safe (no render loops).
  // The SDK tracks subagent state automatically from messages-tuple events.
  const subagents = (stream as any).subagents as Map<string, SubagentStream> | undefined;
  const activeSubagents = (stream as any).activeSubagents as SubagentStream[] | undefined;
  const sdkGetSubagentsByMessage = useCallback(
    (messageId: string): SubagentStream[] => {
      const fn = (stream as any).getSubagentsByMessage as
        | ((id: string) => SubagentStream[])
        | undefined;
      return fn?.(messageId) ?? [];
    },
    [stream],
  );
  // Use ref for getToolCalls to avoid recreating processedMessages on every stream change
  const sdkGetToolCallsRef = useRef<(msg: Message) => any[]>(() => []);
  sdkGetToolCallsRef.current = (message: Message): any[] => {
    const fn = (stream as any).getToolCalls as
      | ((msg: Message) => any[])
      | undefined;
    return fn?.(message) ?? [];
  };

  /**
   * Process messages — uses SDK's getToolCalls for tool call extraction.
   *
   * Two preservation mechanisms prevent data loss:
   *
   * 1. Tool call merge: once a tool call appears on a message, it never
   *    disappears — only its status/result upgrade. Prevents flickering
   *    from SDK returning incomplete arrays during state transitions.
   *
   * 2. Interrupted message preservation: when multitaskStrategy "interrupt"
   *    drops in-flight AI messages from stream.messages (because they
   *    weren't checkpointed), we re-inject them with "interrupted" tool
   *    call status so they remain visible and the user doesn't lose context.
   */
  const STATUS_RANK: Record<ToolCall["status"], number> = {
    pending: 0,
    interrupted: 1,
    completed: 2,
    error: 3,
  };
  const processedMessages = useMemo<ProcessedMessage[]>(() => {
    const msgs = stream.messages;
    const interrupted = Boolean(stream.interrupt);
    const next: ProcessedMessage[] = [];
    const activeMsgIds = new Set<string>();

    for (let index = 0; index < msgs.length; index += 1) {
      const currentMessage = msgs[index] as Message;
      if (currentMessage.type !== "human" && currentMessage.type !== "ai") {
        continue;
      }
      const messageId = currentMessage.id ?? `${currentMessage.type}-${index}`;
      activeMsgIds.add(messageId);

      const sdkToolCalls =
        currentMessage.type === "ai"
          ? sdkGetToolCallsRef.current(currentMessage)
          : [];

      const incomingCalls: ToolCall[] = sdkToolCalls.map((sdkToolCall: any) => {
        const call = sdkToolCall.call ?? {};
        const status: ToolCall["status"] =
          sdkToolCall.state === "error"
            ? "error"
            : sdkToolCall.state === "completed"
              ? "completed"
              : interrupted
                ? "interrupted"
                : "pending";
        return {
          id: (typeof call.id === "string" && call.id) || sdkToolCall.id,
          name:
            (typeof call.name === "string" && call.name) ||
            (typeof call.function?.name === "string" && call.function.name) ||
            "tool",
          args:
            (call.args && typeof call.args === "object" ? call.args : undefined) ||
            {},
          result: sdkToolCall.result
            ? extractStringFromMessageContent(sdkToolCall.result as Message)
            : undefined,
          status,
        } as ToolCall;
      });

      // Merge with previously seen tool calls — never drop, only upgrade.
      const previousEntry = prevProcessedRef.current.get(messageId);
      const previous = previousEntry?.toolCalls ?? [];
      const mergedMap = new Map<string, ToolCall>();
      const order: string[] = [];

      for (const tc of previous) {
        mergedMap.set(tc.id, tc);
        order.push(tc.id);
      }
      for (const tc of incomingCalls) {
        const existing = mergedMap.get(tc.id);
        if (!existing) {
          mergedMap.set(tc.id, tc);
          order.push(tc.id);
        } else {
          mergedMap.set(tc.id, {
            ...existing,
            name: tc.name || existing.name,
            args: (tc.args && Object.keys(tc.args as object).length > 0)
              ? tc.args : existing.args,
            result: (typeof tc.result === "string" && tc.result.trim().length > 0)
              ? tc.result : existing.result,
            status: STATUS_RANK[tc.status] >= STATUS_RANK[existing.status]
              ? tc.status : existing.status,
          });
        }
      }

      const merged = order.map(id => mergedMap.get(id)!);
      prevProcessedRef.current.set(messageId, { message: currentMessage, toolCalls: merged });

      next.push({
        message: currentMessage,
        toolCalls: merged,
      });
    }

    // Clean up cache for messages no longer in the stream
    for (const cachedId of Array.from(prevProcessedRef.current.keys())) {
      if (!activeMsgIds.has(cachedId)) {
        prevProcessedRef.current.delete(cachedId);
      }
    }

    return next.map((data, index) => {
      const prevMessage = index > 0 ? next[index - 1].message : null;
      return { ...data, showAvatar: data.message.type !== prevMessage?.type };
    });
  }, [stream.messages, stream.interrupt]);

  // Client-side queue drain: when the current run finishes and there are
  // queued messages, send the next one via the normal sendMessage path.
  const prevIsLoadingRef = useRef(stream.isLoading);
  useEffect(() => {
    const wasLoading = prevIsLoadingRef.current;
    prevIsLoadingRef.current = stream.isLoading;

    // Only trigger on transition from loading → not loading
    if (wasLoading && !stream.isLoading && queuedMessages.length > 0) {
      const next = queuedMessages[0];
      setQueuedMessages(prev => prev.slice(1));
      // Use setTimeout to avoid calling sendMessage during render
      setTimeout(() => sendMessage(next.content), 100);
    }
  }, [stream.isLoading, queuedMessages, sendMessage]);

  /**
   * Flat array of all tool calls with their current status
   */
  const allToolCalls = useMemo<ToolCall[]>(() => {
    return processedMessages.flatMap(pm => pm.toolCalls);
  }, [processedMessages]);

  // Full message attribution: determines sourceNode, parentTaskId, and
  // parentSubagentType for each message. With filterSubagentMessages OFF,
  // all messages (supervisor + subagent) are in stream.messages, so we need
  // the full attribution logic to route them to the correct timeline.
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

  // Fetch subgraph checkpoint states on reload to populate subagent internal messages.
  // The SDK's reconstructFromMessages only creates entries with messages: [] on reload.
  useEffect(() => {
    if (!threadId || !enabled || stream.isLoading) return;
    if (subgraphFetchedRef.current.has(threadId)) return;

    const currentSubagents = subagents ?? new Map<string, SubagentStream>();
    if (currentSubagents.size === 0) return;

    // Check if any completed subagents have empty messages (need reconstruction)
    const emptySubagents = [...currentSubagents.entries()].filter(
      ([, s]) => (s.status === "complete" || s.status === "error") && s.messages.length === 0
    );
    if (emptySubagents.length === 0) return;

    subgraphFetchedRef.current.add(threadId);

    const fetchSubgraphStates = async (): Promise<void> => {
      try {
        const history = await clientRef.current.threads.getHistory(threadId, {
          limit: 20,
        });

        for (const checkpoint of history) {
          if (!checkpoint.tasks?.length) continue;

          const stateWithSubgraphs = await clientRef.current.threads.getState(
            threadId,
            checkpoint.checkpoint,
            { subgraphs: true } as any,
          );

          if (!(stateWithSubgraphs as any)?.tasks) continue;

          for (const task of (stateWithSubgraphs as any).tasks) {
            if (!task.state?.values?.messages) continue;

            const taskMessages = task.state.values.messages as Message[];
            const firstHumanMsg = taskMessages.find((m: Message) => m.type === "human");
            if (!firstHumanMsg) continue;
            const description = typeof firstHumanMsg.content === "string"
              ? firstHumanMsg.content : "";

            for (const [toolCallId, subagent] of emptySubagents) {
              const subagentDesc = (subagent.toolCall?.args as Record<string, unknown>)?.description;
              const subagentDescStr = typeof subagentDesc === "string" ? subagentDesc : "";
              if (subagentDescStr && description.includes(subagentDescStr)) {
                subgraphMessagesRef.current.set(toolCallId, taskMessages);
                break;
              }
            }
          }
        }
        // Trigger re-render to pick up the new subgraph messages
        setSubgraphReloadTick(t => t + 1);
      } catch (error) {
        console.warn("Failed to fetch subgraph states for reload:", error);
      }
    };

    void fetchSubgraphStates();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, enabled, stream.isLoading]);

  // Force consumers to re-read subgraphMessages when tick changes
  const subgraphMessages = useMemo(
    () => new Map(subgraphMessagesRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subgraphReloadTick],
  );

  return {
    // Message state
    messages: stream.messages,
    processedMessages,
    allToolCalls,
    isLoading: stream.isLoading,
    sendMessage,
    sendMessageWithStrategy,
    stopStream,
    resumeWorkflow,
    isStopped,
    chatError,
    lastMessage,
    retryConnection,
    isRetrying: shouldRetry,
    lastCreatedRun,
    reconnectBlockedByStop,
    isOffline,
    staleTimeRemaining,
    
    // Interrupt/Approval state
    pendingInterrupt,
    approvalCheckpoints,
    isWaitingApproval,
    approveInterrupt,
    rejectInterrupt,
    resumeFromInterrupt,
    
    // Agent state
    currentAgent,
    
    // Single tool call pattern - current tool being executed
    pendingToolCall,
    
    // Queue state (locally tracked enqueued messages)
    queuedMessages,
    removeQueuedMessage,

    // Stream state access
    streamState: stream.values,

    // Stream utilities
    getMessagesMetadata: stream.getMessagesMetadata,
    messageExecutionContexts,
    // SDK-native subagent APIs — direct access (safe with filterSubagentMessages + throttle)
    subagents: subagents ?? new Map<string, SubagentStream>(),
    activeSubagents: activeSubagents ?? [],
    getSubagentsByMessage: sdkGetSubagentsByMessage,
    getToolCalls: sdkGetToolCallsRef.current,
    // Subgraph checkpoint messages for reload reconstruction
    subgraphMessages,
  };
}
