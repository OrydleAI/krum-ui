/**
 * View Derived — Pure functions that derive ReactFlow nodes/edges from model + view.
 *
 * These functions are the bridge between the model store and ReactFlow rendering.
 * They are pure (no store access) — receive model + view as args, return ReactFlow data.
 *
 * Key behaviors:
 * - Nodes inside collapsed groups are excluded from rendered output
 * - Collapsed groups render as 'custom' type with collapsed dimensions
 * - Edges between visible nodes render normally
 * - Edges where one endpoint is inside a collapsed group become "proxy edges" to the group
 * - Edges where both endpoints are inside the same collapsed group are excluded
 * - No mutation of model data ever happens here
 */

import type { Edge, Node } from '@xyflow/react';
import { MarkerType } from '@xyflow/react';
import type {
  AppNode,
  AppEdge,
  ModelNode,
  ModelEdge,
  ModelStickyNote,
  ViewDefinition,
  ViewKind,
  ViewMembership,
  WorkflowNodeData,
  WorkflowNodeType,
  WorkflowLayoutEntry,
  WorkflowPosition,
  WorkflowViewConfig,
} from '../types/workflow';
import {
  COLLAPSED_NODE_WIDTH,
  COLLAPSED_NODE_HEIGHT,
} from '../constants/nodeTheme';
import {
  DEFAULT_NODE_WIDTH,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_GROUP_WIDTH,
  DEFAULT_GROUP_HEIGHT,
  DEFAULT_STICKY_NOTE_WIDTH,
  DEFAULT_STICKY_NOTE_HEIGHT,
  GROUP_PADDING,
} from '../constants/canvas';
import { GRID_SIZE } from '../utils/grid';
import { getNodeType, mapLegacyTypeToCanonicalType } from '../utils/nodeRegistry';

// ============================================================================
// Constants
// ============================================================================
const EDGE_STROKE_COLOR = '#b1b1b7';
const EDGE_STROKE_WIDTH = 2;
const PROXY_EDGE_STROKE_COLOR = '#94a3b8'; // slightly lighter for proxy edges
const PROXY_EDGE_DASH_ARRAY = '6 3';
const MIN_PADDING = GROUP_PADDING;
const SHRINK_THRESHOLD_MULTIPLIER = 1;

// ============================================================================
// Visibility Helpers
// ============================================================================

/**
 * Check if a node is visible in the given view.
 * A node is hidden if ANY of its ancestors is collapsed.
 * Includes cycle guard for corrupt parentId chains.
 */
export function isNodeVisible(
  nodeId: string,
  modelNodes: Record<string, ModelNode>,
  view: ViewDefinition
): boolean {
  const node = modelNodes[nodeId];
  if (!node) return false;
  if (!node.parentId) return true;

  const visited = new Set<string>();
  let currentParentId: string | undefined = node.parentId;

  while (currentParentId) {
    if (visited.has(currentParentId)) break; // cycle guard
    visited.add(currentParentId);

    if (view.groupState[currentParentId]?.collapsed) {
      return false;
    }
    currentParentId = modelNodes[currentParentId]?.parentId;
  }

  return true;
}

/**
 * Find the outermost collapsed ancestor for a node.
 * Used to route proxy edges to the correct group node.
 * Returns undefined if the node has no collapsed ancestor.
 */
export function findCollapsedAncestor(
  nodeId: string,
  modelNodes: Record<string, ModelNode>,
  view: ViewDefinition
): string | undefined {
  const node = modelNodes[nodeId];
  if (!node) return undefined;

  let collapsedAncestor: string | undefined = undefined;
  const visited = new Set<string>();
  let currentParentId: string | undefined = node.parentId;

  while (currentParentId) {
    if (visited.has(currentParentId)) break; // cycle guard
    visited.add(currentParentId);

    if (view.groupState[currentParentId]?.collapsed) {
      collapsedAncestor = currentParentId;
      // Don't break — keep walking up to find the OUTERMOST collapsed ancestor
    }
    currentParentId = modelNodes[currentParentId]?.parentId;
  }

  return collapsedAncestor;
}

// ============================================================================
// Node Derivation
// ============================================================================

/**
 * Derive ReactFlow nodes from model + view.
 *
 * Returns AppNode[] suitable for passing to <ReactFlow nodes={...} />.
 * - Nodes filtered by resolveVisibleSets (view kind + membership resolver)
 * - Nodes inside collapsed groups are excluded
 * - Collapsed groups render as 'custom' type with collapsed dimensions
 * - All positions come from view.layout
 * - parentId from model for non-collapsed hierarchy
 */
export function deriveReactFlowNodes(
  modelNodes: Record<string, ModelNode>,
  modelStickyNotes: Record<string, ModelStickyNote>,
  view: ViewDefinition,
  viewConfig?: WorkflowViewConfig
): AppNode[] {
  const nodes: AppNode[] = [];

  // Resolve which nodes should be visible based on view kind + membership
  const visibleNodeIds =
    viewConfig != null
      ? resolveVisibleSets(modelNodes, {}, view, viewConfig).nodeIds
      : null; // null = no resolver filtering (backward compat / context with no config)

  for (const [nodeId, modelNode] of Object.entries(modelNodes)) {
    // Filter by resolver output when viewConfig is provided
    if (visibleNodeIds !== null && !visibleNodeIds.has(nodeId)) {
      continue;
    }

    // Skip nodes inside collapsed groups
    if (!isNodeVisible(nodeId, modelNodes, view)) {
      continue;
    }

    const layoutEntry = view.layout[nodeId] ?? { x: 0, y: 0 };
    const position = { x: layoutEntry.x, y: layoutEntry.y };
    const isCollapsed = view.groupState[nodeId]?.collapsed ?? false;

    if (isCollapsed && modelNode.type === 'group') {
      // Render collapsed group as 'collapsed-group' type with centered position
      const expandedWidth =
        (typeof layoutEntry.width === 'number' ? layoutEntry.width : undefined) ??
        DEFAULT_GROUP_WIDTH;
      const expandedHeight =
        (typeof layoutEntry.height === 'number' ? layoutEntry.height : undefined) ??
        DEFAULT_GROUP_HEIGHT;
      const collapsedX = position.x + (expandedWidth - COLLAPSED_NODE_WIDTH) / 2;
      const collapsedY = position.y + (expandedHeight - COLLAPSED_NODE_HEIGHT) / 2;

      // Count direct children for the badge
      const childCount = Object.values(modelNodes).filter(
        (n) => n.parentId === nodeId
      ).length;

      nodes.push({
        id: nodeId,
        type: 'collapsed-group' as WorkflowNodeType,
        position: { x: collapsedX, y: collapsedY },
        data: {
          ...modelNode.data,
          isCollapsed: true,
          originalType: 'group',
          originalPosition: { x: position.x, y: position.y },
          childCount,
          collapsedSize: {
            width: COLLAPSED_NODE_WIDTH,
            height: COLLAPSED_NODE_HEIGHT,
          },
        },
        parentId: modelNode.parentId,
        style: {
          width: COLLAPSED_NODE_WIDTH,
          height: COLLAPSED_NODE_HEIGHT,
        },
      });
    } else {
      const nodeStyle: Record<string, unknown> = {};
      if (modelNode.type === 'group') {
        nodeStyle.width =
          typeof layoutEntry.width === 'number' ? layoutEntry.width : DEFAULT_GROUP_WIDTH;
        nodeStyle.height =
          typeof layoutEntry.height === 'number' ? layoutEntry.height : DEFAULT_GROUP_HEIGHT;
      }
      if (typeof layoutEntry.width === 'number') {
        nodeStyle.width = layoutEntry.width;
      }
      if (typeof layoutEntry.height === 'number') {
        nodeStyle.height = layoutEntry.height;
      }

      const nodeData = { ...modelNode.data };
      if (typeof layoutEntry.width === 'number') {
        nodeData.width = layoutEntry.width;
      }
      if (typeof layoutEntry.height === 'number') {
        nodeData.height = layoutEntry.height;
      }

      // Scope group: render the parent (scope) node as a ReactFlow group inside its
      // own child view. Same model data — just a different visual representation.
      // No parentId: the scope group is always top-level in the child view.
      if (view.scopeNodeId === nodeId) {
        nodes.push({
          id: nodeId,
          type: 'group',
          position,
          data: { ...nodeData, isScopeGroup: true },
          style: {
            width: typeof layoutEntry.width === 'number' ? layoutEntry.width : 700,
            height: typeof layoutEntry.height === 'number' ? layoutEntry.height : 450,
          },
        });
      } else {
        // Render normal node
        nodes.push({
          id: nodeId,
          type: modelNode.type,
          position,
          data: nodeData,
          parentId: modelNode.parentId,
          ...(Object.keys(nodeStyle).length > 0 ? { style: nodeStyle } : {}),
        });
      }
    }
  }

  // Add sticky notes as non-connectable annotation nodes
  for (const [noteId, note] of Object.entries(view.stickyNotes ?? {})) {
    const layoutEntry = view.layout[noteId] ?? { x: 0, y: 0 };
    const position = { x: layoutEntry.x, y: layoutEntry.y };
    nodes.push({
      id: noteId,
      type: 'sticky-note' as WorkflowNodeType,
      position,
      connectable: false,   // sticky notes are annotations — no edges allowed
      data: {
        label: '',
        text: note.text,
        color: note.color,
        width:
          typeof layoutEntry.width === 'number' ? layoutEntry.width : DEFAULT_STICKY_NOTE_WIDTH,
        height:
          typeof layoutEntry.height === 'number' ? layoutEntry.height : DEFAULT_STICKY_NOTE_HEIGHT,
      },
    });
  }

  // Sort: parents before children (ReactFlow requirement)
  return sortNodesByHierarchy(nodes);
}

/**
 * Sort nodes so parents appear before children.
 * ReactFlow requires parent nodes to be rendered first.
 */
function sortNodesByHierarchy(nodes: AppNode[]): AppNode[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const getDepth = (nodeId: string, visited = new Set<string>()): number => {
    if (visited.has(nodeId)) return 0; // cycle guard
    visited.add(nodeId);
    const node = nodeMap.get(nodeId);
    if (!node?.parentId) return 0;
    return getDepth(node.parentId, visited) + 1;
  };

  return [...nodes].sort((a, b) => getDepth(a.id) - getDepth(b.id));
}

// ============================================================================
// Edge Derivation
// ============================================================================

/**
 * Derive ReactFlow edges from model + view.
 *
 * Returns AppEdge[] suitable for passing to <ReactFlow edges={...} />.
 * - Edges filtered to only those between resolver-visible nodes
 * - Edges between visible nodes: rendered normally
 * - Edges where one endpoint is inside a collapsed group: "proxy" to group node
 * - Edges where both endpoints are inside the same collapsed group: excluded
 * - No model edges are ever mutated — proxy edges are synthetic with derived IDs
 */
export function deriveReactFlowEdges(
  modelNodes: Record<string, ModelNode>,
  modelEdges: Record<string, ModelEdge>,
  view: ViewDefinition,
  viewConfig?: WorkflowViewConfig
): AppEdge[] {
  const edges: AppEdge[] = [];
  const seenProxyKeys = new Set<string>(); // prevent duplicate proxy edges

  // Resolve which nodes/edges are visible via resolver
  const resolvedNodeIds =
    viewConfig != null
      ? resolveVisibleSets(modelNodes, modelEdges, view, viewConfig).nodeIds
      : null; // null = no resolver filtering

  for (const [, modelEdge] of Object.entries(modelEdges)) {
    const sourceId = modelEdge.source.nodeId;
    const destId = modelEdge.dest.nodeId;

    // If resolver is active, skip edges where either endpoint is not in resolved set
    // (excluding proxy check — collapse proxy logic runs after resolver gating)
    if (resolvedNodeIds !== null) {
      if (!resolvedNodeIds.has(sourceId) && !resolvedNodeIds.has(destId)) continue;
    }

    const sourceVisible = isNodeVisible(sourceId, modelNodes, view);
    const destVisible = isNodeVisible(destId, modelNodes, view);

    if (sourceVisible && destVisible) {
      // Both visible — render normal edge
      edges.push(createReactFlowEdge(modelEdge, sourceId, destId, false, undefined, view.layout, modelNodes));
    } else if (sourceVisible && !destVisible) {
      // Dest inside collapsed group — proxy to group
      const collapsedAncestor = findCollapsedAncestor(destId, modelNodes, view);
      if (collapsedAncestor && collapsedAncestor !== sourceId) {
        const proxyKey = `proxy_${sourceId}_${collapsedAncestor}`;
        if (!seenProxyKeys.has(proxyKey)) {
          seenProxyKeys.add(proxyKey);
          edges.push(
            createReactFlowEdge(
              modelEdge,
              sourceId,
              collapsedAncestor,
              true,
              `proxy_${modelEdge.id}`,
              view.layout,
              modelNodes,
            )
          );
        }
      }
    } else if (!sourceVisible && destVisible) {
      // Source inside collapsed group — proxy from group
      const collapsedAncestor = findCollapsedAncestor(sourceId, modelNodes, view);
      if (collapsedAncestor && collapsedAncestor !== destId) {
        const proxyKey = `proxy_${collapsedAncestor}_${destId}`;
        if (!seenProxyKeys.has(proxyKey)) {
          seenProxyKeys.add(proxyKey);
          edges.push(
            createReactFlowEdge(
              modelEdge,
              collapsedAncestor,
              destId,
              true,
              `proxy_${modelEdge.id}`,
              view.layout,
              modelNodes,
            )
          );
        }
      }
    }
    // Both hidden — edge is completely excluded (both inside collapsed groups)
  }

  return edges;
}

/**
 * Compute default edge handles from layout positions when model handles
 * are unset (e.g. agent-generated edges). Uses the same angle-based logic
 * as assignSmartHandles in layout.ts.
 */
function computeHandlesFromLayout(
  sourceId: string,
  targetId: string,
  layout: Record<string, WorkflowLayoutEntry>,
  modelNodes: Record<string, ModelNode>,
): { sourceHandle: string; targetHandle: string; edgeType: 'TB' | 'LR' } | null {
  const srcLayout = layout[sourceId];
  const dstLayout = layout[targetId];
  if (!srcLayout || !dstLayout) return null;

  const resolveWidth = (nodeId: string, entry: WorkflowLayoutEntry): number => {
    if (typeof entry.width === 'number') return entry.width;
    const node = modelNodes[nodeId];
    const c4Type = (node?.data?.c4Type as string) || node?.type;
    const canonical = mapLegacyTypeToCanonicalType(typeof c4Type === 'string' ? c4Type : undefined);
    return getNodeType(canonical)?.preferredWidth || DEFAULT_NODE_WIDTH;
  };

  const resolveHeight = (nodeId: string, entry: WorkflowLayoutEntry): number => {
    if (typeof entry.height === 'number') return entry.height;
    const node = modelNodes[nodeId];
    const c4Type = (node?.data?.c4Type as string) || node?.type;
    const canonical = mapLegacyTypeToCanonicalType(typeof c4Type === 'string' ? c4Type : undefined);
    return getNodeType(canonical)?.preferredHeight || DEFAULT_NODE_HEIGHT;
  };

  const srcW = resolveWidth(sourceId, srcLayout);
  const srcH = resolveHeight(sourceId, srcLayout);
  const dstW = resolveWidth(targetId, dstLayout);
  const dstH = resolveHeight(targetId, dstLayout);

  const dx = (dstLayout.x + dstW / 2) - (srcLayout.x + srcW / 2);
  const dy = (dstLayout.y + dstH / 2) - (srcLayout.y + srcH / 2);

  if (Math.abs(dy) >= Math.abs(dx)) {
    return dy >= 0
      ? { sourceHandle: 'bottom', targetHandle: 'top', edgeType: 'TB' }
      : { sourceHandle: 'top-source', targetHandle: 'bottom-target', edgeType: 'TB' };
  }
  return dx >= 0
    ? { sourceHandle: 'right', targetHandle: 'left', edgeType: 'LR' }
    : { sourceHandle: 'left-source', targetHandle: 'right-target', edgeType: 'LR' };
}

/**
 * Create a ReactFlow edge from a model edge.
 */
function createReactFlowEdge(
  modelEdge: ModelEdge,
  source: string,
  target: string,
  isProxy: boolean,
  overrideId?: string,
  layout?: Record<string, WorkflowLayoutEntry>,
  modelNodes?: Record<string, ModelNode>,
): AppEdge {
  let sourceHandle = modelEdge.source.handle;
  let targetHandle = modelEdge.dest.handle;
  let edgeType: 'TB' | 'LR' | undefined;

  // Geometric fallback for edges with no explicit handles (e.g. agent-generated)
  if (!sourceHandle && !targetHandle && layout && modelNodes) {
    const computed = computeHandlesFromLayout(source, target, layout, modelNodes);
    if (computed) {
      sourceHandle = computed.sourceHandle;
      targetHandle = computed.targetHandle;
      edgeType = computed.edgeType;
    }
  }

  return {
    id: overrideId || modelEdge.id,
    source,
    target,
    sourceHandle,
    targetHandle,
    type: 'default',
    animated: false,
    style: {
      stroke: isProxy ? PROXY_EDGE_STROKE_COLOR : EDGE_STROKE_COLOR,
      strokeWidth: EDGE_STROKE_WIDTH,
      ...(isProxy ? { strokeDasharray: PROXY_EDGE_DASH_ARRAY } : {}),
    },
    markerEnd: {
      type: MarkerType.Arrow,
      color: isProxy ? PROXY_EDGE_STROKE_COLOR : EDGE_STROKE_COLOR,
    },
    data: {
      label: modelEdge.name,
      isProxy,
      ...(isProxy ? { originalEdgeId: modelEdge.id } : {}),
      ...(edgeType ? { edgeType } : {}),
    },
  };
}

// ============================================================================
// Convenience: Derive both nodes and edges together
// ============================================================================

export interface DerivedReactFlowData {
  nodes: AppNode[];
  edges: AppEdge[];
}

/**
 * Derive complete ReactFlow data from model + view in a single call.
 */
export function deriveReactFlowData(
  modelNodes: Record<string, ModelNode>,
  modelEdges: Record<string, ModelEdge>,
  view: ViewDefinition
): DerivedReactFlowData {
  return {
    nodes: deriveReactFlowNodes(modelNodes, {}, view),
    edges: deriveReactFlowEdges(modelNodes, modelEdges, view),
  };
}

// ============================================================================
// Drag & Boundary Helpers (Pure functions for Phase 4)
// ============================================================================

/**
 * Get the dimensions of a model node.
 * Group dimensions are view-owned (layout width/height).
 */
export function getModelNodeDimensions(
  node: ModelNode,
  layoutEntry?: WorkflowLayoutEntry
): { width: number; height: number } {
  if (node.type === 'group') {
    return {
      width:
        (typeof layoutEntry?.width === 'number' ? layoutEntry.width : undefined) ??
        DEFAULT_GROUP_WIDTH,
      height:
        (typeof layoutEntry?.height === 'number' ? layoutEntry.height : undefined) ??
        DEFAULT_GROUP_HEIGHT,
    };
  }
  if (node.type === 'sticky-note') {
    return {
      width: (node.data?.width as number) ?? DEFAULT_STICKY_NOTE_WIDTH,
      height: (node.data?.height as number) ?? DEFAULT_STICKY_NOTE_HEIGHT,
    };
  }
  return {
    width: (node.data?.width as number) ?? DEFAULT_NODE_WIDTH,
    height: (node.data?.height as number) ?? DEFAULT_NODE_HEIGHT,
  };
}

/**
 * Result of a boundary computation. Contains updated layout positions
 * including updated group dimensions (width/height).
 */
export interface BoundaryResult {
  /** Updated layout entries (only entries that changed) */
  layoutUpdates: Record<string, WorkflowLayoutEntry>;
}

/**
 * Expand a single group's boundaries to accommodate a child at the given position.
 * Returns layout deltas for the group and its children.
 *
 * Pure function - does not mutate any input.
 */
export function computeGroupExpansion(
  groupId: string,
  childRelX: number,
  childRelY: number,
  childWidth: number,
  childHeight: number,
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>
): BoundaryResult {
  const result: BoundaryResult = { layoutUpdates: {} };

  const groupNode = modelNodes[groupId];
  if (!groupNode) return result;

  const groupLayout = layout[groupId];
  const groupWidth =
    (typeof groupLayout?.width === 'number' ? groupLayout.width : undefined) ?? DEFAULT_GROUP_WIDTH;
  const groupHeight =
    (typeof groupLayout?.height === 'number' ? groupLayout.height : undefined) ??
    DEFAULT_GROUP_HEIGHT;

  const childRight = childRelX + childWidth;
  const childBottom = childRelY + childHeight;

  let newWidth = groupWidth;
  let newHeight = groupHeight;
  const posAdj = { x: 0, y: 0 };

  // Right boundary
  if (childRight > groupWidth - MIN_PADDING) {
    newWidth = Math.ceil((childRight + MIN_PADDING) / GRID_SIZE) * GRID_SIZE;
  }

  // Bottom boundary
  if (childBottom > groupHeight - MIN_PADDING) {
    newHeight = Math.ceil((childBottom + MIN_PADDING) / GRID_SIZE) * GRID_SIZE;
  }

  // Left boundary — shift group origin left, re-offset all children right
  if (childRelX < MIN_PADDING) {
    const gridExpansion = Math.ceil((MIN_PADDING - childRelX) / GRID_SIZE) * GRID_SIZE;
    newWidth += gridExpansion;
    posAdj.x = -gridExpansion;

    // Shift all direct children right
    for (const [nodeId, node] of Object.entries(modelNodes)) {
      if (node.parentId === groupId) {
        const childPos = layout[nodeId] ?? { x: 0, y: 0 };
        result.layoutUpdates[nodeId] = {
          x: childPos.x + gridExpansion,
          y: childPos.y,
          ...(typeof childPos.width === 'number' ? { width: childPos.width } : {}),
          ...(typeof childPos.height === 'number' ? { height: childPos.height } : {}),
        };
      }
    }
  }

  // Top boundary — shift group origin up, re-offset all children down
  if (childRelY < MIN_PADDING) {
    const gridExpansion = Math.ceil((MIN_PADDING - childRelY) / GRID_SIZE) * GRID_SIZE;
    newHeight += gridExpansion;
    posAdj.y = -gridExpansion;

    // Shift all direct children down
    for (const [nodeId, node] of Object.entries(modelNodes)) {
      if (node.parentId === groupId) {
        const existingUpdate = result.layoutUpdates[nodeId];
        const childPos = existingUpdate ?? layout[nodeId] ?? { x: 0, y: 0 };
        result.layoutUpdates[nodeId] = {
          x: childPos.x,
          y: childPos.y + gridExpansion,
          ...(typeof childPos.width === 'number' ? { width: childPos.width } : {}),
          ...(typeof childPos.height === 'number' ? { height: childPos.height } : {}),
        };
      }
    }
  }

  // Apply changes to the group itself
  if (newWidth !== groupWidth || newHeight !== groupHeight || posAdj.x !== 0 || posAdj.y !== 0) {
    const groupPos = layout[groupId] ?? { x: 0, y: 0 };
    result.layoutUpdates[groupId] = {
      x: groupPos.x + posAdj.x,
      y: groupPos.y + posAdj.y,
      width: newWidth,
      height: newHeight,
    };
  }

  return result;
}

/**
 * Expand group boundaries for a set of position changes (drag events).
 * Walks up the full ancestor chain for each changed node.
 *
 * Returns combined layout updates.
 */
export function expandGroupBoundaries(
  changedPositions: Array<{ nodeId: string; position: WorkflowPosition }>,
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>
): BoundaryResult {
  const combined: BoundaryResult = { layoutUpdates: {} };

  // Work with a mutable copy of layout so chained expansions see updates
  const workingLayout = { ...layout };

  for (const { nodeId, position } of changedPositions) {
    const movingNode = modelNodes[nodeId];
    if (!movingNode?.parentId) continue;

    // Get the moving node's dimensions
    const { width: nodeWidth, height: nodeHeight } = getModelNodeDimensions(
      movingNode,
      workingLayout[nodeId]
    );

    // Level 0: immediate parent
    const immediateParentId = movingNode.parentId;
    if (!modelNodes[immediateParentId]) continue;

    const expansion = computeGroupExpansion(
      immediateParentId,
      position.x,
      position.y,
      nodeWidth,
      nodeHeight,
      modelNodes,
      workingLayout
    );

    // Merge into working state
    Object.assign(workingLayout, expansion.layoutUpdates);
    Object.assign(combined.layoutUpdates, expansion.layoutUpdates);

    // Walk up ancestor chain
    let childGroupId = immediateParentId;
    const visited = new Set<string>([immediateParentId]);

    while (true) {
      const childGroup = modelNodes[childGroupId];
      if (!childGroup?.parentId) break;

      const ancestorId = childGroup.parentId;
      if (visited.has(ancestorId)) break; // cycle guard
      visited.add(ancestorId);

      if (!modelNodes[ancestorId]) break;

      const childGroupPos = workingLayout[childGroupId] ?? { x: 0, y: 0 };
      const childGroupDims = getModelNodeDimensions(
        modelNodes[childGroupId],
        childGroupPos
      );

      const ancestorExpansion = computeGroupExpansion(
        ancestorId,
        childGroupPos.x,
        childGroupPos.y,
        childGroupDims.width,
        childGroupDims.height,
        modelNodes,
        workingLayout
      );

      Object.assign(workingLayout, ancestorExpansion.layoutUpdates);
      Object.assign(combined.layoutUpdates, ancestorExpansion.layoutUpdates);

      childGroupId = ancestorId;
    }
  }

  return combined;
}

// ============================================================================
// Phase 2: Resolver Pipeline
// ============================================================================

/** C4 node types allowed in each view kind (primary children — used for derivation). */
const ALLOWED_NODE_TYPES_BY_KIND: Record<ViewKind, string[]> = {
  context: ['system', 'person'],
  app: ['container', 'store'],
  component: ['component'],
};

/**
 * Upper-level C4 types that appear in the palette for deeper view kinds
 * but are NOT primary children and do NOT get c4ParentId assigned on creation.
 *
 * - App view:       system + person can be added as context actors.
 * - Component view: system + person + container + store for full context.
 */
const PALETTE_UPPER_LEVEL_TYPES_BY_KIND: Partial<Record<ViewKind, string[]>> = {
  app: ['system', 'person'],
  component: ['system', 'person', 'container', 'store'],
};

/**
 * Return the set of allowed C4 type values for a given view kind.
 * Used for derivation (buildDerivedBaseNodeSet) and c4ParentId assignment on creation.
 * Does NOT include upper-level context types — use getPaletteNodeTypesForView for palette display.
 */
export function getAllowedNodeTypesForView(kind: ViewKind): string[] {
  return ALLOWED_NODE_TYPES_BY_KIND[kind] ?? [];
}

/**
 * Return the full set of C4 types to show in the node palette for a given view kind.
 *
 * Includes:
 *   - Primary child types (same as getAllowedNodeTypesForView): shown as creatable + addable.
 *   - Upper-level context types: shown as creatable + addable but NOT auto-derived and
 *     NOT assigned c4ParentId on creation (they belong at a higher C4 level).
 *
 * Use this for palette filtering only. Use getAllowedNodeTypesForView for derivation logic.
 */
export function getPaletteNodeTypesForView(kind: ViewKind): string[] {
  const primary = ALLOWED_NODE_TYPES_BY_KIND[kind] ?? [];
  const upper = PALETTE_UPPER_LEVEL_TYPES_BY_KIND[kind] ?? [];
  return [...primary, ...upper];
}

/**
 * Walk the `c4ParentId` ancestry chain from `nodeId` up.
 * Returns true if `ancestorId` appears anywhere in the chain.
 * Includes a cycle guard via `visited` set.
 *
 * NOTE: Uses `c4ParentId` (C4 semantic parent) NOT `parentId` (visual group parent).
 * These are two separate concerns: `parentId` is for ReactFlow group nesting;
 * `c4ParentId` tracks the C4 hierarchy (e.g. container → system).
 */
function hasAncestor(
  nodeId: string,
  ancestorId: string,
  modelNodes: Record<string, ModelNode>,
): boolean {
  const visited = new Set<string>();
  let current: string | undefined = modelNodes[nodeId]?.c4ParentId;
  while (current) {
    if (visited.has(current)) return false; // cycle guard
    visited.add(current);
    if (current === ancestorId) return true;
    current = modelNodes[current]?.c4ParentId;
  }
  return false;
}

/**
 * Build the derived base node set for a scoped view.
 *
 * Rules (ancestry-based, not edge-based):
 * - Context view (scopeNodeId == null): all nodes whose c4Type is in allowed set.
 * - App view (scopeNodeId = system node): all nodes with allowed c4Types whose
 *   parentId ancestry chain contains scopeNodeId.
 * - Component view (scopeNodeId = container|store node): same with component types.
 *
 * NOTE: Group nodes are intentionally excluded here (they have no c4Type).
 * Groups are re-included after overrides are applied in resolveVisibleSets,
 * so the empty-group exclusion rule is enforced against the final resolved set.
 */
function buildDerivedBaseNodeSet(
  modelNodes: Record<string, ModelNode>,
  view: ViewDefinition,
): Set<string> {
  const allowed = new Set(getAllowedNodeTypesForView(view.kind));
  const result = new Set<string>();

  for (const [nodeId, node] of Object.entries(modelNodes)) {
    // Groups are structural wrappers — excluded from C4-typed base set,
    // re-included later via addGroupsForVisibleChildren.
    if (node.type === 'group') continue;

    const c4Type = node.data?.c4Type as string | undefined;
    if (!c4Type || !allowed.has(c4Type)) continue;

    if (view.scopeNodeId == null) {
      // Context view — no scope filter, all matching types pass
      result.add(nodeId);
    } else {
      // Scoped view — require ancestry chain to include scopeNodeId.
      // hasAncestor walks parentId without kind-filtering, so
      // Container → Group → System is treated as Container → System.
      if (hasAncestor(nodeId, view.scopeNodeId, modelNodes)) {
        result.add(nodeId);
      }
    }
  }

  return result;
}

/**
 * Add group nodes to the resolved set for any group that has at least one
 * descendant in the current resolved set.
 *
 * Rules:
 * - Groups are view-level agnostic — they appear in any view where at least
 *   one child is in scope.
 * - Groups with zero resolved descendants are NOT included (empty group exclusion).
 * - Fixpoint iteration handles nested groups: a parent group becomes visible
 *   once a child group is included.
 *
 * Mutates `nodeIds` in place.
 */
function addGroupsForVisibleChildren(
  nodeIds: Set<string>,
  modelNodes: Record<string, ModelNode>,
  viewLayout: Record<string, { x: number; y: number }>,
): void {
  const groupIds = Object.keys(modelNodes).filter((id) => modelNodes[id].type === 'group');

  // Pass 1: include groups that are genuinely empty (no children in the model at all)
  // AND have a layout entry in this specific view — meaning they were intentionally
  // created/placed here. This prevents an empty group from View A leaking into View B.
  for (const groupId of groupIds) {
    if (nodeIds.has(groupId)) continue;
    const hasAnyChild = Object.values(modelNodes).some((n) => n.parentId === groupId);
    if (!hasAnyChild && viewLayout[groupId] !== undefined) {
      nodeIds.add(groupId);
    }
  }

  // Pass 2: fixpoint — include groups that have at least one visible child.
  // Handles nested groups (parent visible once child group is visible).
  let changed = true;
  while (changed) {
    changed = false;
    for (const groupId of groupIds) {
      if (nodeIds.has(groupId)) continue; // already included

      // Include this group if any direct child is in the resolved set
      const hasVisibleChild = Object.entries(modelNodes).some(
        ([childId, child]) => child.parentId === groupId && nodeIds.has(childId)
      );

      if (hasVisibleChild) {
        nodeIds.add(groupId);
        changed = true;
      }
    }
  }
}

/**
 * Resolve visible node + edge sets for a view.
 *
 * Effective mode is determined from `viewConfig.defaultMode` when the
 * view membership mode is missing or falls back to derived.
 *
 * Resolver precedence (strictly in order):
 *   1. excludes (membership.exclude.nodeIds)
 *   2. addNodeIds  (membership.overrides.addNodeIds)
 *   3. removeNodeIds (final authority — membership.overrides.removeNodeIds)
 *
 * Group passthrough rules applied after all overrides:
 *   - Groups appear in any view where at least one child is in the resolved set.
 *   - Empty groups (no children in the model) appear only in views where they
 *     have a layout entry (i.e. the view they were created/placed in).
 *   - Fixpoint iteration handles nested groups correctly.
 *
 * Returns `{ nodeIds: Set<string>, edgeIds: Set<string> }` — the effective
 * visible sets for downstream rendering and palette filtering.
 */
export function resolveVisibleSets(
  modelNodes: Record<string, ModelNode>,
  modelEdges: Record<string, ModelEdge>,
  view: ViewDefinition,
  viewConfig: WorkflowViewConfig,
): { nodeIds: Set<string>; edgeIds: Set<string> } {
  const membership = view.membership;

  // Derived logic: ancestry-based traversal filtered by view kind
  const nodeIds = buildDerivedBaseNodeSet(modelNodes, view);

  // Step 1: apply excludes
  const excludeNodeIds = membership.exclude?.nodeIds ?? [];
  for (const id of excludeNodeIds) nodeIds.delete(id);

  // Step 2: apply addNodeIds
  const addNodeIds = membership.overrides?.addNodeIds ?? [];
  for (const id of addNodeIds) {
    if (modelNodes[id]) nodeIds.add(id);
  }

  // Step 3: apply removeNodeIds (final authority)
  const removeNodeIds = membership.overrides?.removeNodeIds ?? [];
  for (const id of removeNodeIds) nodeIds.delete(id);

  // Group passthrough: re-include groups whose descendants are in the resolved set.
  // Applied AFTER all overrides so empty-group exclusion is enforced against final set.
  addGroupsForVisibleChildren(nodeIds, modelNodes, view.layout);

  // Scope group passthrough: always render the parent (scope) node inside its own child
  // view. buildDerivedBaseNodeSet excludes it (wrong C4 level), so we re-add it here
  // unconditionally — as long as a layout entry exists (i.e. the user hasn't deleted it).
  if (view.scopeNodeId && view.layout[view.scopeNodeId] && modelNodes[view.scopeNodeId]) {
    nodeIds.add(view.scopeNodeId);
  }

  // Compute edge set from visible node set
  const edgeIds = new Set<string>();
  for (const [edgeId, edge] of Object.entries(modelEdges)) {
    if (nodeIds.has(edge.source.nodeId) && nodeIds.has(edge.dest.nodeId)) {
      edgeIds.add(edgeId);
    }
  }

  return { nodeIds, edgeIds };
}


/**
 * Compute absolute position of a group in the model's uncollapsed structure.
 * Pure function - does not mutate inputs.
 */
function getAbsoluteGroupOrigin(
  groupId: string,
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>
): { x: number; y: number } {
  let currentId: string | undefined = groupId;
  let absoluteX = 0;
  let absoluteY = 0;

  const visited = new Set<string>();

  while (currentId) {
    if (visited.has(currentId)) break; // cycle guard
    visited.add(currentId);

    const pos = layout[currentId] ?? { x: 0, y: 0 };
    absoluteX += pos.x;
    absoluteY += pos.y;

    currentId = modelNodes[currentId]?.parentId;
  }

  return { x: absoluteX, y: absoluteY };
}

/**
 * Refit a single group around its children (shrink).
 * Returns layout deltas if the group should shrink.
 * Pure function - does not mutate inputs.
 */
export function computeGroupShrink(
  groupId: string,
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>
): BoundaryResult {
  const result: BoundaryResult = { layoutUpdates: {} };

  const groupNode = modelNodes[groupId];
  if (!groupNode) return result;

  // Find direct children
  const children = Object.entries(modelNodes).filter(([, n]) => n.parentId === groupId);
  if (children.length === 0) return result;

  const groupOrigin = getAbsoluteGroupOrigin(groupId, modelNodes, layout);

  const childBounds = children.map(([childId, child]) => {
    const childPos = layout[childId] ?? { x: 0, y: 0 };
    const { width, height } = getModelNodeDimensions(child, childPos);
    const absoluteX = groupOrigin.x + childPos.x;
    const absoluteY = groupOrigin.y + childPos.y;
    return { id: childId, absoluteX, absoluteY, width, height };
  });

  const minAbsX = Math.min(...childBounds.map((b) => b.absoluteX));
  const minAbsY = Math.min(...childBounds.map((b) => b.absoluteY));
  const maxAbsX = Math.max(...childBounds.map((b) => b.absoluteX + b.width));
  const maxAbsY = Math.max(...childBounds.map((b) => b.absoluteY + b.height));

  const newGroupX = Math.floor((minAbsX - MIN_PADDING) / GRID_SIZE) * GRID_SIZE;
  const newGroupY = Math.floor((minAbsY - MIN_PADDING) / GRID_SIZE) * GRID_SIZE;

  const requiredWidth = maxAbsX - minAbsX + MIN_PADDING * 2;
  const requiredHeight = maxAbsY - minAbsY + MIN_PADDING * 2;
  const gridAlignedWidth = Math.ceil(requiredWidth / GRID_SIZE) * GRID_SIZE;
  const gridAlignedHeight = Math.ceil(requiredHeight / GRID_SIZE) * GRID_SIZE;

  const groupLayout = layout[groupId];
  const currentWidth =
    (typeof groupLayout?.width === 'number' ? groupLayout.width : undefined) ?? DEFAULT_GROUP_WIDTH;
  const currentHeight =
    (typeof groupLayout?.height === 'number' ? groupLayout.height : undefined) ??
    DEFAULT_GROUP_HEIGHT;

  const shrinkThreshold = GRID_SIZE * SHRINK_THRESHOLD_MULTIPLIER;
  const shouldShrinkWidth = gridAlignedWidth < currentWidth - shrinkThreshold && gridAlignedWidth >= requiredWidth;
  const shouldShrinkHeight = gridAlignedHeight < currentHeight - shrinkThreshold && gridAlignedHeight >= requiredHeight;

  if (!shouldShrinkWidth && !shouldShrinkHeight) return result;

  const finalWidth = shouldShrinkWidth ? Math.max(gridAlignedWidth, requiredWidth) : currentWidth;
  const finalHeight = shouldShrinkHeight ? Math.max(gridAlignedHeight, requiredHeight) : currentHeight;

  // Compute new group position
  let finalGroupX = newGroupX;
  let finalGroupY = newGroupY;
  if (groupNode.parentId) {
    const parentOrigin = getAbsoluteGroupOrigin(groupNode.parentId, modelNodes, layout);
    finalGroupX = newGroupX - parentOrigin.x;
    finalGroupY = newGroupY - parentOrigin.y;
  }

  result.layoutUpdates[groupId] = {
    x: finalGroupX,
    y: finalGroupY,
    width: finalWidth,
    height: finalHeight,
  };

  // Update child relative positions
  for (const cb of childBounds) {
    result.layoutUpdates[cb.id] = {
      x: cb.absoluteX - newGroupX,
      y: cb.absoluteY - newGroupY,
    };
  }

  return result;
}

/**
 * Shrink group boundaries after a drop event.
 * Walks up the full ancestor chain for each affected group.
 *
 * Returns combined layout updates.
 */
export function shrinkGroupBoundaries(
  droppedNodeIds: string[],
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>
): BoundaryResult {
  const combined: BoundaryResult = { layoutUpdates: {} };

  // Collect immediate parent group IDs of dropped nodes
  const affectedGroupIds = new Set<string>();
  for (const nodeId of droppedNodeIds) {
    const node = modelNodes[nodeId];
    if (node?.parentId && modelNodes[node.parentId]?.type === 'group') {
      affectedGroupIds.add(node.parentId);
    }
  }

  // Work with mutable copies
  const workingLayout = { ...layout };

  for (const groupId of affectedGroupIds) {
    const shrinkResult = computeGroupShrink(groupId, modelNodes, workingLayout);
    Object.assign(workingLayout, shrinkResult.layoutUpdates);
    Object.assign(combined.layoutUpdates, shrinkResult.layoutUpdates);

    // Walk up ancestor chain
    let currentId = groupId;
    const visited = new Set<string>([groupId]);

    while (true) {
      const current = modelNodes[currentId];
      if (!current?.parentId) break;

      const ancestorId = current.parentId;
      if (visited.has(ancestorId)) break; // cycle guard
      visited.add(ancestorId);

      if (!modelNodes[ancestorId] || modelNodes[ancestorId].type !== 'group') break;

      const ancestorShrink = computeGroupShrink(ancestorId, modelNodes, workingLayout);
      Object.assign(workingLayout, ancestorShrink.layoutUpdates);
      Object.assign(combined.layoutUpdates, ancestorShrink.layoutUpdates);

      currentId = ancestorId;
    }
  }

  return combined;
}
