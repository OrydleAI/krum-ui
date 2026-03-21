/**
 * Agent state types matching the krum-langgraph backend KrumState
 * These types synchronize frontend state handling with the krum-langgraph workflow
 */

// Agent types matching krum-langgraph agents (5 agents)
export type AgentType =
  | "supervisor"
  | "pm"
  | "architect"
  | "engineer"
  | "diagram";

// Simplified workflow status for krum-langgraph
export type WorkflowStatus =
  | "idle"
  | "working"
  | "awaiting_approval"
  | "completed"
  | "error";

// Interrupt types from backend (kept for future HITL support)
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

// ==========================================
// HITL interrupt types — preflight, plan, file_review
// ==========================================

// ── MCQ Clarification Types ──────────────────────────────────

/** A single selectable option within an MCQ question */
export interface MCQOption {
  id: string;
  label: string;
  description: string;
}

/** A structured multiple-choice question for project clarification */
export interface MCQQuestion {
  field: string;
  title: string;
  options: MCQOption[];
  allowMultiple: boolean;
  allowCustom: boolean;
  required: boolean;
}

/** Preflight conversation interrupt — supervisor asks clarifying questions before planning */
export interface PreflightInterrupt {
  type: "preflight_conversation";
  message: string;
  missingFields: ("tech_stack" | "scope" | "nfr" | "ui_style")[];
  /** When present, the frontend renders an MCQ card instead of free-text inputs. */
  questions?: MCQQuestion[];
}

/** MCQ trigger context — why the interrupt was raised */
export type MCQTrigger =
  | "preflight"
  | "conversational"
  | "pm_open_questions"
  | "blocked"
  | "error";

/** Standalone MCQ clarification interrupt (non-preflight triggers) */
export interface MCQClarificationInterrupt {
  type: "mcq_clarification";
  trigger: MCQTrigger;
  message: string;
  questions: MCQQuestion[];
}

/** A single answered question inside a resume payload */
export interface MCQAnswer {
  field: string;
  selected: string[];
  customValue: string;
}

/** Resume payload the frontend sends back for an MCQ interrupt */
export interface MCQClarificationResume {
  trigger: MCQTrigger;
  answers: MCQAnswer[];
}

/** Plan confirmation interrupt — presents the generated plan for user approval */
export interface AgentPlanItem {
  agent: 'pm' | 'architect' | 'diagram' | 'engineer';
  output: string;
  status: 'up_next' | 'queued';
}

export interface PlanConfirmationInterrupt {
  type: "plan_confirmation";
  agentsToRun: AgentPlanItem[];
  filesToCreate: string[];
  techStack: string;
  scope: string;
  nfr: string;
  uiStyle?: string;
  supervisorDefaultsApplied: string[];
}

/** Extended file review request with type discriminator, agent source, and review target */
export interface FileReviewRequest {
  type: "file_review";
  file_path: string;
  file_content: string;
  diff: string;
  tool_name: string;
  agent_name: string;
  review_target: "document" | "code" | "diagram";
  decision_id?: string;
  tool_call_id?: string;
  created_at?: string;
}

/** HITL request payload from CorporateHITLMiddleware */
export interface ActionRequest {
  name: string;
  args: Record<string, any>;
  description?: string;
  risk_level: string;
  action_class?: string;
  blast_radius?: string;
  policy_reason?: string;
  requires_second_approval?: boolean;
  constraints?: string[];
}

export interface HITLRequest {
  action_requests: ActionRequest[];
  review_configs: Array<{ action_name: string; allowed_decisions: string[]; args_schema?: Record<string, any> }>;
  policy_version: string;
  policy_scope: string;
  fail_closed: boolean;
  created_at: string;
}

/** Union of all Krum interrupt shapes coming from the backend */
export type KrumInterrupt =
  | PreflightInterrupt
  | MCQClarificationInterrupt
  | PlanConfirmationInterrupt
  | FileReviewRequest
  | HITLRequest;

// Interrupt from LangGraph state
export interface Interrupt {
  id: string;
  value: InterruptData;
  resumable: boolean;
  ns?: string[];
}

// Todo status for DeepAgents TodoListMiddleware
export type TodoStatus = "pending" | "in_progress" | "completed";

// Todo item for agent tasks (DeepAgents format)
export interface TodoItem {
  content: string;
  status: TodoStatus;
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
  status: "pending" | "active" | "completed" | "error" | "interrupted";
}

// Optional metadata attached to tool calls from stream context
export interface ToolCallMetadata {
  langgraph_node?: string;
  langgraph_path?: string[];
  run_id?: string;
  tool_call_id?: string;
}

// Tool call tracking
export interface ToolCall {
  id: string;
  name: string;
  args: any;
  result?: string;
  status: "pending" | "completed" | "error" | "interrupted";
  metadata?: ToolCallMetadata;
}

export type SubagentEventKind = "task" | "tool" | "think";

export interface SubagentExecutionEvent {
  id: string;
  kind: SubagentEventKind;
  name: string;
  status: ToolCall["status"];
  args?: Record<string, unknown>;
  result?: string;
  timestamp?: string;
  metadata?: ToolCallMetadata;
  parentTaskId?: string;
}

export interface MessageExecutionContext {
  sourceNode?: string;
  parentTaskId?: string;
  parentSubagentType?: string;
}

// Pending tool call info from krum-langgraph single tool call pattern
export interface PendingToolCall {
  tool_name: string;
  file_path: string | null;
  status: "pending" | "completed" | "error";
}

// Thread representation
export interface Thread {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}

// Last approval record (kept for future HITL support)
export interface LastApproval {
  agent: AgentType;
  approved: boolean;
  timestamp: string;
  feedback?: string;
}

// Human interaction record (kept for future HITL support)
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

// ==========================================
// Krum-langgraph specific artifact types
// ==========================================

// PM Requirements output
export interface PMRequirementsArtifact {
  requirements: string;
  success_criteria: string;
  constraints: string;
  status: "clarified" | "needs_input";
}

// Architect Design output
export interface ArchitectDesignArtifact {
  architecture: string;
  tech_stack: string;
  data_flow: string;
  considerations: string;
}

// Engineer Implementation output
export interface EngineerImplementationArtifact {
  implementation_plan: string;
  code_structure: string;
  api_endpoints?: string;
  testing_strategy: string;
  status: "planned" | "implemented" | "needs_review";
}

// Artifacts container matching krum-langgraph state
export interface KrumArtifacts {
  requirements?: PMRequirementsArtifact;
  architecture?: ArchitectDesignArtifact;
  implementation?: EngineerImplementationArtifact;
}

// State type for useStream hook matching krum-langgraph KrumState
// Extended with index signature for SDK compatibility
export interface StreamStateType extends Record<string, unknown> {
  messages: any[];
  goal?: string;
  next_agent?: AgentType | "FINISH";
  artifacts?: KrumArtifacts;
  iteration?: number;
  max_iterations?: number;
  revision_request?: string;
  
  // Project context for sandbox tools
  project_id?: number;
  
  // Single tool call pattern - agent returns after each tool
  current_agent?: AgentType;
  agent_needs_continue?: boolean;
  pending_tool_call?: PendingToolCall;
  
  // Legacy/optional fields kept for compatibility
  todos?: TodoItem[];
  files?: Record<string, string>;
  current_request?: string;
  requires_human_approval?: boolean;
  last_approval?: LastApproval;
  error_message?: string;
}

// Checkpoint for approval UI (kept for future HITL support)
export interface ApprovalCheckpoint {
  id: string;
  agentName: AgentType | string;
  agentOutput: string;
  timestamp: Date;
  status: "pending" | "approved" | "rejected";
  feedback?: string;
  interruptId?: string;
  hitlRequest?: HITLRequest;
  fileReview?: FileReviewRequest;
  preflightConversation?: PreflightInterrupt;
  mcqClarification?: MCQClarificationInterrupt;
  planConfirmation?: PlanConfirmationInterrupt;
  queueIndex?: number;
  escalationSuggested?: boolean;
}

// Stream state info for detecting interrupts
export interface StreamStateInfo {
  values?: StreamStateType;
  next?: string[];
  tasks?: any[];
  interrupts?: Interrupt[];
}

// Agent output structure (simplified for krum-langgraph)
export interface AgentOutput {
  content: string;
  artifacts?: Record<string, any>;
  metadata?: Record<string, any>;
  error?: boolean;
}

// Requirement info for project context
export interface RequirementInfo {
  id: string;
  description: string;
  priority?: "high" | "medium" | "low";
  status?: string;
}

// Project context
export interface ProjectContext {
  name?: string;
  description?: string;
  requirements?: RequirementInfo[];
}

// Full agent state matching krum-langgraph KrumState
export interface KrumAgentState {
  // Core state from krum-langgraph
  messages: any[];
  goal?: string;
  next_agent?: AgentType | "FINISH";
  artifacts?: KrumArtifacts;
  iteration?: number;
  max_iterations?: number;
  revision_request?: string;
  
  // Project context for sandbox tools
  project_id?: number;

  // Frontend state
  todos?: TodoItem[];
  files?: Record<string, string>;

  // Human-in-the-loop functionality (for future use)
  requires_human_approval?: boolean;
  approval_context?: Record<string, any>;
  last_approval?: LastApproval;

  // Error handling
  error_message?: string;
  error_context?: Record<string, any>;

  // Configuration
  config?: Record<string, any>;
  metadata?: Record<string, any>;
}

// Legacy EnhancedAgentState alias for backward compatibility
export type EnhancedAgentState = KrumAgentState;
