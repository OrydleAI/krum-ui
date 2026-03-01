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
  WorkflowNodeData,
  WorkflowNodeType,
  WorkflowLayoutEntry,
  WorkflowPosition,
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
  GROUP_PADDING,
} from '../constants/canvas';
import { GRID_SIZE } from '../utils/grid';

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
 * - Nodes inside collapsed groups are excluded
 * - Collapsed groups render as 'custom' type with collapsed dimensions + centering
 * - All positions come from view.layout
 * - parentId from model for non-collapsed hierarchy
 */
export function deriveReactFlowNodes(
  modelNodes: Record<string, ModelNode>,
  modelStickyNotes: Record<string, ModelStickyNote>,
  view: ViewDefinition
): AppNode[] {
  const nodes: AppNode[] = [];

  for (const [nodeId, modelNode] of Object.entries(modelNodes)) {
    // Skip nodes inside collapsed groups
    if (!isNodeVisible(nodeId, modelNodes, view)) {
      continue;
    }

    const layoutEntry = view.layout[nodeId] ?? { x: 0, y: 0 };
    const position = { x: layoutEntry.x, y: layoutEntry.y };
    const isCollapsed = view.groupState[nodeId]?.collapsed ?? false;

    if (isCollapsed && modelNode.type === 'group') {
      // Render collapsed group as 'custom' type with centered position
      const expandedWidth =
        (typeof layoutEntry.width === 'number' ? layoutEntry.width : undefined) ??
        (modelNode.style?.width as number) ??
        DEFAULT_GROUP_WIDTH;
      const expandedHeight =
        (typeof layoutEntry.height === 'number' ? layoutEntry.height : undefined) ??
        (modelNode.style?.height as number) ??
        DEFAULT_GROUP_HEIGHT;
      const collapsedX = position.x + (expandedWidth - COLLAPSED_NODE_WIDTH) / 2;
      const collapsedY = position.y + (expandedHeight - COLLAPSED_NODE_HEIGHT) / 2;

      nodes.push({
        id: nodeId,
        type: 'custom' as WorkflowNodeType,
        position: { x: collapsedX, y: collapsedY },
        data: {
          ...modelNode.data,
          isCollapsed: true,
          originalType: 'group',
          originalPosition: { x: position.x, y: position.y },
          collapsedSize: {
            width: COLLAPSED_NODE_WIDTH,
            height: COLLAPSED_NODE_HEIGHT,
          },
        },
        parentId: modelNode.parentId,
        ...(modelNode.style
          ? {
              style: {
                width: COLLAPSED_NODE_WIDTH,
                height: COLLAPSED_NODE_HEIGHT,
              },
            }
          : {}),
      });
    } else {
      const nodeStyle = modelNode.style ? { ...modelNode.style } : {};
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

  // Add sticky notes as nodes
  for (const [noteId, note] of Object.entries(modelStickyNotes)) {
    const layoutEntry = view.layout[noteId] ?? { x: 0, y: 0 };
    const position = { x: layoutEntry.x, y: layoutEntry.y };
    nodes.push({
      id: noteId,
      type: 'sticky-note' as WorkflowNodeType,
      position,
      data: {
        label: '',
        text: note.text,
        color: note.color,
        width: typeof layoutEntry.width === 'number' ? layoutEntry.width : note.width,
        height: typeof layoutEntry.height === 'number' ? layoutEntry.height : note.height,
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
 * - Edges between visible nodes: rendered normally
 * - Edges where one endpoint is inside a collapsed group: "proxy" to group node
 * - Edges where both endpoints are inside the same collapsed group: excluded
 * - No model edges are ever mutated — proxy edges are synthetic with derived IDs
 */
export function deriveReactFlowEdges(
  modelNodes: Record<string, ModelNode>,
  modelEdges: Record<string, ModelEdge>,
  view: ViewDefinition
): AppEdge[] {
  const edges: AppEdge[] = [];
  const seenProxyKeys = new Set<string>(); // prevent duplicate proxy edges

  for (const [, modelEdge] of Object.entries(modelEdges)) {
    const sourceId = modelEdge.source.nodeId;
    const destId = modelEdge.dest.nodeId;

    const sourceVisible = isNodeVisible(sourceId, modelNodes, view);
    const destVisible = isNodeVisible(destId, modelNodes, view);

    if (sourceVisible && destVisible) {
      // Both visible — render normal edge
      edges.push(createReactFlowEdge(modelEdge, sourceId, destId, false));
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
              `proxy_${modelEdge.id}`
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
              `proxy_${modelEdge.id}`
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
 * Create a ReactFlow edge from a model edge.
 */
function createReactFlowEdge(
  modelEdge: ModelEdge,
  source: string,
  target: string,
  isProxy: boolean,
  overrideId?: string
): AppEdge {
  return {
    id: overrideId || modelEdge.id,
    source,
    target,
    sourceHandle: modelEdge.source.handle,
    targetHandle: modelEdge.dest.handle,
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
  modelStickyNotes: Record<string, ModelStickyNote>,
  view: ViewDefinition
): DerivedReactFlowData {
  return {
    nodes: deriveReactFlowNodes(modelNodes, modelStickyNotes, view),
    edges: deriveReactFlowEdges(modelNodes, modelEdges, view),
  };
}

// ============================================================================
// Drag & Boundary Helpers (Pure functions for Phase 4)
// ============================================================================

/**
 * Get the dimensions of a model node.
 * Groups use style width/height. Other nodes use defaults.
 */
export function getModelNodeDimensions(node: ModelNode): { width: number; height: number } {
  if (node.type === 'group') {
    return {
      width: (node.style?.width as number) ?? DEFAULT_GROUP_WIDTH,
      height: (node.style?.height as number) ?? DEFAULT_GROUP_HEIGHT,
    };
  }
  if (node.type === 'sticky-note') {
    return {
      width: (node.data?.width as number) ?? DEFAULT_NODE_WIDTH,
      height: (node.data?.height as number) ?? DEFAULT_NODE_HEIGHT,
    };
  }
  return {
    width: (node.style?.width as number) ?? DEFAULT_NODE_WIDTH,
    height: (node.style?.height as number) ?? DEFAULT_NODE_HEIGHT,
  };
}

/**
 * Result of a boundary computation. Contains updated layout positions
 * and updated group styles (width/height).
 */
export interface BoundaryResult {
  /** Updated layout positions (only entries that changed) */
  layoutUpdates: Record<string, WorkflowPosition>;
  /** Updated group styles (only entries that changed) */
  styleUpdates: Record<string, Record<string, unknown>>;
}

/**
 * Expand a single group's boundaries to accommodate a child at the given position.
 * Returns layout/style deltas for the group and its children.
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
  const result: BoundaryResult = { layoutUpdates: {}, styleUpdates: {} };

  const groupNode = modelNodes[groupId];
  if (!groupNode) return result;

  const groupWidth = (groupNode.style?.width as number) ?? DEFAULT_GROUP_WIDTH;
  const groupHeight = (groupNode.style?.height as number) ?? DEFAULT_GROUP_HEIGHT;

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
    };
    result.styleUpdates[groupId] = {
      ...(groupNode.style ?? {}),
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
 * Returns combined layout and style updates.
 */
export function expandGroupBoundaries(
  changedPositions: Array<{ nodeId: string; position: WorkflowPosition }>,
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>
): BoundaryResult {
  const combined: BoundaryResult = { layoutUpdates: {}, styleUpdates: {} };

  // Work with a mutable copy of layout + model styles so chained expansions see updates
  const workingLayout = { ...layout };
  const workingStyles: Record<string, Record<string, unknown>> = {};

  for (const { nodeId, position } of changedPositions) {
    const movingNode = modelNodes[nodeId];
    if (!movingNode?.parentId) continue;

    // Get the moving node's dimensions
    const { width: nodeWidth, height: nodeHeight } = getModelNodeDimensions(movingNode);

    // Level 0: immediate parent
    const immediateParentId = movingNode.parentId;
    if (!modelNodes[immediateParentId]) continue;

    // Create a temporary updated model to pick up style changes from previous expansions
    const tempModel = { ...modelNodes };
    for (const [id, style] of Object.entries(workingStyles)) {
      if (tempModel[id]) {
        tempModel[id] = { ...tempModel[id], style };
      }
    }

    const expansion = computeGroupExpansion(
      immediateParentId,
      position.x,
      position.y,
      nodeWidth,
      nodeHeight,
      tempModel,
      workingLayout
    );

    // Merge into working state
    Object.assign(workingLayout, expansion.layoutUpdates);
    Object.assign(workingStyles, expansion.styleUpdates);
    Object.assign(combined.layoutUpdates, expansion.layoutUpdates);
    Object.assign(combined.styleUpdates, expansion.styleUpdates);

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

      // Update temp model with accumulated style changes
      for (const [id, style] of Object.entries(workingStyles)) {
        if (tempModel[id]) {
          tempModel[id] = { ...tempModel[id], style };
        }
      }

      const childGroupPos = workingLayout[childGroupId] ?? { x: 0, y: 0 };
      const childGroupDims = getModelNodeDimensions(
        workingStyles[childGroupId]
          ? { ...tempModel[childGroupId], style: workingStyles[childGroupId] }
          : tempModel[childGroupId]
      );

      const ancestorExpansion = computeGroupExpansion(
        ancestorId,
        childGroupPos.x,
        childGroupPos.y,
        childGroupDims.width,
        childGroupDims.height,
        tempModel,
        workingLayout
      );

      Object.assign(workingLayout, ancestorExpansion.layoutUpdates);
      Object.assign(workingStyles, ancestorExpansion.styleUpdates);
      Object.assign(combined.layoutUpdates, ancestorExpansion.layoutUpdates);
      Object.assign(combined.styleUpdates, ancestorExpansion.styleUpdates);

      childGroupId = ancestorId;
    }
  }

  return combined;
}

/**
 * Compute the absolute group origin by walking the parent chain.
 * Uses view layout for reading positions.
 */
function getAbsoluteGroupOrigin(
  groupId: string,
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>,
  visited = new Set<string>()
): WorkflowPosition {
  if (visited.has(groupId)) return { x: 0, y: 0 }; // cycle guard
  visited.add(groupId);

  const pos = layout[groupId] ?? { x: 0, y: 0 };
  const node = modelNodes[groupId];
  if (!node?.parentId) return pos;

  const parentOrigin = getAbsoluteGroupOrigin(node.parentId, modelNodes, layout, visited);
  return { x: parentOrigin.x + pos.x, y: parentOrigin.y + pos.y };
}

/**
 * Refit a single group around its children (shrink).
 * Returns layout/style deltas if the group should shrink.
 * Pure function - does not mutate inputs.
 */
export function computeGroupShrink(
  groupId: string,
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>
): BoundaryResult {
  const result: BoundaryResult = { layoutUpdates: {}, styleUpdates: {} };

  const groupNode = modelNodes[groupId];
  if (!groupNode) return result;

  // Find direct children
  const children = Object.entries(modelNodes).filter(([, n]) => n.parentId === groupId);
  if (children.length === 0) return result;

  const groupOrigin = getAbsoluteGroupOrigin(groupId, modelNodes, layout);

  const childBounds = children.map(([childId, child]) => {
    const { width, height } = getModelNodeDimensions(child);
    const childPos = layout[childId] ?? { x: 0, y: 0 };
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

  const currentWidth = (groupNode.style?.width as number) ?? DEFAULT_GROUP_WIDTH;
  const currentHeight = (groupNode.style?.height as number) ?? DEFAULT_GROUP_HEIGHT;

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

  result.layoutUpdates[groupId] = { x: finalGroupX, y: finalGroupY };
  result.styleUpdates[groupId] = {
    ...(groupNode.style ?? {}),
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
 * Returns combined layout and style updates.
 */
export function shrinkGroupBoundaries(
  droppedNodeIds: string[],
  modelNodes: Record<string, ModelNode>,
  layout: Record<string, WorkflowLayoutEntry>
): BoundaryResult {
  const combined: BoundaryResult = { layoutUpdates: {}, styleUpdates: {} };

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
  const workingStyles: Record<string, Record<string, unknown>> = {};

  for (const groupId of affectedGroupIds) {
    // Create temp model with accumulated style updates
    const tempModel = { ...modelNodes };
    for (const [id, style] of Object.entries(workingStyles)) {
      if (tempModel[id]) {
        tempModel[id] = { ...tempModel[id], style };
      }
    }

    const shrinkResult = computeGroupShrink(groupId, tempModel, workingLayout);
    Object.assign(workingLayout, shrinkResult.layoutUpdates);
    Object.assign(workingStyles, shrinkResult.styleUpdates);
    Object.assign(combined.layoutUpdates, shrinkResult.layoutUpdates);
    Object.assign(combined.styleUpdates, shrinkResult.styleUpdates);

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

      // Update temp model with accumulated style updates
      for (const [id, style] of Object.entries(workingStyles)) {
        if (tempModel[id]) {
          tempModel[id] = { ...tempModel[id], style };
        }
      }

      const ancestorShrink = computeGroupShrink(ancestorId, tempModel, workingLayout);
      Object.assign(workingLayout, ancestorShrink.layoutUpdates);
      Object.assign(workingStyles, ancestorShrink.styleUpdates);
      Object.assign(combined.layoutUpdates, ancestorShrink.layoutUpdates);
      Object.assign(combined.styleUpdates, ancestorShrink.styleUpdates);

      currentId = ancestorId;
    }
  }

  return combined;
}
