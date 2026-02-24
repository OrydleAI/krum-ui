import type { Node, Edge, Viewport } from '@xyflow/react';

export interface WorkflowPosition {
  x: number;
  y: number;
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

export interface WorkflowJSON {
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
