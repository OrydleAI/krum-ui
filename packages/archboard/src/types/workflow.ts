import type { Node, Edge, Viewport } from '@xyflow/react';

export interface WorkflowPosition {
  x: number;
  y: number;
}

export interface WorkflowLayoutEntry extends WorkflowPosition {
  width?: number;
  height?: number;
}

export interface StickyNote {
  id: string;
  position: WorkflowPosition;
  text: string;
  color?: string;
  width?: number;
  height?: number;
}

export interface WorkflowNodeData {
  label: string;
  type?: string;
  c4Type?: 'system' | 'person' | 'container' | 'component';
  // Group collapse/expand state
  isCollapsed?: boolean;
  collapsedPosition?: WorkflowPosition;
  collapsedSize?: { width: number; height: number };
  expandedChildren?: string[]; // Store child node IDs when collapsed
  childPositions?: Record<string, WorkflowPosition>; // Store relative positions of children
  // C4 hierarchy fields
  registryType?: string; // key into nodeRegistry (service, container, database, file, component, etc.)
  c4Level?: 'context' | 'container' | 'component' | 'code';
  parentId?: string | null; // null for root system nodes
  children?: string[]; // derived or explicit
  collapsed?: boolean; // true => children hidden
  visible?: boolean; // used when collapsed to hide children
  metadata?: Record<string, unknown>; // e.g., runtime, language, repo path, codeTemplate
  icon?: string;
  description?: string;
  // Side panel fields
  scope?: 'external' | 'internal';
  status?: StatusType;
  tags?: string[];
  technologies?: string[];
  links?: Array<{ url: string; label?: string }>;
  // Sticky note specific data
  text?: string;
  color?: string;
  width?: number;
  height?: number;
  // Original type tracking for collapsed groups
  originalType?: string;
  [key: string]: unknown;
}

// Typed node types for React Flow
export type WorkflowNodeType =
  | 'workflow'
  | 'terminal-system'
  | 'default'
  | 'custom'
  | 'group'
  | 'sticky-note';

// Properly typed React Flow Node with our data shape
export type AppNode = Node<WorkflowNodeData, WorkflowNodeType>;

// Edge data for workflow edges
export interface WorkflowEdgeData {
  edgeType?: 'LR' | 'TB';
  isTunneled?: boolean;
  label?: string;
  [key: string]: unknown;
}

// Properly typed React Flow Edge with our data shape
export type AppEdge = Edge<WorkflowEdgeData>;

// Legacy interface for JSON import/export compatibility
export interface WorkflowNode {
  id: string;
  type: string;
  position: WorkflowPosition;
  data: WorkflowNodeData;
  // C4 hierarchy support
  parentId?: string | null;
  collapsed?: boolean;
  visible?: boolean;
}

export interface WorkflowConnection {
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  id: string; // Added id property
  type?: 'LR' | 'TB';
  label?: string;
}

export interface ConnectionEntry {
  'dest-node': string;
  index: number;
  label?: string;
  // Legacy payload compatibility only. New exports omit this field.
  type?: 'LR' | 'TB';
  // ⚠️ CRITICAL: Handle IDs must be preserved for deterministic edge reconstruction
  // Without these, XYFlow falls back to guessing handles during hydration
  sourceHandle?: string;
  targetHandle?: string;
}

export interface ConnectionsMap {
  [sourceNodeId: string]: ConnectionEntry[];
}

export interface WorkflowCanvasMeta {
  zoom: number;
  pan: WorkflowPosition;
}

export interface LegacyWorkflowJSON {
  nodes: WorkflowNode[];
  connections: ConnectionsMap;
  stickyNotes: StickyNote[];
  // Group state for collapsed/expanded groups
  hiddenNodes?: Record<string, WorkflowNode[]>; // groupId -> hidden nodes
  hiddenEdges?: Record<string, WorkflowConnection[]>; // groupId -> hidden edges
  meta: {
    canvas: WorkflowCanvasMeta;
    lastPrompt?: string;
    lastPromptAt?: string;
  };
}

export interface ReactFlowWorkflow {
  nodes: Node[];
  edges: Edge[];
  viewport: Viewport;
}

export interface NodeType {
  type: string;
  label: string;
  icon?: string;
  category?: string;
  data?: {
    label: string;
    description?: string;
    subcategory?: string;
    c4Type?: 'system' | 'person' | 'container' | 'component';
    [key: string]: unknown;
  };
}

export interface WorkflowCanvasRef {
  resetZoom: () => void;
  fitToView: () => void;
  importWorkflow: (json: WorkflowJSON) => void;
  exportWorkflow: () => WorkflowJSON;
  forceSaveNow?: () => Promise<boolean>;
}

export interface ClipboardData {
  nodes: WorkflowNode[];
  connections: ConnectionsMap;
  stickyNotes: StickyNote[];
}

// ============================================================================
// Model-View Types
// ============================================================================

/**
 * Status type for nodes and edges.
 */
export type StatusType = 'live' | 'future' | 'deprecated' | 'removed';

/**
 * Canonical model node — global, never mutated by view changes (collapse/expand).
 * Position is NOT stored here — it lives in ViewDefinition.layout.
 */
export interface ModelNode {
  id: string;
  type: WorkflowNodeType;
  data: WorkflowNodeData;
  parentId?: string;
}

/**
 * Source or destination endpoint of a model edge.
 */
export interface EdgeEndpoint {
  nodeId: string;
  handle?: string; // "right" | "left" | "top" | "bottom" — optional for default handles
}

/**
 * Canonical model edge — global identity, never mutated by view changes.
 * No tunnel edge rewriting — proxy edges are computed at render time.
 */
export interface ModelEdge {
  id: string;
  name?: string;
  source: EdgeEndpoint;
  dest: EdgeEndpoint;
  direction?: 'outgoing' | 'bidirectional' | 'none';
  // Side panel fields
  via?: string;
  status?: StatusType;
  tags?: string[];
  technologies?: string[];
  links?: Array<{ url: string; label?: string }>;
}

/**
 * Sticky note in the model — identity + content only, no position.
 * Position lives in ViewDefinition.layout (keyed by sticky note ID).
 */
export interface ModelStickyNote {
  id: string;
  text: string;
  color?: string;
  width?: number;
  height?: number;
}

/**
 * Per-view definition: layout positions, group collapse state, canvas meta.
 * Multiple views can reference the same model nodes/edges.
 */
export interface ViewDefinition {
  id: string;
  name: string;
  /** Which model nodes this view includes */
  nodeIds: string[];
  /** Which model edges this view includes */
  edgeIds: string[];
  /** nodeId/stickyNoteId → position in this view */
  layout: Record<string, WorkflowLayoutEntry>;
  /** groupId → collapse state in this view */
  groupState: Record<string, { collapsed: boolean }>;
  /** Optional: scope to a specific node's subtree (null = whole canvas) */
  scopeNodeId?: string | null;
  meta: {
    canvas: WorkflowCanvasMeta;
    lastPrompt?: string;
    lastPromptAt?: string;
  };
}

/**
 * Workflow JSON — global model + views.
 * All nodes and edges always exist in the model.
 * Views control visibility, positions, and collapse state.
 */
export interface WorkflowJSON {
  version: 2;
  nodes: Record<string, ModelNode>;
  edges: Record<string, ModelEdge>;
  stickyNotes: Record<string, ModelStickyNote>;
  views: Record<string, ViewDefinition>;
  activeViewId: string;
}

/**
 * Model clipboard data — model nodes + edges with relative positions.
 */
export interface ModelClipboardData {
  nodes: Record<string, ModelNode>;
  edges: Record<string, ModelEdge>;
  stickyNotes: Record<string, ModelStickyNote>;
  /** Relative positions for pasting with offset */
  layout: Record<string, WorkflowLayoutEntry>;
}
