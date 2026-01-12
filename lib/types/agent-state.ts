/**
 * Agent state types matching the SWE_AGENT backend EnhancedAgentState
 * These types synchronize frontend state handling with the backend workflow
 */

// Agent types matching backend AgentType enum
export type AgentType =
  | "manager"
  | "analyst"
  | "pm"
  | "ux_expert"
  | "architect"
  | "planner"
  | "scrum_master"
  | "po"
  | "qa"
  | "programmer";

// Workflow status matching backend WorkflowStatus enum
export type WorkflowStatus =
  | "idle"
  | "initializing"
  | "initiated"
  | "coordinating"
  | "analyzing"
  | "analyzed"
  | "planning"
  | "planned"
  | "designing"
  | "designed"
  | "architecting"
  | "architected"
  | "scrum_planning"
  | "scrum_planned"
  | "po_validation"
  | "po_validated"
  | "implementing"
  | "programming"
  | "programmed"
  | "testing"
  | "qa_review"
  | "qa_reviewed"
  | "qa_failed"
  | "awaiting_approval"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "completed"
  | "complete"
  | "error"
  | "paused";

// Interrupt types from backend
export type InterruptType =
  | "approval"
  | "edit"
  | "review"
  | "validation"
  | "tool_call";

// Interrupt data structure from LangGraph
export interface InterruptData {
  type: InterruptType;
  agent: AgentType;
  question: string;
  content?: string;
  full_content?: string;
  context?: Record<string, any>;
  timestamp: string;
  instructions: string;
  output_preview?: string;
  next_on_approve?: string;
  next_on_reject?: string;
}

// Interrupt from LangGraph state
export interface Interrupt {
  id: string;
  value: InterruptData;
  resumable: boolean;
  ns?: string[];
}

// Todo item for agent tasks
export interface TodoItem {
  id: string;
  content: string;
  status: "pending" | "in_progress" | "completed";
  createdAt?: Date;
  updatedAt?: Date;
}

// File item
export interface FileItem {
  name: string;
  content: string;
}

// Sub-agent tracking
export interface SubAgent {
  id: string;
  name: string;
  subAgentName: string;
  input: any;
  output?: any;
  status: "pending" | "active" | "completed" | "error";
}

// Tool call tracking
export interface ToolCall {
  id: string;
  name: string;
  args: any;
  result?: string;
  status: "pending" | "completed" | "error";
}

// Thread representation
export interface Thread {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}

// Agent output structure from backend
export interface AgentOutput {
  content: string;
  artifacts?: Record<string, any>;
  metadata?: Record<string, any>;
  error?: boolean;
}

// Last approval record
export interface LastApproval {
  agent: AgentType;
  approved: boolean;
  timestamp: string;
  feedback?: string;
}

// Human interaction record
export interface HumanInteraction {
  id: string;
  interaction_type: string;
  agent_requesting: AgentType;
  timestamp: string;
  prompt: string;
  context?: Record<string, any>;
  response?: string;
  response_timestamp?: string;
  approved?: boolean;
  feedback?: string;
  modifications_requested?: string[];
  resolved: boolean;
}

// Full agent state matching backend EnhancedAgentState
export interface EnhancedAgentState {
  // Core workflow state
  session_id: string;
  workflow_id: string;
  messages: any[]; // BaseMessage from LangChain
  current_request: string;
  workflow_status: WorkflowStatus;
  current_agent: AgentType;
  next_agent?: AgentType;

  // Agent outputs
  analyst_output?: AgentOutput;
  pm_output?: AgentOutput;
  ux_output?: AgentOutput;
  ux_expert_output?: AgentOutput;
  architect_output?: AgentOutput;
  planner_output?: AgentOutput;
  scrum_master_output?: AgentOutput;
  po_output?: AgentOutput;
  qa_output?: AgentOutput;
  programmer_output?: AgentOutput;

  // Sprint tracking
  sprint_status_file?: string;
  current_epic?: string;
  current_story?: string;
  story_status_map?: Record<string, string>;
  project_track?: string;

  // Legacy compatibility
  plan?: string;
  code_changes?: Array<Record<string, any>>;
  created_files?: string[];

  // Human-in-the-loop functionality
  pending_interactions?: HumanInteraction[];
  interaction_history?: HumanInteraction[];
  requires_human_approval: boolean;
  approval_context?: Record<string, any>;

  // State management
  state_transitions?: Array<Record<string, any>>;
  checkpoints?: Array<Record<string, any>>;
  current_checkpoint_id?: string;

  // Approval tracking
  last_approval?: LastApproval;
  approval_history?: LastApproval[];
  completed_stories?: string[];

  // Error handling
  error_message?: string;
  error_context?: Record<string, any>;
  recovery_attempts: number;
  max_recovery_attempts: number;

  // Performance monitoring
  iteration_count: number;
  max_iterations: number;
  start_timestamp: string;
  last_update_timestamp: string;
  processing_time_seconds: number;

  // Configuration
  config?: Record<string, any>;
  metadata?: Record<string, any>;
  tags?: string[];

  // Files and todos (frontend state)
  todos?: TodoItem[];
  files?: Record<string, string>;
}

// State type for useStream hook (subset used by frontend)
// Extended with index signature for SDK compatibility
export interface StreamStateType extends Record<string, unknown> {
  messages: any[];
  todos?: TodoItem[];
  files?: Record<string, string>;
  current_request?: string;
  workflow_status?: WorkflowStatus;
  current_agent?: AgentType;
  next_agent?: AgentType;
  requires_human_approval?: boolean;
  last_approval?: LastApproval;
  analyst_output?: AgentOutput;
  pm_output?: AgentOutput;
  ux_output?: AgentOutput;
  ux_expert_output?: AgentOutput;
  architect_output?: AgentOutput;
  scrum_master_output?: AgentOutput;
  po_output?: AgentOutput;
  programmer_output?: AgentOutput;
  qa_output?: AgentOutput;
  error_message?: string;
}

// Checkpoint for approval UI
export interface ApprovalCheckpoint {
  id: string;
  agentName: AgentType;
  agentOutput: string;
  timestamp: Date;
  status: "pending" | "approved" | "rejected";
  feedback?: string;
  interruptId?: string;
}

// Stream state info for detecting interrupts
export interface StreamStateInfo {
  values?: StreamStateType;
  next?: string[];
  tasks?: any[];
  interrupts?: Interrupt[];
}
