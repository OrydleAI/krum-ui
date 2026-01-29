import { useEffect, useState, useCallback } from "react"
import type { 
  AgentType, 
  WorkflowStatus, 
  ApprovalCheckpoint, 
  StreamStateType,
  Interrupt,
} from "@/lib/types/agent-state"

// Re-export types with frontend naming
export type AgentName = AgentType;
export type AgentStatus = "idle" | "thinking" | "working" | "completed" | "waiting_approval" | "error";

// Re-export WorkflowStatus as WorkflowStep for backward compatibility
export type WorkflowStep = WorkflowStatus;

interface AgentState {
  currentAgent: AgentName | null
  agentStatus: AgentStatus
  workflowStatus: WorkflowStatus | null
  statusMessage: string | null
  approvalCheckpoints: ApprovalCheckpoint[]
  isWaitingApproval: boolean
}

// Map backend next_agent to frontend AgentName (krum-langgraph uses next_agent)
export function mapAgentName(backendAgent: string | undefined | null): AgentName | null {
  if (!backendAgent) return null;
  
  const agentMap: Record<string, AgentName> = {
    // Krum-langgraph agents
    "supervisor": "supervisor",
    "pm": "pm",
    "product manager": "pm",
    "product_manager": "pm",
    "architect": "architect",
    "engineer": "engineer",
    "programmer": "engineer",
    // FINISH is not an agent, return null
    "finish": null as unknown as AgentName,
  }
  
  const mapped = agentMap[backendAgent.toLowerCase()];
  return mapped === null ? null : (mapped || null);
}

// Map workflow status (krum-langgraph has simplified status)
export function mapWorkflowStatus(backendStatus: string | undefined | null): WorkflowStatus {
  if (!backendStatus) return "idle";
  
  const statusMap: Record<string, WorkflowStatus> = {
    "idle": "idle",
    "working": "working",
    "awaiting_approval": "awaiting_approval",
    "completed": "completed",
    "error": "error",
  }
  
  return statusMap[backendStatus.toLowerCase()] || "working"
}

// Determine agent status from state
function determineAgentStatus(
  nextAgent: string | null, 
  hasInterrupt: boolean,
  isLoading: boolean
): AgentStatus {
  if (hasInterrupt) {
    return "waiting_approval"
  }
  
  if (isLoading) {
    return "working"
  }
  
  if (!nextAgent) return "idle"
  
  if (nextAgent.toLowerCase() === "finish") {
    return "completed"
  }
  
  return "working"
}

/**
 * Hook to extract and manage agent state from LangGraph stream
 * Simplified for krum-langgraph (4 agents: supervisor, pm, architect, engineer)
 */
export function useAgentState(
  streamState: StreamStateType | null | undefined,
  isLoading: boolean = false,
  pendingInterrupt: Interrupt | null = null,
  onApprovalNeeded?: (checkpoint: ApprovalCheckpoint) => void
): AgentState & { updateCheckpointStatus: (id: string, status: "approved" | "rejected", feedback?: string) => void } {
  const [currentAgent, setCurrentAgent] = useState<AgentName | null>(null)
  const [agentStatus, setAgentStatus] = useState<AgentStatus>("idle")
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [approvalCheckpoints, setApprovalCheckpoints] = useState<ApprovalCheckpoint[]>([])
  const [isWaitingApproval, setIsWaitingApproval] = useState(false)

  // Process stream state updates
  useEffect(() => {
    if (!streamState) return

    // Extract next_agent (krum-langgraph uses next_agent instead of current_agent)
    if (streamState.next_agent) {
      const nextAgentStr = streamState.next_agent as string;
      if (nextAgentStr !== 'FINISH') {
        const mappedAgent = mapAgentName(nextAgentStr)
        if (mappedAgent) {
          setCurrentAgent(mappedAgent)
        }
      }
    }

    // Determine workflow status based on state
    if (streamState.next_agent === 'FINISH') {
      setWorkflowStatus('completed')
    } else if (streamState.error_message) {
      setWorkflowStatus('error')
    } else if (isLoading) {
      setWorkflowStatus('working')
    }

    // Check for approval requirement from state
    const hasInterrupt = Boolean(
      pendingInterrupt ||
      streamState.requires_human_approval
    )
    setIsWaitingApproval(hasInterrupt)

    // Determine agent status
    const nextAgentStr = streamState.next_agent as string || null;
    const status = determineAgentStatus(nextAgentStr, hasInterrupt, isLoading)
    setAgentStatus(status)

    // Extract status message from artifacts or messages
    if (streamState.artifacts) {
      const artifacts = streamState.artifacts;
      if (artifacts.implementation?.status) {
        setStatusMessage(`Implementation: ${artifacts.implementation.status}`)
      } else if (artifacts.requirements?.status) {
        setStatusMessage(`Requirements: ${artifacts.requirements.status}`)
      }
    } else if (streamState.messages && streamState.messages.length > 0) {
      const lastMessage = streamState.messages[streamState.messages.length - 1]
      if (lastMessage?.content && typeof lastMessage.content === "string") {
        setStatusMessage(lastMessage.content.substring(0, 100))
      }
    }

    // Extract error message if present
    if (streamState.error_message) {
      setStatusMessage(`Error: ${streamState.error_message}`)
    }
  }, [streamState, isLoading, pendingInterrupt])

  // Handle pending interrupt -> approval checkpoint conversion (for future HITL support)
  useEffect(() => {
    if (!pendingInterrupt || !streamState) return

    const interruptValue = pendingInterrupt.value
    if (interruptValue?.type === 'approval' && interruptValue?.agent) {
      const agentName = mapAgentName(interruptValue.agent as unknown as string)
      
      const outputContent = interruptValue.full_content || 
                           interruptValue.content || 
                           'No content available'
      
      const checkpoint: ApprovalCheckpoint = {
        id: pendingInterrupt.id || `checkpoint-${Date.now()}`,
        agentName: agentName || interruptValue.agent,
        agentOutput: outputContent,
        timestamp: new Date(),
        status: "pending",
        interruptId: pendingInterrupt.id,
      }
      
      setApprovalCheckpoints(prev => {
        // Avoid duplicates
        if (prev.some(cp => cp.id === checkpoint.id)) {
          return prev
        }
        return [...prev, checkpoint]
      })
      
      onApprovalNeeded?.(checkpoint)
    }
  }, [pendingInterrupt, streamState, onApprovalNeeded])

  const updateCheckpointStatus = useCallback(
    (checkpointId: string, status: "approved" | "rejected", feedback?: string) => {
      setApprovalCheckpoints(prev =>
        prev.map(cp =>
          cp.id === checkpointId
            ? { ...cp, status, feedback }
            : cp
        )
      )
    },
    []
  )

  return {
    currentAgent,
    agentStatus,
    workflowStatus,
    statusMessage,
    approvalCheckpoints,
    isWaitingApproval,
    updateCheckpointStatus,
  }
}
