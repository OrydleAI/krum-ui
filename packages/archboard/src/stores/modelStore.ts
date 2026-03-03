/**
 * Model Store — canonical data store.
 *
 * This is the SINGLE SOURCE OF TRUTH for all archboard data.
 * All nodes and edges always exist here, regardless of view state.
 * Collapse/expand is a view-only operation — model is never mutated.
 *
 * Position and dimensions live in the active view's layout, not in the model.
 */

import { create } from 'zustand';
import type {
  ModelNode,
  ModelEdge,
  ModelStickyNote,
  ViewDefinition,
  WorkflowJSON,
  WorkflowNodeType,
  WorkflowLayoutEntry,
  WorkflowPosition,
  WorkflowNodeData,
} from '../types/workflow';
import { createEmptyWorkflow } from '../utils/modelMigration';
import {
  expandGroupBoundaries,
  shrinkGroupBoundaries,
} from './viewDerived';

// ============================================================================
// Constants
// ============================================================================
const DEFAULT_VIEW_ID = 'view_default';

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
// State Interface
// ============================================================================

export interface ModelStoreState {
  // === Canonical model (never changes on view switch) ===
  nodes: Record<string, ModelNode>;
  edges: Record<string, ModelEdge>;

  // === Views ===
  views: Record<string, ViewDefinition>;
  activeViewId: string;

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

  // === Import/export ===
  importData: (data: WorkflowJSON) => void;
  exportData: () => WorkflowJSON;
  resetModel: () => void;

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

const emptyWorkflow = createEmptyWorkflow();

function ensureViewDefinition(
  view: Partial<ViewDefinition> | undefined,
  allNodeIds: string[],
  allEdgeIds: string[],
  legacyStickyNotes: Record<string, ModelStickyNote>
): ViewDefinition {
  const defaultView = emptyWorkflow.views[DEFAULT_VIEW_ID];
  const layout = view?.layout && typeof view.layout === 'object' ? view.layout : {};
  const groupState = view?.groupState && typeof view.groupState === 'object' ? view.groupState : {};
  const rawNodeIds = Array.isArray(view?.nodeIds)
    ? view!.nodeIds.filter((id): id is string => typeof id === 'string')
    : [];
  const rawEdgeIds = Array.isArray(view?.edgeIds)
    ? view!.edgeIds.filter((id): id is string => typeof id === 'string')
    : [];
  const nodeIdsFromLayout = Object.keys(layout).filter((id) => allNodeIds.includes(id));
  const rawStickyNotes =
    view?.stickyNotes && typeof view.stickyNotes === 'object' ? view.stickyNotes : {};
  const stickyNotes: Record<string, ModelStickyNote> = {};

  for (const [noteId, rawNote] of Object.entries(rawStickyNotes)) {
    if (
      !noteId ||
      typeof rawNote !== 'object' ||
      rawNote === null
    ) {
      continue;
    }
    const typedNote = rawNote as Partial<ModelStickyNote>;
    stickyNotes[noteId] = {
      id: typeof typedNote.id === 'string' ? typedNote.id : noteId,
      text: typeof typedNote.text === 'string' ? typedNote.text : '',
      ...(typeof typedNote.color === 'string' ? { color: typedNote.color } : {}),
    };
  }

  // Legacy fallback: hydrate view sticky notes from deprecated top-level stickyNotes.
  if (Object.keys(stickyNotes).length === 0) {
    for (const [noteId, note] of Object.entries(legacyStickyNotes)) {
      const hasLayoutEntry = !!layout[noteId];
      const legacyNodeMembership = rawNodeIds.includes(noteId);
      if (!hasLayoutEntry && !legacyNodeMembership) continue;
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
    nodeIds: rawNodeIds.length > 0 ? rawNodeIds.filter((id) => allNodeIds.includes(id)) : nodeIdsFromLayout,
    edgeIds: rawEdgeIds.length > 0 ? rawEdgeIds.filter((id) => allEdgeIds.includes(id)) : allEdgeIds,
    stickyNotes,
    layout,
    groupState,
    scopeNodeId: view?.scopeNodeId ?? null,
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

export const useModelStore = create<ModelStoreState>((set, get) => ({
  // --- Initial state ---
  nodes: { ...emptyWorkflow.nodes },
  edges: { ...emptyWorkflow.edges },
  views: { ...emptyWorkflow.views },
  activeViewId: emptyWorkflow.activeViewId,

  // ========================================================================
  // Model Node Mutations
  // ========================================================================

  addModelNode: (node, position) =>
    set((state) => {
      const view = state.views[state.activeViewId];
      if (!view) return state;
      const nodeIds = Array.isArray(view.nodeIds) ? view.nodeIds : [];

      return {
        nodes: { ...state.nodes, [node.id]: node },
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            nodeIds: nodeIds.includes(node.id) ? nodeIds : [...nodeIds, node.id],
            layout: { ...view.layout, [node.id]: position },
          },
        },
      };
    }),

  removeModelNode: (id) =>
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
      const nodeIds = Array.isArray(view.nodeIds) ? view.nodeIds : [];
      const edgeIds = Array.isArray(view.edgeIds) ? view.edgeIds : [];

      return {
        nodes: remainingNodes,
        edges: remainingEdges,
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            nodeIds: nodeIds.filter((nid) => nid !== id),
            edgeIds: edgeIds.filter((eid) => !removedEdgeIds.has(eid)),
            layout: remainingLayout,
            groupState: remainingGroupState,
          },
        },
      };
    }),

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
      return {
        nodes: {
          ...state.nodes,
          [id]: { ...existing, data: { ...existing.data, ...data } },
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
      const edgeIds = Array.isArray(view.edgeIds) ? view.edgeIds : [];

      return {
        edges: { ...state.edges, [edge.id]: edge },
        views: {
          ...state.views,
          [state.activeViewId]: {
            ...view,
            edgeIds: edgeIds.includes(edge.id) ? edgeIds : [...edgeIds, edge.id],
          },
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
          [state.activeViewId]: {
            ...view,
            edgeIds: (Array.isArray(view.edgeIds) ? view.edgeIds : []).filter((eid) => eid !== id),
          },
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
            nodeIds: (Array.isArray(view.nodeIds) ? view.nodeIds : []).filter((nid) => nid !== id),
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
      const legacyStickyNotes =
        data.stickyNotes && typeof data.stickyNotes === 'object'
          ? { ...data.stickyNotes, ...extractedStickyNotes }
          : { ...extractedStickyNotes };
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

      return {
        nodes,
        edges,
        views: normalizedViews,
        activeViewId,
      };
    }),

  exportData: (): WorkflowJSON => {
    const state = get();
    return {
      version: 2,
      nodes: { ...state.nodes },
      edges: { ...state.edges },
      // Keep legacy key empty for backward compatibility with older consumers.
      stickyNotes: {},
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
