import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { useStream } from "@langchain/langgraph-sdk/react";
import { type Message } from "@langchain/langgraph-sdk";
import { getConfig } from "@/lib/langgraph/config";
import { v4 as uuidv4 } from "uuid";
import type { 
  TodoItem, 
  StreamStateType, 
  Interrupt, 
  InterruptData,
  ApprovalCheckpoint, 
  AgentType, 
  WorkflowStatus 
} from "../lib/types/agent-state";
import { createClient } from "@/lib/langgraph/client";
import { useAuthContext } from "@/providers/langgraph-auth";

export function useChat(
  threadId: string | null,
  setThreadId: (
    value: string | ((old: string | null) => string | null) | null,
  ) => void,
  onTodosUpdate: (todos: TodoItem[]) => void,
  onFilesUpdate: (files: Record<string, string>) => void,
  sandboxId?: string | null,
) {
  const deployment = useMemo(() => getConfig(), []);
  const { session } = useAuthContext();
  const accessToken = process.env.NEXT_PUBLIC_LANGGRAPH_API_KEY || "demo-token";

  const [chatError, setChatError] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [shouldRetry, setShouldRetry] = useState(false);
  
  // Interrupt/Approval state
  const [pendingInterrupt, setPendingInterrupt] = useState<Interrupt | null>(null);
  const [approvalCheckpoints, setApprovalCheckpoints] = useState<ApprovalCheckpoint[]>([]);
  const [isWaitingApproval, setIsWaitingApproval] = useState(false);
  
  // Agent tracking state
  const [currentAgent, setCurrentAgent] = useState<AgentType | null>(null);
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus | null>(null);

  const agentId = useMemo(() => {
    if (!deployment?.agentId) {
      throw new Error(`No agent ID configured in environment`);
    }
    return deployment.agentId;
  }, [deployment]);

  // Ref to store current client for resume operations
  const clientRef = useRef(createClient(accessToken || ""));

  // Update client ref when access token changes
  useEffect(() => {
    clientRef.current = createClient(accessToken || "");
  }, [accessToken]);

  // Add retry effect
  useEffect(() => {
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
  }, [shouldRetry, retryCount]);

  const handleUpdateEvent = useCallback(
    (data: { [node: string]: Partial<StreamStateType> }) => {
      Object.entries(data).forEach(([nodeName, nodeData]) => {
        // Update todos if present
        if (nodeData?.todos) {
          onTodosUpdate(nodeData.todos);
        }
        // Update files if present
        if (nodeData?.files) {
          onFilesUpdate(nodeData.files);
        }
        // Track current agent from node execution
        if (nodeData?.current_agent) {
          setCurrentAgent(nodeData.current_agent);
        }
        // Track workflow status
        if (nodeData?.workflow_status) {
          setWorkflowStatus(nodeData.workflow_status);
        }
        // Check for approval requirement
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
    reconnectOnMount: false,
    threadId: threadId ?? null,
    onUpdateEvent: handleUpdateEvent,
    onThreadId: setThreadId,
    defaultHeaders: {
      "x-auth-scheme": "langsmith",
    },
    onError: (error: any) => {
      console.error("Stream error:", error);
      
      let errorMessage = "An error occurred while chatting";
      
      if (error?.message?.includes('401') || error?.message?.includes('authentication')) {
        errorMessage = "Authentication failed. Please check your API keys.";
      } else if (error?.message?.includes('404') || error?.message?.includes('not found')) {
        errorMessage = "LangGraph deployment not found. Please check your deployment URL.";
      } else if (error?.message?.includes('network') || error?.message?.includes('fetch')) {
        errorMessage = "Network error. Please check your connection and deployment URL.";
      } else if (error?.message) {
        errorMessage = error.message;
      }
      
      setChatError(errorMessage);
      
      if (retryCount < 3 && (
        error?.message?.includes('network') ||
        error?.message?.includes('fetch') ||
        error?.message?.includes('connection') ||
        error?.code === 'NETWORK_ERROR'
      )) {
        setShouldRetry(true);
      }
    },
  });

  // Check for interrupts in stream state
  useEffect(() => {
    const checkForInterrupts = async () => {
      if (!threadId) return;
      
      try {
        const state = await clientRef.current.threads.getState(threadId);
        
        // Update state from values
        if (state.values) {
          const values = state.values as unknown as StreamStateType;
          if (values.current_agent) setCurrentAgent(values.current_agent);
          if (values.workflow_status) setWorkflowStatus(values.workflow_status);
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
    if (!stream.isLoading && threadId) {
      checkForInterrupts();
    }
  }, [stream.isLoading, threadId]);

  // Reset retry count on successful connection
  useEffect(() => {
    if (!chatError && !stream.isLoading && retryCount > 0) {
      setRetryCount(0);
    }
  }, [chatError, stream.isLoading, retryCount]);

  const sendMessage = useCallback(
    (message: string) => {
      setChatError(null);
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
            current_request: message,
            sandbox_id: sandboxId || undefined,
          },
          {
            optimisticValues(prev) {
              const prevMessages = prev.messages ?? [];
              const newMessages = [...prevMessages, humanMessage];
              return { 
                ...prev, 
                messages: newMessages,
                current_request: message,
                sandbox_id: sandboxId || undefined,
              };
            },
            config: {
              recursion_limit: 100,
              configurable: {
                sandbox_id: sandboxId || undefined,
              },
            },
          },
        );
      } catch (error: any) {
        console.error("Failed to send message:", error);
        setChatError(error.message || "Failed to send message");
      }
    },
    [stream, sandboxId],
  );

  /**
   * Resume workflow from an interrupt (approve/reject/provide value)
   */
  const resumeFromInterrupt = useCallback(
    async (resumeValue: boolean | string | Record<string, any>, feedback?: string) => {
      if (!threadId || !pendingInterrupt) {
        console.error("Cannot resume: no thread or pending interrupt");
        return;
      }

      setChatError(null);
      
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
          null,  // No new input
          {
            command: {
              resume: finalResumeValue
            },
            config: {
              recursion_limit: 100,
              configurable: {
                sandbox_id: sandboxId || undefined,
              },
            },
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
    [threadId, pendingInterrupt, stream, sandboxId],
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
    stream.stop();
  }, [stream]);

  const retryConnection = useCallback(() => {
    console.log("Manual retry connection triggered");
    setChatError(null);
    setRetryCount(0);
    setShouldRetry(true);
  }, []);

  /**
   * Get current pending checkpoint for approval UI
   */
  const getPendingCheckpoint = useCallback((): ApprovalCheckpoint | null => {
    return approvalCheckpoints.find(cp => cp.status === "pending") || null;
  }, [approvalCheckpoints]);

  return {
    // Message state
    messages: stream.messages,
    isLoading: stream.isLoading,
    sendMessage,
    stopStream,
    chatError,
    lastMessage,
    retryConnection,
    isRetrying: shouldRetry,
    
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
    
    // Stream state access
    streamState: stream.values,
  };
}
