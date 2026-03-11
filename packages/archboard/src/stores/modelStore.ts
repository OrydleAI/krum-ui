/**
 * Model Store — canonical data store.
 *
 * This is the SINGLE SOURCE OF TRUTH for all archboard data.
 * All nodes and edges always exist here, regardless of view state.
 * Collapse/expand is a view-only operation — model is never mutated.
 *
 * Position and dimensions live in the active view's layout, not in the model.
 *
 * Key aliases (explicit):
 *   JSON key `config`       ↔ store state key `viewConfig`
 *   JSON key `nodeToChildView` is persisted as-is
 *   `viewNavigationStack`  lives in workflowStore — never exported here
 */

import { generateUniqueSlug } from '../utils/slugUtils';

import { create } from 'zustand';
import type { Viewport } from '@xyflow/react';
import type {
  ModelNode,
  ModelEdge,
  ModelStickyNote,
  ViewDefinition,
  ViewKind,
  ViewMembership,
  WorkflowJSON,
  WorkflowViewConfig,
  WorkflowNodeType,
  WorkflowLayoutEntry,
  WorkflowPosition,
  WorkflowNodeData,
} from '../types/workflow';

// ============================================================================
// History Types (session-only — never persisted)
// ============================================================================

/**
 * A single undo/redo history entry.
 * Contains a full model snapshot, the view that was active when the edit
 * occurred, and the canvas viewport at that time.
 *
 * History is session-only: cleared on import, never written to WorkflowJSON.
 */
export interface HistoryEntry {
  /** Full model snapshot captured via exportData(). */
  snapshot: WorkflowJSON;
  /** The active view when this entry was saved. */
  activeViewId: string;
  /** Canvas viewport at the time of the save. */
  viewport: Viewport;
}
import { createEmptyWorkflow, DEFAULT_VIEW_CONFIG } from '../utils/modelMigration';
import { persist, createJSONStorage } from 'zustand/middleware';
import { resolveVisibleSets } from './viewDerived';
import {
  expandGroupBoundaries,
  shrinkGroupBoundaries,
  getAllowedNodeTypesForView,
} from './viewDerived';

// ============================================================================
// Constants
// ============================================================================
const DEFAULT_VIEW_ID = 'view_default';
const emptyWorkflow = createEmptyWorkflow();

function mergeLayoutEntry(
  existing: WorkflowLayoutEntry | undefined,
  incoming: WorkflowLayoutEntry
): WorkflowLayoutEntry {
  return {
    x: incoming.x,
    y: incoming.y,
    ...(typeof incoming.width === 'number'
      ? { width: incoming.width }
      : typeof existing?.width === 'number'
        ? { width: existing.width }
        : {}),
    ...(typeof incoming.height === 'number'
      ? { height: incoming.height }
      : typeof existing?.height === 'number'
        ? { height: existing.height }
        : {}),
  };
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * Infer child view kind from the C4 type of the parent node.
 * system → app, container|store → component, person → undefined (non-drillable).
 */
function inferChildViewKind(node: ModelNode): ViewKind | undefined {
  const c4Type = node.data?.c4Type;
  if (c4Type === 'system') return 'app';
  if (c4Type === 'container' || c4Type === 'store') return 'component';
  return undefined; // person / unknown — non-drillable
}

/** Generate a stable unique view ID. */
function generateViewId(): string {
  return `view_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Normalize a raw view payload into a fully-formed ViewDefinition.
 * Handles backward compatibility: old `nodeIds`/`edgeIds` shape → membership.
 */
function ensureViewDefinition(
  view: (Partial<ViewDefinition> & { nodeIds?: string[]; edgeIds?: string[] }) | undefined,
  _allNodeIds: string[],
  _allEdgeIds: string[],
  legacyStickyNotes: Record<string, ModelStickyNote> = {}
): ViewDefinition {
  const defaultView = emptyWorkflow.views[DEFAULT_VIEW_ID];
  const layout = view?.layout && typeof view.layout === 'object' ? view.layout : {};
  const groupState = view?.groupState && typeof view.groupState === 'object' ? view.groupState : {};

  // Backward compat: convert old nodeIds/edgeIds into manual membership
  let membership: ViewMembership;
  if (view?.membership) {
    membership = view.membership;
  } else if (Array.isArray((view as Record<string, unknown>)?.nodeIds)) {
    const legacyNodeIds: string[] = (view as Record<string, unknown>).nodeIds as string[] ?? [];
    membership = { overrides: { addNodeIds: legacyNodeIds } };
  } else {
    membership = {};
  }

  // Build stickyNotes from view.stickyNotes, fallback to legacyStickyNotes
  const rawStickyNotes = view?.stickyNotes && typeof view.stickyNotes === 'object' ? view.stickyNotes : {};
  const stickyNotes: Record<string, ModelStickyNote> = {};
  for (const [noteId, rawNote] of Object.entries(rawStickyNotes)) {
    if (!noteId || typeof rawNote !== 'object' || rawNote === null) continue;
    const typedNote = rawNote as Partial<ModelStickyNote>;
    stickyNotes[noteId] = {
      id: typeof typedNote.id === 'string' ? typedNote.id : noteId,
      text: typeof typedNote.text === 'string' ? typedNote.text : '',
      ...(typeof typedNote.color === 'string' ? { color: typedNote.color } : {}),
    };
  }
  // Legacy fallback: hydrate from deprecated top-level stickyNotes if view has layout entry
  if (Object.keys(stickyNotes).length === 0) {
    for (const [noteId, note] of Object.entries(legacyStickyNotes)) {
      if (!layout[noteId]) continue;
      stickyNotes[noteId] = {
        id: noteId,
        text: typeof note.text === 'string' ? note.text : '',
        ...(typeof note.color === 'string' ? { color: note.color } : {}),
      };
    }
  }

  return {
    id: view?.id || defaultView.id,
    name: view?.name || defaultView.name,
    kind: view?.kind || defaultView.kind,
    parentViewId: view?.parentViewId ?? defaultView.parentViewId,
    scopeNodeId: view?.scopeNodeId ?? defaultView.scopeNodeId,
    membership,
    stickyNotes,
    layout,
    groupState,
    meta: {
      canvas: {
        zoom: view?.meta?.canvas?.zoom ?? defaultView.meta.canvas.zoom,
        pan: {
          x: view?.meta?.canvas?.pan?.x ?? defaultView.meta.canvas.pan.x,
          y: view?.meta?.canvas?.pan?.y ?? defaultView.meta.canvas.pan.y,
        },
      },
      ...(view?.meta?.lastPrompt ? { lastPrompt: view.meta.lastPrompt } : {}),
      ...(view?.meta?.lastPromptAt ? { lastPromptAt: view.meta.lastPromptAt } : {}),
    },
  };
}

// ============================================================================
// State Interface
// ============================================================================

export interface ModelStoreState {
  // === Canonical model (never changes on view switch) ===
  nodes: Record<string, ModelNode>;
  edges: Record<string, ModelEdge>;

  // === Views ===
  views: Record<string, ViewDefinition>;
  activeViewId: string;

  // === Project-level view config (persisted as `config` in WorkflowJSON) ===
  viewConfig: WorkflowViewConfig;

  // === Persisted node → child view mapping ===
  nodeToChildView: Record<string, string>;

  // === Model mutations ===
  addModelNode: (node: ModelNode, position: WorkflowPosition) => void;
  removeModelNode: (id: string) => void;
  updateModelNode: (id: string, updates: Partial<ModelNode>) => void;
  updateModelNodeData: (id: string, data: Partial<WorkflowNodeData>) => void;
  addModelEdge: (edge: ModelEdge) => void;
  removeModelEdge: (id: string) => void;
  updateModelEdge: (id: string, updates: Partial<ModelEdge>) => void;

  // === Sticky note mutations ===
  addModelStickyNote: (note: ModelStickyNote, position: WorkflowLayoutEntry) => void;
  removeModelStickyNote: (id: string) => void;
  updateModelStickyNote: (id: string, updates: Partial<ModelStickyNote>) => void;

  // === View mutations ===
  updateNodePosition: (nodeId: string, position: WorkflowLayoutEntry) => void;
  updateNodePositions: (positions: Record<string, WorkflowLayoutEntry>) => void;
  updateGroupCollapse: (groupId: string, collapsed: boolean) => void;
  updateViewMeta: (meta: Partial<ViewDefinition['meta']>) => void;
  updateViewCanvas: (canvas: Partial<ViewDefinition['meta']['canvas']>) => void;

  // === Group model mutations (hierarchy only — no position changes) ===
  setNodeParent: (nodeId: string, parentId: string | undefined) => void;
  updateGroupStyle: (groupId: string, style: Record<string, unknown>) => void;

  // === Drag & boundary actions ===
  /**
   * Apply position changes during drag.
   * Updates view.layout + expands group boundaries as needed.
   */
  applyDragPositions: (
    changes: Array<{ nodeId: string; position: WorkflowPosition }>
  ) => void;
  /**
   * Finalize drag (drop event).
   * Shrinks group boundaries + returns true if changes were made (caller can trigger history).
   */
  applyDropShrink: (droppedNodeIds: string[]) => boolean;
  /**
   * Handle collapsed group drag: moves expanded-position by delta.
   * Children's relative positions remain stable for when the group re-expands.
   */
  applyCollapsedGroupDrag: (
    groupId: string,
    delta: WorkflowPosition
  ) => void;

  // === View navigation actions ===
  /** Create root context view (called on new project / importData fallback). */
  createRootContextView: () => void;
  /**
   * Create a child view for a drillable node.
   * Kind mapping: system → app, container|store → component, person → no-op.
   * Returns the new view ID, or undefined if node is not drillable.
   */
  createChildViewForNode: (nodeId: string) => string | undefined;
  /**
   * Switch active view to the child of the given node.
   * If no child view exists, creates one first.
   * Returns the child view ID.
   */
  openChildView: (nodeId: string) => string | undefined;
  /** Switch the active view to the given viewId (also used by goBackView in workflowStore). */
  setActiveView: (viewId: string) => void;
  /** Rename an existing view. */
  renameView: (viewId: string, name: string) => void;
  /**
   * Delete a view and cascade-delete all child views + their nodeToChildView mappings.
   * Falls back to the first remaining view as active.
   */
  deleteView: (viewId: string) => void;
  /** Toggle context neighbor enrichment flag. */
  setIncludeContextNeighbors: (enabled: boolean) => void;
  /**
   * Update derived overrides for a specific view.
   */
  setDerivedOverrides: (
    viewId: string,
    overrides: { addNodeIds?: string[]; removeNodeIds?: string[] }
  ) => void;

  /**
   * Hide nodes from the active view without deleting them from the model.
   * - Manual views: removes from membership.nodeIds and connected edges from membership.edgeIds,
   *   and removes layout entries.
   * - Derived / mixed views: adds to overrides.removeNodeIds so the resolver skips them.
   *
   * Use this when the user chooses "remove from this diagram" instead of "delete from model".
   */
  hideNodesFromActiveView: (nodeIds: string[]) => void;
  /**
   * Remove a single node's layout entry from the active view without touching the model.
   * Used when the scope group is "deleted" by the user — the model node must survive.
   */
  removeNodeFromLayout: (nodeId: string) => void;

  // === Import/export ===
  importData: (data: WorkflowJSON) => void;
  exportData: () => WorkflowJSON;
  resetModel: () => void;

  // === Session-only undo/redo history (never persisted to WorkflowJSON) ===
  /** All history entries for this session. Cleared on import/reset. */
  history: HistoryEntry[];
  /** Index of the current (most recently applied) entry. -1 = empty stack. */
  historyIndex: number;
  /** Maximum number of entries to retain. Oldest are dropped when exceeded. */
  maxHistorySize: number;
  /**
   * Push a new entry onto the history stack at historyIndex + 1.
   * Truncates any redo entries beyond current index.
   * Drops the oldest entry if maxHistorySize is exceeded.
   */
  saveHistoryEntry: (entry: HistoryEntry) => void;
  /**
   * Restore model data from history[index] and set historyIndex = index.
   * Does NOT call rederiveFromModel — caller is responsible for that.
   * Does NOT clear history — safe to call from undo/redo orchestrator.
   */
  applyHistoryEntry: (index: number) => void;
  /** Returns true when there is a previous entry to undo to. */
  historyCanUndo: () => boolean;
  /** Returns true when there is a next entry to redo to. */
  historyCanRedo: () => boolean;
  /** Clear the entire history stack. Called on import/reset. */
  clearHistory: () => void;

  // === Helpers ===
  getActiveView: () => ViewDefinition;
  getNodePosition: (nodeId: string) => WorkflowPosition | undefined;
  isGroupCollapsed: (groupId: string) => boolean;
  getDescendants: (nodeId: string) => string[];
  getAncestors: (nodeId: string) => string[];
}

// ============================================================================
// Store
// ============================================================================

export const useModelStore = create<ModelStoreState>((set, get) => ({
  // --- Initial state ---
  nodes: { ...emptyWorkflow.nodes },
  edges: { ...emptyWorkflow.edges },
  views: { ...emptyWorkflow.views },
  activeViewId: emptyWorkflow.activeViewId,
  viewConfig: { ...DEFAULT_VIEW_CONFIG },
  nodeToChildView: {},

  // --- Session-only history (never persisted) ---
  history: [],
  historyIndex: -1,
  maxHistorySize: 20,

  // ========================================================================
  // Model Node Mutations
  // ========================================================================

  addModelNode: (node, position) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;

      // Generate a unique slugId for the new node based on its label
      const existingSlugs = new Set(
        Object.values(state.nodes)
          .map((n) => n.slugId)
          .filter((s): s is string => !!s)
      );

      const newNode = { ...node };
      if (!newNode.slugId && newNode.data?.label) {
        newNode.slugId = generateUniqueSlug(newNode.data.label, existingSlugs);
      }

      // Derived overrides logic automatically includes scoped nodes.
      // Explicit node additions via the palette are automatically part of the layout.
      return {
        nodes: { ...state.nodes, [newNode.id]: newNode },
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            layout: { ...view.layout, [node.id]: position },
          },
        },
      };
    }),

  removeModelNode: (id) => {
    // 1. Cascade delete associated child view if it exists
    const state = get();
    const childViewId = state.nodeToChildView[id];
    if (childViewId && state.views[childViewId]) {
      // Use existing deleteView function to clean up the child view
      // and its descendants structurally.
      get().deleteView(childViewId);
    }

    set((state) => {
      const { [id]: _removed, ...remainingNodes } = state.nodes;
      const view = state.views[state.activeViewId];
      if (!view) return { nodes: remainingNodes };

      // Also remove edges referencing this node
      const remainingEdges: Record<string, ModelEdge> = {};
      const removedEdgeIds = new Set<string>();
      for (const [edgeId, edge] of Object.entries(state.edges)) {
        if (edge.source.nodeId === id || edge.dest.nodeId === id) {
          removedEdgeIds.add(edgeId);
        } else {
          remainingEdges[edgeId] = edge;
        }
      }

      const { [id]: _layoutRemoved, ...remainingLayout } = view.layout;
      const { [id]: _gsRemoved, ...remainingGroupState } = view.groupState;

      // Also remove from nodeToChildView if mapped
      const { [id]: _childViewRemoved, ...remainingNodeToChildView } = state.nodeToChildView;

      const newState = {
        nodes: remainingNodes,
        edges: remainingEdges,
        nodeToChildView: remainingNodeToChildView,
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            layout: remainingLayout,
            groupState: remainingGroupState,
          },
        },
      };

      // Clean up the deleted node from all view membership overrides
      for (const [viewId, v] of Object.entries(newState.views)) {
        if (v.membership?.overrides) {
          const removedAdd = v.membership.overrides.addNodeIds?.filter((nId: string) => nId !== id);
          const removedRemove = v.membership.overrides.removeNodeIds?.filter((nId: string) => nId !== id);
          
          newState.views[viewId] = {
            ...newState.views[viewId],
            membership: {
              ...v.membership,
              overrides: {
                ...v.membership.overrides,
                addNodeIds: removedAdd?.length ? removedAdd : undefined,
                removeNodeIds: removedRemove?.length ? removedRemove : undefined,
              }
            }
          };
        }
      }

      return newState;
    });
  },

  updateModelNode: (id, updates) =>
    set((state) => {
      const existing = state.nodes[id];
      if (!existing) return state;
      return {
        nodes: { ...state.nodes, [id]: { ...existing, ...updates, id } },
      };
    }),

  updateModelNodeData: (id, data) =>
    set((state) => {
      const existing = state.nodes[id];
      if (!existing) return state;

      let newSlugId = existing.slugId;
      // If label changed, generate a new slug
      if (typeof data.label === 'string' && data.label !== existing.data.label) {
        const existingSlugs = new Set(
          Object.values(state.nodes)
            .map((n) => n.slugId)
            .filter((s): s is string => !!s)
        );
        // Exclude current slug from "existing" if we are renaming ourselves
        if (existing.slugId) existingSlugs.delete(existing.slugId);
        
        newSlugId = generateUniqueSlug(data.label, existingSlugs);
      }

      return {
        nodes: {
          ...state.nodes,
          [id]: { 
            ...existing, 
            data: { ...existing.data, ...data },
            ...(newSlugId ? { slugId: newSlugId } : {}),
          },
        },
      };
    }),

  // ========================================================================
  // Model Edge Mutations
  // ========================================================================

  addModelEdge: (edge) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;

      // Edge connectivity is automatically resolved based on visible nodes
      return {
        edges: { ...state.edges, [edge.id]: edge },
        views: {
          ...state.views,
          [state.activeViewId]: view,
        },
      };
    }),

  removeModelEdge: (id) =>
    set((state) => {
      const { [id]: _removed, ...remainingEdges } = state.edges;
      const view = state.views[state.activeViewId];
      if (!view) return { edges: remainingEdges };

      return {
        edges: remainingEdges,
        views: {
          ...state.views,
          [state.activeViewId]: view,
        },
      };
    }),

  updateModelEdge: (id, updates) =>
    set((state) => {
      const existing = state.edges[id];
      if (!existing) return state;
      return {
        edges: { ...state.edges, [id]: { ...existing, ...updates, id } },
      };
    }),

  // ========================================================================
  // Sticky Note Mutations
  // ========================================================================

  addModelStickyNote: (note, position) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      const sanitizedNote: ModelStickyNote = {
        id: note.id,
        text: typeof note.text === 'string' ? note.text : '',
        ...(typeof note.color === 'string' ? { color: note.color } : {}),
      };

      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            stickyNotes: { ...(view.stickyNotes ?? {}), [note.id]: sanitizedNote },
            layout: { ...view.layout, [note.id]: position },
          },
        },
      };
    }),

  removeModelStickyNote: (id) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;

      const { [id]: _layoutRemoved, ...remainingLayout } = view.layout;
      const { [id]: _stickyRemoved, ...remainingStickyNotes } = view.stickyNotes ?? {};
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            stickyNotes: remainingStickyNotes,
            layout: remainingLayout,
          },
        },
      };
    }),

  updateModelStickyNote: (id, updates) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      const existing = view.stickyNotes?.[id];
      if (!existing) return state;
      const nextStickyNote: ModelStickyNote = {
        id,
        text: typeof updates.text === 'string' ? updates.text : existing.text,
        ...(typeof updates.color === 'string'
          ? { color: updates.color }
          : typeof existing.color === 'string'
            ? { color: existing.color }
            : {}),
      };
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            stickyNotes: { ...(view.stickyNotes ?? {}), [id]: nextStickyNote },
          },
        },
      };
    }),

  // ========================================================================
  // View Mutations
  // ========================================================================

  updateNodePosition: (nodeId, position) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      const existing = view.layout[nodeId];
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            layout: { ...view.layout, [nodeId]: mergeLayoutEntry(existing, position) },
          },
        },
      };
    }),

  updateNodePositions: (positions) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      const mergedPositions: Record<string, WorkflowLayoutEntry> = {};
      for (const [nodeId, position] of Object.entries(positions)) {
        mergedPositions[nodeId] = mergeLayoutEntry(view.layout[nodeId], position);
      }
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            layout: { ...view.layout, ...mergedPositions },
          },
        },
      };
    }),

  updateGroupCollapse: (groupId, collapsed) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            groupState: {
              ...view.groupState,
              [groupId]: { collapsed },
            },
          },
        },
      };
    }),

  updateViewMeta: (meta) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            meta: { ...view.meta, ...meta },
          },
        },
      };
    }),

  updateViewCanvas: (canvas) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            meta: {
              ...view.meta,
              canvas: { ...view.meta.canvas, ...canvas },
            },
          },
        },
      };
    }),

  // ========================================================================
  // Group Model Mutations (hierarchy changes — no position changes)
  // ========================================================================

  setNodeParent: (nodeId, parentId) =>
    set((state) => {
      const existing = state.nodes[nodeId];
      if (!existing) return state;

      const updated: ModelNode = { ...existing };
      if (parentId) {
        updated.parentId = parentId;
      } else {
        delete updated.parentId;
      }
      return {
        nodes: { ...state.nodes, [nodeId]: updated },
      };
    }),

  updateGroupStyle: (groupId, style) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      if (!state.nodes[groupId]) return state;
      const current = view.layout[groupId] ?? { x: 0, y: 0 };
      const width = typeof style.width === 'number' ? style.width : current.width;
      const height = typeof style.height === 'number' ? style.height : current.height;
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            layout: {
              ...view.layout,
              [groupId]: {
                ...current,
                ...(typeof width === 'number' ? { width } : {}),
                ...(typeof height === 'number' ? { height } : {}),
              },
            },
          },
        },
      };
    }),

  // ========================================================================
  // Drag & Boundary Actions
  // ========================================================================

  applyDragPositions: (changes) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;

      // Start with requested position updates
      const newLayout = { ...view.layout };
      for (const { nodeId, position } of changes) {
        newLayout[nodeId] = mergeLayoutEntry(newLayout[nodeId], position);
      }

      // Compute boundary expansion
      const expansion = expandGroupBoundaries(changes, state.nodes, newLayout);

      // Merge layout updates (positions + dimensions)
      for (const [id, pos] of Object.entries(expansion.layoutUpdates)) {
        newLayout[id] = mergeLayoutEntry(newLayout[id], pos);
      }

      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            layout: newLayout,
          },
        },
      };
    }),

  applyDropShrink: (droppedNodeIds) => {
    const state = get();
    const view = state.views[state.activeViewId];
    if (!view) return false;

    const shrink = shrinkGroupBoundaries(droppedNodeIds, state.nodes, view.layout);

    const hasLayoutChanges = Object.keys(shrink.layoutUpdates).length > 0;
    if (!hasLayoutChanges) return false;

    const newLayout = { ...view.layout };
    for (const [id, pos] of Object.entries(shrink.layoutUpdates)) {
      newLayout[id] = mergeLayoutEntry(newLayout[id], pos);
    }

    set({
      views: {
        ...state.views,
        [state.activeViewId]: {
          ...view,
          layout: newLayout,
        },
      },
    });
    return true;
  },

  applyCollapsedGroupDrag: (groupId, delta) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;

      const currentPos = view.layout[groupId] ?? { x: 0, y: 0 };
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            layout: {
              ...view.layout,
              [groupId]: mergeLayoutEntry(currentPos, {
                x: currentPos.x + delta.x,
                y: currentPos.y + delta.y,
              }),
            },
          },
        },
      };
    }),

  // ========================================================================
  // Import/Export
  // ========================================================================

  importData: (data) =>
    set(() => {
      const nodes: Record<string, ModelNode> = {};
      const extractedStickyNotes: Record<string, ModelStickyNote> = {};
      const rawNodes = data.nodes && typeof data.nodes === 'object' ? data.nodes : {};
      for (const [nodeId, node] of Object.entries(rawNodes)) {
        if (node?.type === 'sticky-note') {
          const nodeData =
            node.data && typeof node.data === 'object'
              ? (node.data as Record<string, unknown>)
              : {};
          extractedStickyNotes[nodeId] = {
            id: nodeId,
            text: typeof nodeData.text === 'string' ? nodeData.text : '',
            ...(typeof nodeData.color === 'string' ? { color: nodeData.color } : {}),
          };
          continue;
        }
        nodes[nodeId] = node as ModelNode;
      }
      const edges = { ...data.edges };
      const legacyStickyNotes = { ...extractedStickyNotes };
      const allNodeIds = Object.keys(nodes);
      const allEdgeIds = Object.keys(edges);

      const rawViews = data.views && typeof data.views === 'object' ? data.views : {};
      const normalizedViews: Record<string, ViewDefinition> = {};
      for (const [viewId, rawView] of Object.entries(rawViews)) {
        normalizedViews[viewId] = ensureViewDefinition(
          { ...(rawView as Partial<ViewDefinition>), id: viewId },
          allNodeIds,
          allEdgeIds,
          legacyStickyNotes
        );
      }

      if (Object.keys(normalizedViews).length === 0) {
        normalizedViews[DEFAULT_VIEW_ID] = ensureViewDefinition(
          undefined,
          allNodeIds,
          allEdgeIds,
          legacyStickyNotes
        );
      }

      const activeViewId =
        typeof data.activeViewId === 'string' && normalizedViews[data.activeViewId]
          ? data.activeViewId
          : Object.keys(normalizedViews)[0];

      // Import alias: JSON `config` → store `viewConfig`
      const viewConfig: WorkflowViewConfig =
        data.config && typeof data.config === 'object'
          ? { ...DEFAULT_VIEW_CONFIG, ...data.config }
          : { ...DEFAULT_VIEW_CONFIG };

      const nodeToChildView: Record<string, string> =
        data.nodeToChildView && typeof data.nodeToChildView === 'object'
          ? { ...data.nodeToChildView }
          : {};

      // c4ParentId repair pass: for scoped views (app/component), ensure every node that
      // appears in the view's layout has top-level c4ParentId set for the ancestry resolver.
      //
      // Two cases handled:
      //   1. data.c4ParentId is set but top-level c4ParentId is missing (e.g. after backend
      //      normalization stripped it): promote data.c4ParentId → top-level.
      //   2. Neither top-level nor data.c4ParentId is set (legacy export or node created before
      //      c4ParentId was introduced): assign scopeNodeId as the c4ParentId.
      //
      // Guards: skip the scope node itself; skip nodes whose c4Type is not in the allowed
      // set for the view kind (e.g. context actors added via addNodeIds override).
      for (const view of Object.values(normalizedViews)) {
        if (view.scopeNodeId && (view.kind === 'app' || view.kind === 'component')) {
          const allowedC4Types = new Set(getAllowedNodeTypesForView(view.kind));
          for (const nodeId of Object.keys(view.layout)) {
            if (nodeId === view.scopeNodeId) continue; // never touch the scope node itself
            const node = nodes[nodeId];
            if (!node) continue;
            // Case 1: top-level c4ParentId missing but data.c4ParentId is set — promote it.
            const dataC4ParentId = typeof node.data?.c4ParentId === 'string' ? node.data.c4ParentId : undefined;
            if (!node.c4ParentId && dataC4ParentId) {
              node.c4ParentId = dataC4ParentId;
              continue;
            }
            // Case 2: completely missing — assign scopeNodeId, but only for primary child types.
            if (node.c4ParentId) continue; // already has it — do not overwrite
            const c4Type = node.data?.c4Type as string | undefined;
            if (!c4Type || !allowedC4Types.has(c4Type)) continue; // only repair primary child types
            node.c4ParentId = view.scopeNodeId;
            node.data = { ...node.data, c4ParentId: view.scopeNodeId };
          }
        }
      }

      return {
        nodes,
        edges,
        views: normalizedViews,
        activeViewId,
        viewConfig,
        nodeToChildView,
      };
    }),

  exportData: (): WorkflowJSON => {
    const state = get();
    return {
      version: 2,
      // Export alias: store `viewConfig` → JSON `config`
      config: { ...state.viewConfig },
      nodeToChildView: { ...state.nodeToChildView },
      nodes: { ...state.nodes },
      edges: { ...state.edges },

      views: { ...state.views },
      activeViewId: state.activeViewId,
    };
  },

  resetModel: () =>
    set(() => {
      const empty = createEmptyWorkflow();
      return {
        nodes: { ...empty.nodes },
        edges: { ...empty.edges },
        views: { ...empty.views },
        activeViewId: empty.activeViewId,
        viewConfig: { ...DEFAULT_VIEW_CONFIG },
        nodeToChildView: {},
        // Also clear history on model reset
        history: [],
        historyIndex: -1,
      };
    }),

  // ========================================================================
  // Session-only History Actions (never persisted)
  // ========================================================================

  saveHistoryEntry: (entry) =>
    set((state) => {
      // Truncate redo branch at current historyIndex
      const base = state.history.slice(0, state.historyIndex + 1);
      const newHistory = [...base, entry];

      if (newHistory.length > state.maxHistorySize) {
        // Drop the oldest entry to stay within budget.
        // After shift the new entry lands at maxHistorySize - 1.
        newHistory.shift();
        return { history: newHistory, historyIndex: state.maxHistorySize - 1 };
      }

      return { history: newHistory, historyIndex: newHistory.length - 1 };
    }),

  applyHistoryEntry: (index) => {
    const state = get();
    const entry = state.history[index];
    if (!entry) return;
    const { snapshot } = entry;
    // Restore model data from the snapshot — do NOT touch history[] or
    // maxHistorySize. historyIndex is moved to `index` atomically.
    set({
      nodes: { ...snapshot.nodes },
      edges: { ...snapshot.edges },
      views: { ...snapshot.views },
      activeViewId: entry.activeViewId,
      viewConfig: { ...snapshot.config },
      nodeToChildView: { ...snapshot.nodeToChildView },
      historyIndex: index,
    });
  },

  historyCanUndo: () => get().historyIndex > 0,

  historyCanRedo: () => {
    const { historyIndex, history } = get();
    return historyIndex < history.length - 1;
  },

  clearHistory: () => set({ history: [], historyIndex: -1 }),

  // ========================================================================
  // View Navigation Actions
  // ========================================================================

  createRootContextView: () =>
    set((state) => {
      const viewId = DEFAULT_VIEW_ID;
      const rootView: ViewDefinition = {
        id: viewId,
        name: 'Context View',
        kind: 'context',
        parentViewId: null,
        scopeNodeId: null,
        membership: {},
        layout: {},
        groupState: {},
        meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
      };
      // Only create if not already present
      if (state.views[viewId]) return state;
      return {
        views: { ...state.views, [viewId]: rootView },
        activeViewId: viewId,
      };
    }),

  createChildViewForNode: (nodeId) => {
    const state = get();
    const node = state.nodes[nodeId];
    if (!node) return undefined;

    const childKind = inferChildViewKind(node);
    if (!childKind) return undefined; // non-drillable (person)

    // Already has a child view
    if (state.nodeToChildView[nodeId]) return state.nodeToChildView[nodeId];

    const childViewId = generateViewId();
    const kindLabels: Record<string, string> = { app: 'App View', component: 'Component View' };
    const childViewName = node.data?.label ?? 'Node';
    
    // Generate view-level slug
    const existingViewSlugs = new Set(
      Object.values(state.views)
        .map((v) => v.slugId)
        .filter((s): s is string => !!s)
    );
    const slugId = generateUniqueSlug(childViewName, existingViewSlugs);

    const childView: ViewDefinition = {
      id: childViewId,
      name: childViewName,
      slugId,
      kind: childKind,
      parentViewId: state.activeViewId,
      scopeNodeId: nodeId,
      membership: {},
      // Seed the scope node as a group at a predictable position so the child view
      // opens with a visible scope group already placed on the canvas.
      layout: { [nodeId]: { x: 50, y: 50, width: 700, height: 450 } },
      groupState: {},
      meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
    };

    set({
      views: { ...state.views, [childViewId]: childView },
      nodeToChildView: { ...state.nodeToChildView, [nodeId]: childViewId },
    });

    return childViewId;
  },

  openChildView: (nodeId) => {
    const state = get();
    const existing = state.nodeToChildView[nodeId];
    if (existing && state.views[existing]) {
      // If the user previously deleted the scope group, re-seed its layout entry.
      const existingView = state.views[existing];
      const scopeId = existingView.scopeNodeId;
      if (scopeId && !existingView.layout[scopeId]) {
        set((s) => {
          const v = s.views[existing];
          if (!v) return s;
          return {
            views: {
              ...s.views,
              [existing]: {
                ...v,
                layout: { ...v.layout, [scopeId]: { x: 50, y: 50, width: 700, height: 450 } },
              },
            },
          };
        });
      }
      set({ activeViewId: existing });
      return existing;
    }
    // Create and open
    const newViewId = get().createChildViewForNode(nodeId);
    if (newViewId) {
      set({ activeViewId: newViewId });
    }
    return newViewId;
  },

  setActiveView: (viewId) =>
    set((state) => {
      if (!state.views[viewId]) return state;
      return { activeViewId: viewId };
    }),

  renameView: (viewId, name) =>
    set((state) => {
      const view = state.views[viewId];
      if (!view) return state;

      let newSlugId = view.slugId;
      if (name !== view.name) {
        const existingViewSlugs = new Set(
          Object.values(state.views)
            .map((v) => v.slugId)
            .filter((s): s is string => !!s)
        );
        if (view.slugId) existingViewSlugs.delete(view.slugId);
        newSlugId = generateUniqueSlug(name, existingViewSlugs);
      }

      return {
        views: {
          ...state.views,
          [viewId]: { ...view, name, ...(newSlugId ? { slugId: newSlugId } : {}) },
        },
      };
    }),

  deleteView: (viewId) =>
    set((state) => {
      // Collect all descendant view IDs to cascade-delete
      const toDelete = new Set<string>();
      const queue = [viewId];
      while (queue.length > 0) {
        const id = queue.shift()!;
        toDelete.add(id);
        // Find child views of this view
        for (const [vId, view] of Object.entries(state.views)) {
          if (view.parentViewId === id) queue.push(vId);
        }
      }

      const remainingViews: Record<string, ViewDefinition> = {};
      for (const [vId, view] of Object.entries(state.views)) {
        if (!toDelete.has(vId)) remainingViews[vId] = view;
      }

      // Remove nodeToChildView entries pointing to deleted views
      const remainingNodeToChildView: Record<string, string> = {};
      for (const [nId, vId] of Object.entries(state.nodeToChildView)) {
        if (!toDelete.has(vId)) remainingNodeToChildView[nId] = vId;
      }

      // 1. Calculate nodes visible in the dying views
      const dyingViewNodes = new Set<string>();
      for (const vId of toDelete) {
        const view = state.views[vId];
        if (!view) continue;
        const { nodeIds } = resolveVisibleSets(state.nodes, state.edges, view, state.viewConfig);
        for (const id of nodeIds) {
          if (view.scopeNodeId !== id) {
            dyingViewNodes.add(id);
          }
        }
      }

      // 2. Calculate nodes visible in the surviving views or acting as parents of surviving child views
      const survivingNodes = new Set<string>();
      for (const view of Object.values(remainingViews)) {
        const { nodeIds } = resolveVisibleSets(state.nodes, state.edges, view, state.viewConfig);
        for (const id of nodeIds) {
          if (view.scopeNodeId !== id) {
            survivingNodes.add(id);
          }
        }
      }
      for (const nId of Object.keys(remainingNodeToChildView)) {
        survivingNodes.add(nId);
      }

      // 3. The exclusively owned nodes are those in dyingViewNodes but not reproducing in survivingNodes
      const exclusivelyOwnedNodes = new Set<string>();
      for (const id of dyingViewNodes) {
        if (!survivingNodes.has(id)) {
          exclusivelyOwnedNodes.add(id);
        }
      }

      // 4. Purge the exclusively owned nodes
      const remainingNodes: Record<string, ModelNode> = {};
      for (const [nId, node] of Object.entries(state.nodes)) {
        if (!exclusivelyOwnedNodes.has(nId)) {
          remainingNodes[nId] = node;
        }
      }

      // 5. Purge any edges connected to the fully deleted nodes
      const remainingEdges: Record<string, ModelEdge> = {};
      for (const [eId, edge] of Object.entries(state.edges)) {
        if (!exclusivelyOwnedNodes.has(edge.source.nodeId) && !exclusivelyOwnedNodes.has(edge.dest.nodeId)) {
          remainingEdges[eId] = edge;
        }
      }

      // Determine new activeViewId
      let newActiveViewId = state.activeViewId;
      if (toDelete.has(state.activeViewId)) {
        const remaining = Object.keys(remainingViews);
        newActiveViewId = remaining[0] ?? DEFAULT_VIEW_ID;
      }

      return {
        nodes: remainingNodes,
        edges: remainingEdges,
        views: remainingViews,
        nodeToChildView: remainingNodeToChildView,
        activeViewId: newActiveViewId,
      };
    }),

  setIncludeContextNeighbors: (enabled) =>
    set((state) => ({
      viewConfig: { ...state.viewConfig, includeContextNeighbors: enabled },
    })),

  setDerivedOverrides: (viewId, overrides) =>
    set((state) => {
      const view = state.views[viewId];
      if (!view) return state;
      const m = view.membership;

      const updatedMembership: ViewMembership = {
        ...m,
        overrides: { ...(m.overrides ?? {}), ...overrides },
      };

      return {
        views: {
          ...state.views,
          [viewId]: { ...view, membership: updatedMembership },
        },
      };
    }),

  hideNodesFromActiveView: (nodeIds) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view || nodeIds.length === 0) return state;

      const m = view.membership;
      const existingRemove = m.overrides?.removeNodeIds ?? [];
      const mergedRemove = Array.from(new Set([...existingRemove, ...nodeIds]));
      return {
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            membership: {
              ...m,
              overrides: { ...(m.overrides ?? {}), removeNodeIds: mergedRemove },
            },
          },
        },
      };
    }),

  removeNodeFromLayout: (nodeId) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      const updatedLayout = { ...view.layout };
      delete updatedLayout[nodeId];
      return {
        views: {
          ...state.views,
          [state.activeViewId]: { ...view, layout: updatedLayout },
        },
      };
    }),

  // ========================================================================
  // Helpers (read-only)
  // ========================================================================

  getActiveView: () => {
    const state = get();
    return state.views[state.activeViewId];
  },

  getNodePosition: (nodeId) => {
    const state = get();
    const view = state.views[state.activeViewId];
    return view?.layout[nodeId];
  },

  isGroupCollapsed: (groupId) => {
    const state = get();
    const view = state.views[state.activeViewId];
    return view?.groupState[groupId]?.collapsed ?? false;
  },

  /**
   * Get all descendant node IDs (children, grandchildren, etc.).
   * Includes cycle guard.
   */
  getDescendants: (nodeId) => {
    const state = get();
    const descendants: string[] = [];
    const visited = new Set<string>();

    const collect = (parentId: string) => {
      if (visited.has(parentId)) return;
      visited.add(parentId);
      for (const [id, node] of Object.entries(state.nodes)) {
        if (node.parentId === parentId && !visited.has(id)) {
          descendants.push(id);
          collect(id);
        }
      }
    };

    collect(nodeId);
    return descendants;
  },

  /**
   * Get all ancestor node IDs (parent, grandparent, etc.).
   * Includes cycle guard.
   */
  getAncestors: (nodeId) => {
    const state = get();
    const ancestors: string[] = [];
    const visited = new Set<string>();
    let currentId: string | undefined = state.nodes[nodeId]?.parentId;

    while (currentId) {
      if (visited.has(currentId)) break;
      visited.add(currentId);
      ancestors.push(currentId);
      currentId = state.nodes[currentId]?.parentId;
    }

    return ancestors;
  },
}));

// ============================================================================
// Standalone utilities (not part of the store)
// ============================================================================

/**
 * Returns true if `nodeId` exists in any view OTHER than `activeViewId`.
 *
 * A node is considered "in" a view when:
 *   - The view has a layout entry for that node (it was positioned there), OR
 *   - The view is a manual-membership view and the node is in `membership.nodeIds`.
 *
 * This is intentionally lightweight — it avoids re-running the derivation resolver.
 */
export function nodeExistsInOtherViews(
  nodeId: string,
  activeViewId: string,
  views: Record<string, ViewDefinition>,
): boolean {
  for (const [viewId, view] of Object.entries(views)) {
    if (viewId === activeViewId) continue;
    if (view.layout[nodeId]) return true;
    if (view.membership.overrides?.addNodeIds?.includes(nodeId)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the number of views (excluding `activeViewId`) that contain `nodeId`.
 */
export function otherViewCountForNode(
  nodeId: string,
  activeViewId: string,
  views: Record<string, ViewDefinition>,
): number {
  let count = 0;
  for (const [viewId, view] of Object.entries(views)) {
    if (viewId === activeViewId) continue;
    if (
      view.layout[nodeId] ||
      view.membership.overrides?.addNodeIds?.includes(nodeId)
    ) {
      count++;
    }
  }
  return count;
}
