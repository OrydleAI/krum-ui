import { useEffect, useState, useCallback } from "react"
import type { 
  AgentType, 
  WorkflowStatus, 
  ApprovalCheckpoint, 
  StreamStateType,
  Interrupt,
  AgentOutput 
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

// Map backend workflow_status to frontend WorkflowStep
export function mapWorkflowStatus(backendStatus: string | undefined | null): WorkflowStatus {
  if (!backendStatus) return "idle";
  
  const statusMap: Record<string, WorkflowStatus> = {
    "initializing": "idle",
    "initiated": "idle",
    "coordinating": "idle",
    "analyzing": "analyzing",
    "analyzed": "analyzed",
    "planning": "planning",
    "planned": "planned",
    "designing": "designing",
    "designed": "designed",
    "architecting": "architecting",
    "architected": "architected",
    "scrum_planning": "scrum_planning",
    "scrum_planned": "scrum_planned",
    "po_validation": "po_validation",
    "po_validated": "po_validated",
    "implementing": "programming",
    "programming": "programming",
    "programmed": "programmed",
    "testing": "qa_review",
    "qa_review": "qa_review",
    "qa_reviewed": "qa_reviewed",
    "qa_failed": "qa_review",
    "awaiting_approval": "awaiting_approval",
    "pending_approval": "awaiting_approval",
    "approved": "approved",
    "rejected": "rejected",
    "completed": "completed",
    "complete": "completed",
    "error": "error",
    "paused": "paused"
  }
  
  return statusMap[backendStatus.toLowerCase()] || "idle"
}

// Map backend current_agent to frontend AgentName
export function mapAgentName(backendAgent: string | undefined | null): AgentName | null {
  if (!backendAgent) return null;
  
  const agentMap: Record<string, AgentName> = {
    "manager": "manager",
    "analyst": "analyst",
    "pm": "pm",
    "ux_expert": "ux_expert",
    "ux expert": "ux_expert",
    "ux-expert": "ux_expert",
    "architect": "architect",
    "planner": "planner",
    "scrum_master": "scrum_master",
    "scrum master": "scrum_master",
    "scrum-master": "scrum_master",
    "po": "po",
    "product owner": "po",
    "product_owner": "po",
    "programmer": "programmer",
    "qa": "qa",
    "qa agent": "qa",
    "qa_agent": "qa"
  }
  
  return agentMap[backendAgent.toLowerCase()] || null
}

// Determine agent status from workflow status and interrupt state
function determineAgentStatus(
  workflowStatus: WorkflowStatus | string | null, 
  hasInterrupt: boolean,
  isLoading: boolean
): AgentStatus {
  if (hasInterrupt) {
    return "waiting_approval"
  }
  
  if (isLoading) {
    return "working"
  }
  
  if (!workflowStatus) return "idle"
  
  const lowerStatus = workflowStatus.toLowerCase()
  
  if (lowerStatus.includes("error") || lowerStatus.includes("failed")) {
    return "error"
  }
  
  if (lowerStatus === "completed" || lowerStatus === "complete" ||
      lowerStatus.includes("reviewed") || lowerStatus.includes("analyzed") || 
      lowerStatus.includes("planned") || lowerStatus.includes("designed") ||
      lowerStatus.includes("architected") || lowerStatus.includes("validated") ||
      lowerStatus.includes("programmed")) {
    return "completed"
  }
  
  if (lowerStatus.includes("analyzing") || lowerStatus.includes("planning") ||
      lowerStatus.includes("designing") || lowerStatus.includes("architecting") ||
      lowerStatus.includes("programming") || lowerStatus.includes("testing") ||
      lowerStatus.includes("validation") || lowerStatus.includes("coordinating") ||
      lowerStatus.includes("implementing")) {
    return "working"
  }
  
  if (lowerStatus === "awaiting_approval" || lowerStatus === "pending_approval") {
    return "waiting_approval"
  }
  
  return "idle"
}

// Get agent output content based on agent type
function getAgentOutputContent(state: StreamStateType, agentType: AgentName | null): string | null {
  if (!agentType) return null;
  
  const outputKeyMap: Record<AgentName, keyof StreamStateType> = {
    manager: "analyst_output", // Manager doesn't have direct output
    analyst: "analyst_output",
    pm: "pm_output",
    ux_expert: "ux_expert_output",
    architect: "architect_output",
    planner: "analyst_output", // Planner maps to analyst
    scrum_master: "scrum_master_output",
    po: "po_output",
    programmer: "programmer_output",
    qa: "qa_output"
  };
  
  const outputKey = outputKeyMap[agentType];
  const output = state[outputKey] as AgentOutput | undefined;
  
  return output?.content || null;
}

/**
 * Hook to extract and manage agent state from LangGraph stream
 * Listens to stream updates and extracts:
 * - Current agent
 * - Workflow status  
 * - Approval checkpoints
 * - Agent activity status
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

    // Extract current_agent
    if (streamState.current_agent) {
      const mappedAgent = mapAgentName(streamState.current_agent)
      if (mappedAgent) {
        setCurrentAgent(mappedAgent)
      }
    }

    // Extract workflow_status
    if (streamState.workflow_status) {
      setWorkflowStatus(streamState.workflow_status)
    }

    // Check for approval requirement from state
    const hasInterrupt = Boolean(
      pendingInterrupt ||
      streamState.requires_human_approval
    )
    setIsWaitingApproval(hasInterrupt)

    // Determine agent status
    const status = determineAgentStatus(streamState.workflow_status || null, hasInterrupt, isLoading)
    setAgentStatus(status)

    // Extract status message from last approval or messages
    if (streamState.last_approval) {
      const approval = streamState.last_approval
      setStatusMessage(
        `${approval.agent}: ${approval.approved ? "Approved" : "Rejected"}`
      )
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

  // Handle pending interrupt -> approval checkpoint conversion
  useEffect(() => {
    if (!pendingInterrupt || !streamState) return

    const interruptValue = pendingInterrupt.value
    if (interruptValue?.type === 'approval' && interruptValue?.agent) {
      const agentName = mapAgentName(interruptValue.agent)
      
      // Get the agent's output content
      const outputContent = interruptValue.full_content || 
                           interruptValue.content || 
                           getAgentOutputContent(streamState, agentName) ||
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
