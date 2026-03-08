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
  c4Type?: 'system' | 'person' | 'container' | 'component' | 'store';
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
  /** C4 hierarchy parent: which system/container this node semantically belongs to.
   *  Set at creation time in scoped views (app/component). Used by the resolver
   *  to determine scope ancestry. Separate from `parentId` which is visual group nesting. */
  c4ParentId?: string;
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
  | 'collapsed-group'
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
    c4Type?: 'system' | 'person' | 'container' | 'component' | 'store';
    [key: string]: unknown;
  };
}

export interface WorkflowCanvasRef {
  resetZoom: () => void;
  fitToView: () => void;
  importWorkflow: (json: WorkflowJSON) => void;
  exportWorkflow: () => WorkflowJSON;
  forceSaveNow?: () => Promise<boolean>;
  /** Close the side panel with the normal slide-out animation. */
  closePanel?: () => void;
  /** Close the side panel instantly (no animation) — use when switching contexts like chat opening. */
  closePanelInstant?: () => void;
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
  /** Visual group nesting — which canvas group this node is inside. Per-node (global). */
  parentId?: string;
  /** C4 hierarchy parent — which system/container this node semantically belongs to.
   *  Used by the ancestry resolver to determine scope membership in scoped views.
   *  Separate from parentId (visual group). Set at node creation in scoped views. */
  c4ParentId?: string;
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
 * Sticky note content stored per view (not reusable across views).
 * Position lives in ViewDefinition.layout (keyed by sticky note ID).
 */
export interface ViewStickyNote {
  id: string;
  text: string;
  color?: string;
}

// ============================================================================
// View Kinds, Modes, and Membership
// ============================================================================

/** Hierarchical level of a view in the C4 drill hierarchy */
export type ViewKind = 'context' | 'app' | 'component';

/** How nodes are selected for this view */
export type ViewMode = 'manual' | 'derived' | 'mixed';

/** Membership definition — controls which nodes appear in a view */
export type ViewMembership =
  | {
      mode: 'manual';
      nodeIds: string[];
      edgeIds?: string[];
    }
  | {
      mode: 'derived';
      include?: {
        depth?: number;
        relationshipMode?: 'betweenIncluded' | 'allFromScope';
      };
      exclude?: {
        nodeIds?: string[];
        tagIds?: string[];
        externals?: boolean;
      };
      overrides?: {
        addNodeIds?: string[];
        removeNodeIds?: string[];
      };
    }
  | {
      mode: 'mixed';
      include?: {
        depth?: number;
        relationshipMode?: 'betweenIncluded' | 'allFromScope';
      };
      exclude?: {
        nodeIds?: string[];
        tagIds?: string[];
        externals?: boolean;
      };
      manual: {
        nodeIds?: string[];
        edgeIds?: string[];
      };
      overrides?: {
        addNodeIds?: string[];
        removeNodeIds?: string[];
      };
    };

/**
 * Project-wide view configuration.
 * Stored in WorkflowJSON.config (imported/exported as `config`; stored as `viewConfig` in modelStore).
 */
export interface WorkflowViewConfig {
  /** Default view mode for all views (project-wide in v1) */
  defaultMode: ViewMode;
  /** When true, context view includes immediate neighbors of scope nodes */
  includeContextNeighbors: boolean;
}

/**
 * Backward-compat alias for older code paths.
 * Sticky notes are now view-scoped (ViewDefinition.stickyNotes).
 */
export type ModelStickyNote = ViewStickyNote;

/**
 * Per-view definition: layout positions, group collapse state, canvas meta.
 * Multiple views can reference the same model nodes/edges.
 */
export interface ViewDefinition {
  id: string;
  name: string;
  /** Hierarchical C4 kind — determines allowed node types and drill behavior */
  kind: ViewKind;
  /** ID of the parent view (null/undefined for the root context view) */
  parentViewId?: string | null;
  /** Scope: the model node whose subtree this view renders (null = whole canvas for context view) */
  scopeNodeId: string | null;
  /**
   * Membership definition — controls which nodes appear in this view.
   * Legacy payloads with top-level nodeIds/edgeIds are normalized into { mode: 'manual', nodeIds, edgeIds }.
   */
  membership: ViewMembership;
  /** Sticky notes local to this view */
  stickyNotes?: Record<string, ViewStickyNote>;
  /** nodeId/stickyNoteId → position in this view */
  layout: Record<string, WorkflowLayoutEntry>;
  /** groupId → collapse state in this view */
  groupState: Record<string, { collapsed: boolean }>;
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
 *
 * Import/export alias: JSON key `config` ↔ store state key `viewConfig`.
 */
export interface WorkflowJSON {
  version: 2;
  /** Project-wide view configuration. Persisted as `config` in JSON. */
  config: WorkflowViewConfig;
  /** Maps model node ID → child view ID (single child per node in v1) */
  nodeToChildView: Record<string, string>;
  nodes: Record<string, ModelNode>;
  edges: Record<string, ModelEdge>;
  /** Legacy compatibility only. New payloads persist sticky notes inside each view. */
  stickyNotes: Record<string, ViewStickyNote>;
  views: Record<string, ViewDefinition>;
  activeViewId: string;
}

/**
 * Model clipboard data — model nodes + edges with relative positions.
 */
export interface ModelClipboardData {
  nodes: Record<string, ModelNode>;
  edges: Record<string, ModelEdge>;
  stickyNotes: Record<string, ViewStickyNote>;
  /** Relative positions for pasting with offset */
  layout: Record<string, WorkflowLayoutEntry>;
}
