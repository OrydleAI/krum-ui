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
  GROUP_TOP_CLEARANCE,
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
// ---------------------------------------------------------------------------
// Scope-group derivation helpers
// ---------------------------------------------------------------------------

/**
 * Determine which nodes should be rendered as scope-group boundaries in this view.
 * A node becomes a scope-group if it has ≥1 visible C4 child in the current view,
 * or if it is the view's explicit scopeNodeId (with a layout entry).
 */
function computeScopeGroupIds(
  modelNodes: Record<string, ModelNode>,
  visibleNodeIds: Set<string> | null,
  view: ViewDefinition,
): Set<string> {
  const ids = new Set<string>();

  // Always include the view's explicit scope node — independent of whether a resolver is active.
  // This ensures the main scope boundary renders as a group even when viewConfig is not provided.
  if (view.scopeNodeId && view.layout[view.scopeNodeId] && modelNodes[view.scopeNodeId]) {
    ids.add(view.scopeNodeId);
  }

  if (visibleNodeIds === null) return ids; // dynamic intermediate scope-groups require resolver

  for (const node of Object.values(modelNodes)) {
    // Only nodes visible in THIS view can promote their C4 parent to a scope-group.
    // Without this guard, containers in a context view would promote systems, and
    // components in an app view would promote containers — breaking drill-in on those nodes.
    if (!visibleNodeIds.has(node.id)) continue;
    if (node.c4ParentId && visibleNodeIds.has(node.c4ParentId)) {
      ids.add(node.c4ParentId);
    }
  }
  return ids;
}

/**
 * Resolve the visual ReactFlow parentId for a node in the current view.
 * Priority: c4-derived scope-group parent > user-created group parent.
 */
function resolveVisualParentId(
  modelNode: ModelNode,
  scopeGroupIds: Set<string>,
  visibleNodeIds: Set<string> | null,
): string | undefined {
  // c4 parent is a scope-group in this view → use for visual nesting
  if (modelNode.c4ParentId && scopeGroupIds.has(modelNode.c4ParentId)) {
    return modelNode.c4ParentId;
  }
  // Fallback: user-created group parent (only if visible in this view)
  if (
    modelNode.parentId &&
    (visibleNodeIds === null || visibleNodeIds.has(modelNode.parentId))
  ) {
    return modelNode.parentId;
  }
  return undefined;
}

/**
 * Convert an absolute layout position to a position relative to a parent scope-group.
 * Layout always stores absolute coordinates; ReactFlow expects relative for parented nodes.
 */
function toRelativePosition(
  abs: { x: number; y: number },
  parentLayout: WorkflowLayoutEntry | undefined,
): { x: number; y: number } {
  return {
    x: abs.x - (parentLayout?.x ?? 0),
    y: abs.y - (parentLayout?.y ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Derived Group Bounds
// ---------------------------------------------------------------------------

interface DerivedBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Derive a group's position and size purely from its children's absolute positions.
 * Returns null for collapsed groups (they use stored layout) or groups with no children.
 * Uses memoMap to avoid redundant computation for nested groups.
 */
function deriveGroupBounds(
  groupId: string,
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>,
  groupState: Record<string, { collapsed?: boolean }>,
  memoMap: Map<string, DerivedBounds | null>,
): DerivedBounds | null {
  if (memoMap.has(groupId)) return memoMap.get(groupId)!;

  // Collapsed groups use stored layout — derivation doesn't apply
  if (groupState[groupId]?.collapsed) {
    memoMap.set(groupId, null);
    return null;
  }

  // Find direct children (exclude sticky notes)
  const children: Array<{ id: string; x: number; y: number; w: number; h: number }> = [];
  for (const [nodeId, node] of Object.entries(modelNodes)) {
    if (node.parentId !== groupId) continue;

    // If child is itself a group, recursively derive its bounds first
    if (node.type === 'group') {
      const childBounds = deriveGroupBounds(nodeId, modelNodes, layout, groupState, memoMap);
      if (childBounds) {
        children.push({ id: nodeId, x: childBounds.x, y: childBounds.y, w: childBounds.width, h: childBounds.height });
        continue;
      }
    }

    const entry = layout[nodeId];
    const x = entry?.x ?? 0;
    const y = entry?.y ?? 0;
    const w = (typeof entry?.width === 'number' ? entry.width : null) ?? DEFAULT_NODE_WIDTH;
    const h = (typeof entry?.height === 'number' ? entry.height : null) ?? DEFAULT_NODE_HEIGHT;
    children.push({ id: nodeId, x, y, w, h });
  }

  if (children.length === 0) {
    // Empty group — use a minimum default
    const entry = layout[groupId];
    const fallback: DerivedBounds = {
      x: entry?.x ?? 0,
      y: entry?.y ?? 0,
      width: DEFAULT_GROUP_WIDTH,
      height: DEFAULT_GROUP_HEIGHT,
    };
    memoMap.set(groupId, fallback);
    return fallback;
  }

  const minX = Math.min(...children.map((c) => c.x));
  const minY = Math.min(...children.map((c) => c.y));
  const maxX = Math.max(...children.map((c) => c.x + c.w));
  const maxY = Math.max(...children.map((c) => c.y + c.h));

  // Compute each edge independently so padding is symmetric after grid alignment
  const left   = Math.floor((minX - GROUP_PADDING) / GRID_SIZE) * GRID_SIZE;
  const right  = Math.ceil((maxX + GROUP_PADDING) / GRID_SIZE) * GRID_SIZE;
  const top    = Math.floor((minY - GROUP_PADDING - GROUP_TOP_CLEARANCE) / GRID_SIZE) * GRID_SIZE;
  const bottom = Math.ceil((maxY + GROUP_PADDING) / GRID_SIZE) * GRID_SIZE;
  const width  = Math.max(right - left, 150);
  const height = Math.max(bottom - top, 100);

  const bounds: DerivedBounds = { x: left, y: top, width, height };
  memoMap.set(groupId, bounds);
  return bounds;
}

/**
 * Pre-compute derived bounds for all visible user-groups in a single bottom-up pass.
 * Returns a Map from groupId → DerivedBounds (null entries excluded).
 */
function precomputeGroupBoundsMap(
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>,
  groupState: Record<string, { collapsed?: boolean }>,
): Map<string, DerivedBounds> {
  const memoMap = new Map<string, DerivedBounds | null>();

  // Trigger derivation for every group node — recursion + memoization handles ordering
  for (const [nodeId, node] of Object.entries(modelNodes)) {
    if (node.type === 'group') {
      deriveGroupBounds(nodeId, modelNodes, layout, groupState, memoMap);
    }
  }

  // Filter to non-null results
  const result = new Map<string, DerivedBounds>();
  for (const [id, bounds] of memoMap) {
    if (bounds) result.set(id, bounds);
  }
  return result;
}

// ---------------------------------------------------------------------------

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

  // Pre-compute which nodes will be promoted to scope-group boundaries
  const scopeGroupIds = computeScopeGroupIds(modelNodes, visibleNodeIds, view);

  // Helper: get the absolute position of a parent from its layout entry.
  // Group positions are stored in layout and only updated by refitGroupsFromChildren
  // (drag-time) — rederive does NOT recompute them, keeping positions stable.
  const getParentAbsolutePos = (parentId: string): { x: number; y: number } | undefined => {
    const parentLayout = view.layout[parentId];
    if (parentLayout) return { x: parentLayout.x, y: parentLayout.y };
    return undefined;
  };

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
    const isCollapsed = view.groupState[nodeId]?.collapsed ?? false;
    const position = { x: layoutEntry.x, y: layoutEntry.y };

    if (isCollapsed && modelNode.type === 'group') {
      // Render collapsed group as 'collapsed-group' type with centered position
      // Use last known layout dimensions for centering the collapsed pill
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

      // Groups get explicit size from layout; regular nodes use component defaults.
      // Group size is updated by refitGroupsFromChildren (drag-time), not during rederive.
      if (modelNode.type === 'group') {
        nodeStyle.width =
          typeof layoutEntry.width === 'number' ? layoutEntry.width : DEFAULT_GROUP_WIDTH;
        nodeStyle.height =
          typeof layoutEntry.height === 'number' ? layoutEntry.height : DEFAULT_GROUP_HEIGHT;
      }
      // Regular (non-group) nodes do NOT get width/height from layout —
      // the node component (TerminalSystemNode) determines its own size.

      const nodeData = { ...modelNode.data };
      const effectiveWidth = nodeStyle.width as number | undefined;
      const effectiveHeight = nodeStyle.height as number | undefined;
      if (typeof effectiveWidth === 'number') {
        nodeData.width = effectiveWidth;
      }
      if (typeof effectiveHeight === 'number') {
        nodeData.height = effectiveHeight;
      }

      if (scopeGroupIds.has(nodeId)) {
        // Render as a scope-group boundary
        const scopeVisualParentId = resolveVisualParentId(modelNode, scopeGroupIds, visibleNodeIds);
        const scopeParentPos = scopeVisualParentId ? getParentAbsolutePos(scopeVisualParentId) : undefined;
        const scopePosition = scopeParentPos
          ? { x: position.x - scopeParentPos.x, y: position.y - scopeParentPos.y }
          : position;
        nodes.push({
          id: nodeId,
          type: 'group',
          position: scopePosition,
          data: {
            ...nodeData,
            isScopeGroup: true,
            isMainScopeNode: nodeId === view.scopeNodeId,
          },
          parentId: scopeVisualParentId,
          c4ParentId: modelNode.c4ParentId,
          style: {
            width: typeof layoutEntry.width === 'number' ? layoutEntry.width : 700,
            height: typeof layoutEntry.height === 'number' ? layoutEntry.height : 450,
          },
        });
      } else {
        // Render normal node — visual parentId derived from c4 hierarchy or user group
        const visualParentId = resolveVisualParentId(modelNode, scopeGroupIds, visibleNodeIds);
        // Only c4-derived children need abs→rel conversion; user-group children already store relative
        const nodePosition =
          visualParentId && modelNode.c4ParentId && visualParentId === modelNode.c4ParentId
            ? toRelativePosition(position, view.layout[visualParentId])
            : position;
        nodes.push({
          id: nodeId,
          type: modelNode.type,
          position: nodePosition,
          data: nodeData,
          parentId: visualParentId,
          c4ParentId: modelNode.c4ParentId,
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

// Old boundary functions (computeGroupExpansion, expandGroupBoundaries,
// computeGroupShrink, shrinkGroupBoundaries) have been removed.
// Group bounds are now derived from children in deriveGroupBounds().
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
  removeNodeIdsSet: Set<string>,
): void {
  const groupIds = Object.keys(modelNodes).filter((id) => modelNodes[id].type === 'group');

  // Pass 1: include groups that are genuinely empty (no children in the model at all)
  // AND have a layout entry in this specific view — meaning they were intentionally
  // created/placed here. This prevents an empty group from View A leaking into View B.
  // Respects removeNodeIds — explicitly hidden groups stay hidden.
  for (const groupId of groupIds) {
    if (nodeIds.has(groupId) || removeNodeIdsSet.has(groupId)) continue;
    const hasAnyChild = Object.values(modelNodes).some((n) => n.parentId === groupId);
    if (!hasAnyChild && viewLayout[groupId] !== undefined) {
      nodeIds.add(groupId);
    }
  }

  // Pass 2: fixpoint — include groups that have at least one visible child.
  // Handles nested groups (parent visible once child group is visible).
  // Respects removeNodeIds — explicitly hidden groups stay hidden.
  let changed = true;
  while (changed) {
    changed = false;
    for (const groupId of groupIds) {
      if (nodeIds.has(groupId) || removeNodeIdsSet.has(groupId)) continue;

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
  const removeNodeIdsSet = new Set(removeNodeIds);
  for (const id of removeNodeIds) nodeIds.delete(id);


  // Step 4: Group passthrough — re-include groups whose descendants are in the resolved set.
  // Applied AFTER all overrides so empty-group exclusion is enforced against final set.
  // Receives removeNodeIdsSet so explicitly hidden groups stay hidden.
  addGroupsForVisibleChildren(nodeIds, modelNodes, view.layout, removeNodeIdsSet);

  // Step 5: Scope group passthrough — always render the parent (scope) node inside its own
  // child view. buildDerivedBaseNodeSet excludes it (wrong C4 level), so we re-add it here
  // unconditionally — as long as a layout entry exists (i.e. the user hasn't deleted it).
  if (view.scopeNodeId && view.layout[view.scopeNodeId] && modelNodes[view.scopeNodeId]) {
    nodeIds.add(view.scopeNodeId);
  }

  // Step 6: Layout-entry passthrough (Contract 7) — ANY node with a layout entry is visible,
  // regardless of c4Type. This enables cross-hierarchy ancestor scope groups to appear
  // when their layout entries are written by addNode or the agent.
  // Must come LAST so all preceding steps have settled before we add layout-based nodes.
  for (const nodeId of Object.keys(view.layout)) {
    if (modelNodes[nodeId] && !nodeIds.has(nodeId) && !removeNodeIdsSet.has(nodeId)) {
      nodeIds.add(nodeId);
    }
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
