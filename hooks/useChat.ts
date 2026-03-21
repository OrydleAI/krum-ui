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
  AgentPlanItem,
  WorkflowStatus,
  PendingToolCall,
  ToolCall,
  PreflightInterrupt,
  PlanConfirmationInterrupt,
  FileReviewRequest,
  MCQClarificationInterrupt,
  MCQAnswer,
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
import { updateThreadActivity } from "@/lib/actions/threads";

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
  const [pendingInterrupts, setPendingInterrupts] = useState<Interrupt[]>([]);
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
      const validAgents = new Set(['supervisor', 'pm', 'architect', 'engineer', 'diagram']);
      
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

  useEffect(() => {
    // Cleanup helpers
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
      setStaleTimeRemaining(null);
    };

    clearTimers();

    if (!stream.isLoading) {
      lastMessageCountRef.current = stream.messages?.length ?? 0;
      return;
    }

    const currentCount = stream.messages?.length ?? 0;

    // Messages changed → activity detected, reset timer
    if (currentCount !== lastMessageCountRef.current) {
      lastMessageCountRef.current = currentCount;
    }

    // Set deadline and start countdown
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

    // Set a 5-minute staleness timeout
    staleStreamTimerRef.current = setTimeout(() => {
      const latestCount = stream.messages?.length ?? 0;
      if (stream.isLoading && latestCount === lastMessageCountRef.current) {
        console.warn("Stale stream detected — no new messages for 5 minutes. Stopping.");
        stream.stop();
        setChatError("Stream appears stale — no activity for 5 minutes. Click retry to reconnect.");
      }
      clearTimers();
    }, STALE_TIMEOUT_SECS * 1000);

    return clearTimers;
  }, [stream.isLoading, stream.messages?.length]);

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
          const interruptTasks = state.tasks.filter((task: any) => task.interrupts && task.interrupts.length > 0);
          const queuedInterrupts: Interrupt[] = [];

          for (const task of interruptTasks) {
            for (const interrupt of task.interrupts) {
              const rawValue = interrupt.value as any;

              let interruptValue: InterruptData;
              if (rawValue?.type === 'preflight_conversation' && rawValue?.message) {
                // Preflight conversation interrupt — supervisor asks clarifying questions
                interruptValue = {
                  type: 'approval',
                  agent: 'supervisor' as AgentType,
                  question: 'Clarifying questions before planning',
                  content: rawValue.message,
                  full_content: rawValue.message,
                  context: { preflight_conversation: rawValue },
                  timestamp: new Date().toISOString(),
                  instructions: 'Answer the questions so the supervisor can build a plan.',
                };
              } else if (rawValue?.type === 'plan_confirmation') {
                // Plan confirmation interrupt — user reviews proposed plan
                const agents = rawValue.agents_to_run || [];
                const agentList = agents.map((a: any) => typeof a === 'string' ? a : a.agent).join(' → ');
                const filesList = (rawValue.files_to_create || []).join(', ');
                const summary = `Stack: ${rawValue.tech_stack || 'TBD'}\nScope: ${rawValue.scope || 'TBD'}\nNFR: ${rawValue.nfr || 'none'}\n\nAgents: ${agentList}\nFiles: ${filesList}`;
                interruptValue = {
                  type: 'approval',
                  agent: 'supervisor' as AgentType,
                  question: 'Review the proposed plan',
                  content: summary,
                  full_content: summary,
                  context: { plan_confirmation: rawValue },
                  timestamp: new Date().toISOString(),
                  instructions: 'Review the plan and approve or provide additional constraints.',
                };
              } else if (rawValue?.type === 'file_review' && rawValue?.file_path) {
                // Extended file review interrupt with type discriminator
                const filePath = rawValue.file_path;
                const agentName = rawValue.agent_name || 'engineer';
                const reviewTarget = rawValue.review_target || 'code';
                const title = `Review ${reviewTarget}: ${filePath}`;
                const description = rawValue.file_content || '';
                
                interruptValue = {
                  type: 'approval',
                  agent: agentName as AgentType,
                  question: title,
                  content: description,
                  full_content: description,
                  context: { file_review: rawValue },
                  timestamp: new Date().toISOString(),
                  instructions: `Review the ${reviewTarget} modifications to ${filePath} and decide to approve/reject.`,
                };
              } else if (rawValue?.type === 'mcq_clarification' && Array.isArray(rawValue?.questions)) {
                // MCQ clarification interrupt — structured multiple-choice questions
                interruptValue = {
                  type: 'approval',
                  agent: 'supervisor' as AgentType,
                  question: 'Clarification needed',
                  content: rawValue.message || 'Please answer the following questions.',
                  full_content: rawValue.message || '',
                  context: { mcq_clarification: rawValue },
                  timestamp: new Date().toISOString(),
                  instructions: 'Select your answers for each question.',
                };
              } else if (rawValue?.action_requests && Array.isArray(rawValue.action_requests)) {
                const actions = rawValue.action_requests as Array<{ name: string; args: Record<string, any>; description?: string }>;
                const toolNames = actions.map((a) => a.name).join(', ');
                const description = actions
                  .map((a) => a.description || `Tool: ${a.name}\nArgs: ${JSON.stringify(a.args)}`)
                  .join('\n\n');
                interruptValue = {
                  type: 'approval',
                  agent: 'engineer' as AgentType,
                  question: `Approve ${toolNames}?`,
                  content: description,
                  full_content: description,
                  context: { hitl_request: rawValue },
                  timestamp: new Date().toISOString(),
                  instructions: `The agent wants to execute: ${toolNames}. Review the details and decide approve/edit/reject/escalate.`,
                };
              } else if (rawValue?.file_path && rawValue?.tool_name && !rawValue?.type) {
                // Legacy file review interrupt (missing type field)
                const filePath = rawValue.file_path;
                const toolName = rawValue.tool_name;
                const fileText = rawValue.file_content || rawValue.file_text || '';
                const title = `Review file modifications for: ${filePath}`;
                const description = `The agent modified ${filePath} using ${toolName}.\n\nModifications:\n${fileText}`;
                
                interruptValue = {
                  type: 'approval',
                  agent: 'engineer' as AgentType,
                  question: title,
                  content: description,
                  full_content: description,
                  context: { file_review: rawValue },
                  timestamp: new Date().toISOString(),
                  instructions: `Review the modifications to ${filePath} and decide to approve/reject.`,
                };
              } else {
                interruptValue = (rawValue || {}) as InterruptData;
              }

              const normalizedInterrupt: Interrupt = {
                id: interrupt.id || `interrupt-${Date.now()}-${Math.random()}`,
                value: interruptValue,
                resumable: interrupt.resumable ?? true,
                ns: interrupt.ns,
              };
              queuedInterrupts.push(normalizedInterrupt);

              if (interruptValue?.type === 'approval') {
                const checkpoint: ApprovalCheckpoint = {
                  id: normalizedInterrupt.id,
                  agentName: interruptValue.agent || 'engineer',
                  agentOutput: interruptValue.full_content || interruptValue.content || 'No content',
                  timestamp: new Date(),
                  status: "pending",
                  interruptId: normalizedInterrupt.id,
                  hitlRequest: rawValue?.action_requests ? rawValue : undefined,
                  fileReview: rawValue?.type === 'file_review' ? rawValue : undefined,
                  preflightConversation: rawValue?.type === 'preflight_conversation' ? {
                    type: 'preflight_conversation' as const,
                    message: rawValue.message || '',
                    missingFields: rawValue.missing_fields || [],
                    questions: Array.isArray(rawValue.questions)
                      ? rawValue.questions.map((q: any) => ({
                          field: q.field,
                          title: q.title,
                          options: q.options || [],
                          allowMultiple: q.allow_multiple ?? false,
                          required: q.required ?? true,
                        }))
                      : undefined,
                  } : undefined,
                  mcqClarification: rawValue?.type === 'mcq_clarification' ? {
                    type: 'mcq_clarification' as const,
                    trigger: rawValue.trigger || 'conversational',
                    message: rawValue.message || '',
                    questions: Array.isArray(rawValue.questions)
                      ? rawValue.questions.map((q: any) => ({
                          field: q.field,
                          title: q.title,
                          options: (q.options || []).map((o: any) => ({
                            id: o.id,
                            label: o.label,
                            description: o.description || '',
                          })),
                          allowMultiple: q.allow_multiple ?? false,
                          allowCustom: q.allow_custom ?? true,
                          required: q.required ?? false,
                        }))
                      : [],
                  } : undefined,
                  planConfirmation: rawValue?.type === 'plan_confirmation' ? {
                    type: 'plan_confirmation' as const,
                    agentsToRun: (rawValue.agents_to_run || []).map((a: any): AgentPlanItem =>
                      typeof a === 'string'
                        ? { agent: a as AgentPlanItem['agent'], output: '', status: 'queued' as const }
                        : { agent: a.agent, output: a.output ?? '', status: a.status ?? 'queued' }
                    ),
                    filesToCreate: rawValue.files_to_create || [],
                    techStack: rawValue.tech_stack || '',
                    scope: rawValue.scope || '',
                    nfr: rawValue.nfr || '',
                    uiStyle: rawValue.ui_style,
                    supervisorDefaultsApplied: rawValue.supervisor_defaults_applied || [],
                  } : undefined,
                };

                setApprovalCheckpoints(prev => {
                  if (prev.some(cp => cp.id === checkpoint.id)) {
                    return prev;
                  }
                  return [...prev, { ...checkpoint, queueIndex: prev.length }];
                });
              }
            }
          }

          if (queuedInterrupts.length > 0) {
            setPendingInterrupts(queuedInterrupts);
            setPendingInterrupt(queuedInterrupts[0]);
            setIsWaitingApproval(true);
          } else {
            setPendingInterrupts([]);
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
        console.log(`[useChat] Submitting to assistant="${agentId}" project=${projectId} thread=${threadId || "new"}`);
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
          },
        );

        // Fire-and-forget: update thread activity timestamp
        if (threadId && projectId) {
          updateThreadActivity(threadId, projectId, 0).catch(() => {});
        }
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
    async (
      resumeValue: boolean | string | Record<string, any>,
      feedback?: string,
      checkpointId?: string,
      decisionType?: "approve" | "edit" | "reject" | "escalate" | "request_changes",
      editedAction?: Record<string, any>,
    ) => {
      if (!enabled) {
        setChatError(RUNTIME_DISABLED_MESSAGE);
        return;
      }

      // Find the active interrupt — by checkpointId or use first pending
      const activeInterrupt = checkpointId
        ? pendingInterrupts.find(i => i.id === checkpointId) || pendingInterrupt
        : pendingInterrupt;

      if (!threadId || !activeInterrupt) {
        console.error("Cannot resume: no thread or pending interrupt");
        return;
      }

      setChatError(null);
      clearStoppedMarker(threadId);
      setReconnectBlockedByStop(false);
      setIsStopped(false);
      
      try {
        // Update the checkpoint status optimistically
        const resolvedCheckpointId = checkpointId || activeInterrupt.id;
        if (resolvedCheckpointId) {
          
          setApprovalCheckpoints(prev =>
            prev.map(cp =>
              cp.id === resolvedCheckpointId || cp.interruptId === resolvedCheckpointId
                ? { ...cp, status: (typeof resumeValue === 'boolean' ? (resumeValue ? "approved" : "rejected") : "approved"), feedback }
                : cp
            )
          );
        }

        // Prepare resume value for HumanInTheLoopMiddleware.
        // HITL expects: { decisions: [{ type: "approve" }] } or
        //               { decisions: [{ type: "reject", message?: "..." }] }
        // One decision per action_request in the original HITLRequest.
        let finalResumeValue: any;
        const isHitlInterrupt = activeInterrupt.value?.context?.hitl_request;
        const isFileReviewInterrupt = activeInterrupt.value?.context?.file_review;
        const isPreflightInterrupt = activeInterrupt.value?.context?.preflight_conversation;
        const isPlanInterrupt = activeInterrupt.value?.context?.plan_confirmation;
        
        if (isPreflightInterrupt) {
          // Preflight: pass through raw text (handled by dedicated resumePreflight)
          finalResumeValue = typeof resumeValue === 'string' ? resumeValue : (typeof resumeValue === 'object' ? resumeValue : '');
        } else if (isPlanInterrupt) {
          // Plan confirmation: { confirmed: bool, additional_constraints?: string }
          if (typeof resumeValue === 'object' && resumeValue !== null && 'confirmed' in resumeValue) {
            finalResumeValue = resumeValue;
          } else {
            finalResumeValue = { confirmed: true, additional_constraints: feedback || '' };
          }
        } else if (isHitlInterrupt) {
          const actionCount = isHitlInterrupt.action_requests?.length || 1;
          const normalizedDecision: "approve" | "edit" | "reject" | "escalate" | "request_changes" =
            decisionType || (typeof resumeValue === 'boolean' ? (resumeValue ? "approve" : "reject") : "approve");

          const decisions = Array.from({ length: actionCount }, (_, idx) => {
            if (normalizedDecision === "edit" && editedAction) {
              return { type: "edit" as const, edited_action: editedAction };
            }
            if (normalizedDecision === "reject") {
              return { type: "reject" as const, message: feedback || "User rejected the operation." };
            }
            if (normalizedDecision === "request_changes") {
              return { type: "request_changes" as const, message: feedback || "Requesting safer parameters before execution." };
            }
            if (normalizedDecision === "escalate") {
              return { type: "escalate" as const, message: feedback || "Escalated by user for manual review." };
            }
            return { type: "approve" as const };
          });
          finalResumeValue = { decisions };
        } else if (isFileReviewInterrupt) {
          const approved = typeof resumeValue === 'boolean' ? resumeValue : true;
          finalResumeValue = {
            approved: approved,
            message: feedback || (approved ? "Approved" : "Rejected")
          };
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
    [threadId, pendingInterrupt, pendingInterrupts, stream, projectId, enabled],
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
    (checkpointId?: string, feedback?: string, target?: string) => {
      return resumeFromInterrupt(
        target ? { approved: false, message: feedback || "Rejected", target } : false,
        feedback,
        checkpointId,
        "reject",
      );
    },
    [resumeFromInterrupt],
  );

  const escalateInterrupt = useCallback(
    (checkpointId?: string, feedback?: string) => {
      return resumeFromInterrupt(false, feedback, checkpointId, "escalate");
    },
    [resumeFromInterrupt],
  );
    },
    [resumeFromInterrupt],
  );

  /**
   * Resume from a preflight conversation interrupt with user's raw text reply.
   * Sends the reply as both a message and a resume value.
   */
  const resumePreflight = useCallback(
    (userReply: string, checkpointId?: string) => {
      if (!enabled || !threadId) return;
      
      setChatError(null);
      clearStoppedMarker(threadId);
      setReconnectBlockedByStop(false);
      setIsStopped(false);

      // Update checkpoint status optimistically
      if (checkpointId) {
        setApprovalCheckpoints(prev =>
          prev.map(cp =>
            cp.id === checkpointId || cp.interruptId === checkpointId
              ? { ...cp, status: "approved" as const }
              : cp
          )
        );
      }

      stream.submit(
        { messages: [{ type: "human", content: userReply, id: uuidv4() }] },
        {
          command: { resume: userReply },
          config: {
            recursion_limit: 100,
            configurable: { project_id: projectId },
          },
          streamSubgraphs: true,
        }
      );

      // Clear pending interrupts
      const remaining = pendingInterrupts.filter((i) => i.id !== (checkpointId || pendingInterrupt?.id));
      setPendingInterrupts(remaining);
      setPendingInterrupt(remaining[0] ?? null);
      setIsWaitingApproval(remaining.length > 0);
    },
    [stream, enabled, threadId, projectId, pendingInterrupts, pendingInterrupt],
  );

  /**
   * Resume from a preflight MCQ clarification interrupt.
   * Sends structured selections {field: [optionIds]} as the resume value.
   */
  const resumeMCQ = useCallback(
    (selections: Record<string, string[]>, checkpointId?: string) => {
      if (!enabled || !threadId) return;

      setChatError(null);
      clearStoppedMarker(threadId);
      setReconnectBlockedByStop(false);
      setIsStopped(false);

      // Build a human-readable summary for the chat history
      const summary = Object.entries(selections)
        .map(([field, ids]) => `${field}: ${ids.join(", ")}`)
        .join("\n");

      if (checkpointId) {
        setApprovalCheckpoints(prev =>
          prev.map(cp =>
            cp.id === checkpointId || cp.interruptId === checkpointId
              ? { ...cp, status: "approved" as const }
              : cp
          )
        );
      }

      stream.submit(
        { messages: [{ type: "human", content: summary, id: uuidv4() }] },
        {
          command: { resume: { selections } },
          config: {
            recursion_limit: 100,
            configurable: { project_id: projectId },
          },
          streamSubgraphs: true,
        }
      );

      const remaining = pendingInterrupts.filter((i) => i.id !== (checkpointId || pendingInterrupt?.id));
      setPendingInterrupts(remaining);
      setPendingInterrupt(remaining[0] ?? null);
      setIsWaitingApproval(remaining.length > 0);
    },
    [stream, enabled, threadId, projectId, pendingInterrupts, pendingInterrupt],
  );

  /**
   * Resume from a standalone MCQ clarification interrupt.
   * Sends structured MCQAnswer[] as the resume value.
   */
  const resumeMCQAnswers = useCallback(
    (answers: MCQAnswer[], checkpointId?: string) => {
      if (!enabled || !threadId) return;

      setChatError(null);
      clearStoppedMarker(threadId);
      setReconnectBlockedByStop(false);
      setIsStopped(false);

      const summary = answers
        .map((a) => {
          const parts = a.selected.join(', ');
          return a.customValue ? `${a.field}: ${parts} (${a.customValue})` : `${a.field}: ${parts}`;
        })
        .join('\n');

      if (checkpointId) {
        setApprovalCheckpoints(prev =>
          prev.map(cp =>
            cp.id === checkpointId || cp.interruptId === checkpointId
              ? { ...cp, status: "approved" as const }
              : cp
          )
        );
      }

      stream.submit(
        { messages: [{ type: "human", content: summary, id: uuidv4() }] },
        {
          command: { resume: { answers: answers.map(a => ({ field: a.field, selected: a.selected, custom_value: a.customValue })) } },
          config: {
            recursion_limit: 100,
            configurable: { project_id: projectId },
          },
          streamSubgraphs: true,
        }
      );

      const remaining = pendingInterrupts.filter((i) => i.id !== (checkpointId || pendingInterrupt?.id));
      setPendingInterrupts(remaining);
      setPendingInterrupt(remaining[0] ?? null);
      setIsWaitingApproval(remaining.length > 0);
    },
    [stream, enabled, threadId, projectId, pendingInterrupts, pendingInterrupt],
  );

  /**
   * Resume from a plan confirmation interrupt.
   * Always confirms — user can optionally add constraints.
   */
  const resumePlanConfirmation = useCallback(
    (additionalConstraints?: string, checkpointId?: string) => {
      return resumeFromInterrupt(
        { confirmed: true, additional_constraints: additionalConstraints ?? "" },
        undefined,
        checkpointId,
        "approve",
      );
    },
    [resumeFromInterrupt],
  );

  /**
   * Resume from an extended file review interrupt.
   */
  const resumeFileReview = useCallback(
    (approved: boolean, message: string, target?: string, checkpointId?: string) => {
      return resumeFromInterrupt(
        { approved, message, ...(target ? { target } : {}) },
        message,
        checkpointId,
        approved ? "approve" : "reject",
      );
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
    isOffline,
    staleTimeRemaining,
    
    // Interrupt/Approval state
    pendingInterrupt,
    pendingInterrupts,
    approvalCheckpoints,
    isWaitingApproval,
    approveInterrupt,
    rejectInterrupt,
    escalateInterrupt,
    resumeFromInterrupt,
    resumePreflight,
    resumeMCQ,
    resumeMCQAnswers,
    resumePlanConfirmation,
    resumeFileReview,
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
