/**
 * Model Migration Utilities
 *
 * Converts legacy WorkflowJSON ↔ current WorkflowJSON format.
 * Kept for backward-compat import of any older data during development.
 */

import type {
  ConnectionsMap,
  ModelEdge,
  ModelNode,
  ViewStickyNote,
  StickyNote,
  ViewDefinition,
  ViewMembership,
  WorkflowLayoutEntry,
  WorkflowJSON,
  WorkflowViewConfig,
  WorkflowNode,
  WorkflowNodeType,
  WorkflowPosition,
} from '../types/workflow';
import type { LegacyWorkflowJSON } from '../types/workflow';
import { inferEdgeTypeFromHandleIds } from './edgeHandles';

// ============================================================================
// Constants
// ============================================================================
const DEFAULT_VIEW_ID = 'view_default';
const DEFAULT_VIEW_NAME = 'Context View';
const DEFAULT_ZOOM = 1;
const DEFAULT_PAN: WorkflowPosition = { x: 0, y: 0 };

export const DEFAULT_VIEW_CONFIG: WorkflowViewConfig = {
  defaultMode: 'derived',
  includeContextNeighbors: false,
};

// ============================================================================
// Legacy → Current Migration
// ============================================================================

/**
 * Detects whether raw JSON is legacy (array-based nodes) or current (record-based nodes) format.
 */
export function detectVersion(data: unknown): 1 | 2 {
  if (
    typeof data === 'object' &&
    data !== null &&
    'nodes' in data &&
    typeof (data as Record<string, unknown>).nodes === 'object' &&
    !Array.isArray((data as Record<string, unknown>).nodes)
  ) {
    return 2;
  }

  if (
    typeof data === 'object' &&
    data !== null &&
    'version' in data &&
    (data as Record<string, unknown>).version === 2
  ) {
    return 2;
  }
  return 1;
}

/**
 * Convert a legacy WorkflowNode into a ModelNode (strips position — that goes to view).
 */
function workflowNodeToModelNode(node: WorkflowNode): ModelNode {
  const modelNode: ModelNode = {
    id: node.id,
    type: (node.type || 'default') as WorkflowNodeType,
    data: { ...node.data },
  };

  if (node.parentId) {
    modelNode.parentId = node.parentId;
  }

  // For collapsed groups in legacy format, restore the original type in the model.
  // Legacy swaps group→custom on collapse; current format keeps type as 'group' always.
  if (
    node.type === 'custom' &&
    node.data?.originalType === 'group'
  ) {
    modelNode.type = 'group';
  }

  return modelNode;
}

/**
 * Convert a legacy StickyNote (with position) into a view-scoped sticky note.
 * Returns [sticky, layoutEntry] so the caller can place size/position into view layout.
 */
function stickyNoteToViewSticky(note: StickyNote): [ViewStickyNote, WorkflowLayoutEntry] {
  const sticky: ViewStickyNote = {
    id: note.id,
    text: note.text,
    color: note.color,
  };
  return [
    sticky,
    {
      x: note.position.x,
      y: note.position.y,
      ...(typeof note.width === 'number' ? { width: note.width } : {}),
      ...(typeof note.height === 'number' ? { height: note.height } : {}),
    },
  ];
}

/**
 * Convert legacy ConnectionsMap + hidden edges into ModelEdge records.
 */
function connectionsToModelEdges(
  connections: ConnectionsMap,
  hiddenEdges?: Record<string, import('../types/workflow').WorkflowConnection[]>
): Record<string, ModelEdge> {
  const edges: Record<string, ModelEdge> = {};
  let counter = 0;

  // Process visible connections
  for (const [sourceId, entries] of Object.entries(connections)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      const destId = entry['dest-node'];
      if (!destId) continue;

      const edgeType = entry.type || inferEdgeTypeFromHandleIds(entry.sourceHandle, entry.targetHandle);
      const sourceHandle = entry.sourceHandle || (edgeType === 'LR' ? 'right' : 'bottom');
      const targetHandle = entry.targetHandle || (edgeType === 'LR' ? 'left' : 'top');

      const id = `edge_${counter++}`;
      edges[id] = {
        id,
        source: { nodeId: sourceId, handle: sourceHandle },
        dest: { nodeId: destId, handle: targetHandle },
        ...(entry.label ? { name: entry.label } : {}),
        direction: 'outgoing',
      };
    }
  }

  // Process hidden edges (from collapsed groups)
  if (hiddenEdges) {
    for (const [, groupEdges] of Object.entries(hiddenEdges)) {
      if (!Array.isArray(groupEdges)) continue;
      for (const conn of groupEdges) {
        const sourceHandle = conn.sourceHandle || (conn.type === 'TB' ? 'bottom' : 'right');
        const targetHandle = conn.targetHandle || (conn.type === 'TB' ? 'top' : 'left');

        // Use existing id if present, otherwise generate
        const id = conn.id || `edge_${counter++}`;
        if (edges[id]) continue; // skip duplicates

        edges[id] = {
          id,
          source: { nodeId: conn.source, handle: sourceHandle },
          dest: { nodeId: conn.target, handle: targetHandle },
          ...(conn.label ? { name: conn.label } : {}),
          direction: 'outgoing',
        };
      }
    }
  }

  return edges;
}

/**
 * Migrate a legacy WorkflowJSON to the current format.
 *
 * - All nodes (visible + hidden) go into the global model
 * - All edges (visible + hidden) go into the global model
 * - A single default view is created with layout, groupState, and meta
 * - Collapsed groups are marked in view.groupState
 */
export function migrateV1ToV2(v1: LegacyWorkflowJSON): WorkflowJSON {
  // --- Nodes ---
  const modelNodes: Record<string, ModelNode> = {};
  const layout: Record<string, WorkflowLayoutEntry> = {};
  const groupState: Record<string, { collapsed: boolean }> = {};
  const allNodeIds: string[] = [];

  // Process visible nodes
  for (const node of v1.nodes) {
    const modelNode = workflowNodeToModelNode(node);
    const rawStyle = (node as unknown as Record<string, unknown>).style as
      | Record<string, unknown>
      | undefined;
    const styleWidth = typeof rawStyle?.width === 'number' ? rawStyle.width : undefined;
    const styleHeight = typeof rawStyle?.height === 'number' ? rawStyle.height : undefined;
    modelNodes[modelNode.id] = modelNode;
    allNodeIds.push(modelNode.id);

    // Position goes to view layout
    // For collapsed groups, use originalPosition if available (the expanded position)
    if (
      node.type === 'custom' &&
      node.data?.originalType === 'group' &&
      (node.data?.originalPosition || node.data?.collapsedPosition)
    ) {
      const expandedPosition =
        (node.data?.originalPosition as WorkflowPosition | undefined) ||
        (node.data?.collapsedPosition as WorkflowPosition);

      // Store the expanded position (before collapse centering)
      const entry: WorkflowLayoutEntry = {
        x: expandedPosition.x,
        y: expandedPosition.y,
      };
      if (typeof styleWidth === 'number') {
        entry.width = styleWidth;
      }
      if (typeof styleHeight === 'number') {
        entry.height = styleHeight;
      }
      layout[modelNode.id] = entry;
      groupState[modelNode.id] = { collapsed: true };
    } else {
      const entry: WorkflowLayoutEntry = { x: node.position.x, y: node.position.y };
      if (typeof styleWidth === 'number') {
        entry.width = styleWidth;
      }
      if (typeof styleHeight === 'number') {
        entry.height = styleHeight;
      }
      layout[modelNode.id] = entry;
      if (node.data?.isCollapsed) {
        groupState[modelNode.id] = { collapsed: true };
      }
    }
  }

  // Process hidden nodes (from collapsed groups)
  if (v1.hiddenNodes) {
    for (const [, hiddenNodeList] of Object.entries(v1.hiddenNodes)) {
      for (const node of hiddenNodeList) {
        if (modelNodes[node.id]) continue; // skip duplicates
        const modelNode = workflowNodeToModelNode(node);
        const rawStyle = (node as unknown as Record<string, unknown>).style as
          | Record<string, unknown>
          | undefined;
        const styleWidth = typeof rawStyle?.width === 'number' ? rawStyle.width : undefined;
        const styleHeight = typeof rawStyle?.height === 'number' ? rawStyle.height : undefined;
        modelNodes[modelNode.id] = modelNode;
        allNodeIds.push(modelNode.id);
        const entry: WorkflowLayoutEntry = { x: node.position.x, y: node.position.y };
        if (typeof styleWidth === 'number') {
          entry.width = styleWidth;
        }
        if (typeof styleHeight === 'number') {
          entry.height = styleHeight;
        }
        layout[modelNode.id] = entry;
      }
    }
  }

  // --- Sticky Notes (view-scoped) ---
  const viewStickyNotes: Record<string, ViewStickyNote> = {};
  if (v1.stickyNotes) {
    for (const note of v1.stickyNotes) {
      const [sticky, pos] = stickyNoteToViewSticky(note);
      viewStickyNotes[sticky.id] = sticky;
      layout[sticky.id] = pos;
    }
  }

  // --- Edges ---
  const modelEdges = connectionsToModelEdges(v1.connections, v1.hiddenEdges);
  const allEdgeIds = Object.keys(modelEdges);

  // --- View ---
  const membership: ViewMembership = {
    mode: 'manual',
    nodeIds: allNodeIds,
    edgeIds: allEdgeIds,
  };

  const view: ViewDefinition = {
    id: DEFAULT_VIEW_ID,
    name: DEFAULT_VIEW_NAME,
    kind: 'context',
    parentViewId: null,
    scopeNodeId: null,
    membership,
    stickyNotes: viewStickyNotes,
    layout,
    groupState,
    meta: {
      canvas: {
        zoom: v1.meta?.canvas?.zoom ?? DEFAULT_ZOOM,
        pan: {
          x: v1.meta?.canvas?.pan?.x ?? DEFAULT_PAN.x,
          y: v1.meta?.canvas?.pan?.y ?? DEFAULT_PAN.y,
        },
      },
      ...(v1.meta?.lastPrompt ? { lastPrompt: v1.meta.lastPrompt } : {}),
      ...(v1.meta?.lastPromptAt ? { lastPromptAt: v1.meta.lastPromptAt } : {}),
    },
  };

  return {
    version: 2,
    config: { ...DEFAULT_VIEW_CONFIG },
    nodeToChildView: {},
    nodes: modelNodes,
    edges: modelEdges,
    // Legacy compatibility key; sticky notes now live under views[*].stickyNotes.
    stickyNotes: {},
    views: { [DEFAULT_VIEW_ID]: view },
    activeViewId: DEFAULT_VIEW_ID,
  };
}

// ============================================================================
// Current → Legacy Migration (test fixtures)
// ============================================================================

/**
 * Convert a ModelNode + position back to a legacy WorkflowNode.
 */
function modelNodeToWorkflowNode(
  node: ModelNode,
  layoutEntry: WorkflowLayoutEntry,
  collapsed: boolean
): WorkflowNode {
  const workflowNode: WorkflowNode = {
    id: node.id,
    type: collapsed && node.type === 'group' ? 'custom' : node.type,
    position: { x: layoutEntry.x, y: layoutEntry.y },
    data: {
      ...node.data,
      ...(collapsed && node.type === 'group' ? { originalType: 'group', isCollapsed: true } : {}),
    },
  };

  if (node.parentId) {
    workflowNode.parentId = node.parentId;
  }

  if (typeof layoutEntry.width === 'number' || typeof layoutEntry.height === 'number') {
    (workflowNode as unknown as Record<string, unknown>).style = {
      ...(typeof layoutEntry.width === 'number' ? { width: layoutEntry.width } : {}),
      ...(typeof layoutEntry.height === 'number' ? { height: layoutEntry.height } : {}),
    };
  }

  return workflowNode;
}

/**
 * Migrate current WorkflowJSON to LegacyWorkflowJSON.
 * Uses the active view to determine visibility and positions.
 */
export function migrateV2ToV1(v2: WorkflowJSON): LegacyWorkflowJSON {
  const activeView = v2.views[v2.activeViewId];
  if (!activeView) {
    throw new Error(`Active view "${v2.activeViewId}" not found in v2 data`);
  }

  // Determine which nodes are inside collapsed groups
  const collapsedGroupIds = new Set<string>();
  for (const [groupId, state] of Object.entries(activeView.groupState)) {
    if (state.collapsed) {
      collapsedGroupIds.add(groupId);
    }
  }

  // Derive node/edge ID sets from membership (backward compat: manual.nodeIds or derived all)
  const membershipNodeIds: Set<string> = new Set(
    activeView.membership.mode === 'manual'
      ? activeView.membership.nodeIds
      : activeView.membership.mode === 'mixed'
        ? (activeView.membership.manual?.nodeIds ?? [])
        : Object.keys(v2.nodes)
  );
  const membershipEdgeIds: Set<string> = new Set(
    activeView.membership.mode === 'manual'
      ? (activeView.membership.edgeIds ?? Object.keys(v2.edges))
      : activeView.membership.mode === 'mixed'
        ? (activeView.membership.manual?.edgeIds ?? Object.keys(v2.edges))
        : Object.keys(v2.edges)
  );

  // Find all nodes that are descendants of collapsed groups
  const hiddenNodeIds = new Set<string>();
  const isInsideCollapsedGroup = (nodeId: string): boolean => {
    const visited = new Set<string>();
    let currentId: string | undefined = v2.nodes[nodeId]?.parentId;
    while (currentId) {
      if (visited.has(currentId)) break; // cycle guard
      visited.add(currentId);
      if (collapsedGroupIds.has(currentId)) return true;
      currentId = v2.nodes[currentId]?.parentId;
    }
    return false;
  };

  for (const nodeId of Object.keys(v2.nodes)) {
    if (!membershipNodeIds.has(nodeId)) continue;
    if (isInsideCollapsedGroup(nodeId)) {
      hiddenNodeIds.add(nodeId);
    }
  }

  // Build visible and hidden node lists
  const visibleNodes: WorkflowNode[] = [];
  const hiddenNodes: Record<string, WorkflowNode[]> = {};

  for (const [nodeId, modelNode] of Object.entries(v2.nodes)) {
    if (!membershipNodeIds.has(nodeId)) continue;
    const layoutEntry = activeView.layout[nodeId] ?? { x: 0, y: 0 };
    const isCollapsed = collapsedGroupIds.has(nodeId);

    if (hiddenNodeIds.has(nodeId)) {
      // Find the closest collapsed ancestor
      let parentId: string | undefined = modelNode.parentId;
      const visited = new Set<string>();
      while (parentId) {
        if (visited.has(parentId)) break;
        visited.add(parentId);
        if (collapsedGroupIds.has(parentId)) break;
        parentId = v2.nodes[parentId]?.parentId;
      }
      if (parentId) {
        if (!hiddenNodes[parentId]) hiddenNodes[parentId] = [];
        hiddenNodes[parentId].push(modelNodeToWorkflowNode(modelNode, layoutEntry, false));
      }
    } else {
      visibleNodes.push(modelNodeToWorkflowNode(modelNode, layoutEntry, isCollapsed));
    }
  }

  // Convert edges
  const connections: ConnectionsMap = {};
  const hiddenEdges: Record<string, import('../types/workflow').WorkflowConnection[]> = {};

  for (const [edgeId, modelEdge] of Object.entries(v2.edges)) {
    // Skip edges not in the active view's membership
    if (!membershipEdgeIds.has(edgeId)) continue;

    const sourceId = modelEdge.source.nodeId;
    const destId = modelEdge.dest.nodeId;
    const sourceHidden = hiddenNodeIds.has(sourceId);
    const destHidden = hiddenNodeIds.has(destId);

    if (sourceHidden && destHidden) {
      // Both hidden — store as hidden edge under the common collapsed ancestor
      let parentId: string | undefined = v2.nodes[sourceId]?.parentId;
      const visited = new Set<string>();
      while (parentId) {
        if (visited.has(parentId)) break;
        visited.add(parentId);
        if (collapsedGroupIds.has(parentId)) break;
        parentId = v2.nodes[parentId]?.parentId;
      }
      const groupId = parentId || 'unknown';
      if (!hiddenEdges[groupId]) hiddenEdges[groupId] = [];
      hiddenEdges[groupId].push({
        id: modelEdge.id,
        source: sourceId,
        target: destId,
        sourceHandle: modelEdge.source.handle,
        targetHandle: modelEdge.dest.handle,
        label: modelEdge.name,
      });
    } else {
      // Visible edge — add to connections map
      if (!connections[sourceId]) connections[sourceId] = [];
      connections[sourceId].push({
        'dest-node': destId,
        index: connections[sourceId].length,
        sourceHandle: modelEdge.source.handle,
        targetHandle: modelEdge.dest.handle,
        label: modelEdge.name,
      });
    }
  }

  // Convert sticky notes (view-scoped primary, legacy top-level fallback).
  const stickyNotes: StickyNote[] = [];
  const sourceStickyNotes =
    Object.keys(activeView.stickyNotes || {}).length > 0
      ? activeView.stickyNotes
      : (v2.stickyNotes ?? {});
  for (const [noteId, modelNote] of Object.entries(sourceStickyNotes)) {
    const layoutEntry = activeView.layout[noteId] ?? { x: 0, y: 0 };
    const stickyNote: StickyNote = {
      id: modelNote.id,
      position: { x: layoutEntry.x, y: layoutEntry.y },
      text: modelNote.text,
      color: modelNote.color,
      ...(typeof layoutEntry.width === 'number' ? { width: layoutEntry.width } : {}),
      ...(typeof layoutEntry.height === 'number' ? { height: layoutEntry.height } : {}),
    };
    stickyNotes.push(stickyNote);
  }

  const result: LegacyWorkflowJSON = {
    nodes: visibleNodes,
    connections,
    stickyNotes,
    meta: {
      canvas: {
        zoom: activeView.meta.canvas.zoom,
        pan: activeView.meta.canvas.pan,
      },
      ...(activeView.meta.lastPrompt ? { lastPrompt: activeView.meta.lastPrompt } : {}),
      ...(activeView.meta.lastPromptAt ? { lastPromptAt: activeView.meta.lastPromptAt } : {}),
    },
  };

  if (Object.keys(hiddenNodes).length > 0) {
    result.hiddenNodes = hiddenNodes;
  }
  if (Object.keys(hiddenEdges).length > 0) {
    result.hiddenEdges = hiddenEdges;
  }

  return result;
}

// ============================================================================
// Empty Workflow
// ============================================================================

/**
 * Creates an empty workflow with a single default context view.
 */
export function createEmptyWorkflow(): WorkflowJSON {
  return {
    version: 2,
    config: { ...DEFAULT_VIEW_CONFIG },
    nodeToChildView: {},
    nodes: {},
    edges: {},
    stickyNotes: {},
    views: {
      [DEFAULT_VIEW_ID]: {
        id: DEFAULT_VIEW_ID,
        name: DEFAULT_VIEW_NAME,
        kind: 'context',
        parentViewId: null,
        scopeNodeId: null,
        membership: { mode: 'derived' },
        stickyNotes: {},
        layout: {},
        groupState: {},
        meta: {
          canvas: { zoom: DEFAULT_ZOOM, pan: { ...DEFAULT_PAN } },
        },
      },
    },
    activeViewId: DEFAULT_VIEW_ID,
  };
}
