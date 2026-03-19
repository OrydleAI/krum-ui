import dagre from 'dagre';
import { Position } from '@xyflow/react';
import type { Node, Edge } from '@xyflow/react';
import { getNodeType, mapLegacyTypeToCanonicalType } from './nodeRegistry';
import type { CanonicalNodeType } from './nodeRegistry';
import type { ViewKind } from '../types/workflow';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const getParentId = (node: Node): string | null => {
  if (typeof node.parentId === 'string') {
    return node.parentId;
  }
  const data = node.data as { parentId?: string | null } | undefined;
  return typeof data?.parentId === 'string' ? data.parentId : null;
};

/**
 * Resolve node dimensions from measured size, style, or registry defaults.
 */
function resolveNodeDimensions(
  node: Node,
  fallbackWidth: number,
  fallbackHeight: number,
): { width: number; height: number } {
  const measuredWidth = node.measured?.width;
  const measuredHeight = node.measured?.height;

  if (typeof measuredWidth === 'number' && typeof measuredHeight === 'number') {
    return { width: measuredWidth, height: measuredHeight };
  }

  if (node.type === 'group') {
    const width = typeof node.style?.width === 'number' ? node.style.width : node.width;
    const height = typeof node.style?.height === 'number' ? node.style.height : node.height;
    if (typeof width === 'number' && typeof height === 'number') {
      return { width, height };
    }
  }

  if (node.type === 'sticky-note') {
    const data = node.data as { width?: number; height?: number } | undefined;
    if (typeof data?.width === 'number' && typeof data?.height === 'number') {
      return { width: data.width, height: data.height };
    }
  }

  const data = node.data as { c4Type?: string; registryType?: string; c4Level?: string } | undefined;
  const rawType = data?.c4Type || data?.registryType || data?.c4Level || node.type;
  const canonicalType = mapLegacyTypeToCanonicalType(typeof rawType === 'string' ? rawType : undefined);
  const nodeType = getNodeType(canonicalType);

  return {
    width: nodeType?.preferredWidth || fallbackWidth,
    height: nodeType?.preferredHeight || fallbackHeight,
  };
}

function getNodeC4Type(node: Node): CanonicalNodeType {
  const data = node.data as { c4Type?: string; registryType?: string; c4Level?: string } | undefined;
  const rawType = data?.c4Type || data?.registryType || data?.c4Level || node.type;
  return mapLegacyTypeToCanonicalType(typeof rawType === 'string' ? rawType : undefined);
}

// ---------------------------------------------------------------------------
// Lock group children (shared by all layout modes)
// ---------------------------------------------------------------------------

export function lockGroupChildrenPositions(
  originalNodes: Node[],
  layoutedNodes: Node[]
): Node[] {
  const originalMap = new Map(originalNodes.map(node => [node.id, node]));

  return layoutedNodes.map(node => {
    const original = originalMap.get(node.id);
    if (!original) return node;

    const parentId = getParentId(original);
    if (!parentId) return node;

    const parent = originalMap.get(parentId);
    if (parent?.type !== 'group') return node;

    return {
      ...node,
      position: original.position,
    };
  });
}

// ---------------------------------------------------------------------------
// Dagre (generic graph) layout — kept for non-C4 fallback
// ---------------------------------------------------------------------------

export interface LayoutOptions {
  direction: 'TB' | 'BT' | 'LR' | 'RL';
  nodeWidth: number;
  nodeHeight: number;
  rankSep: number;
  nodeSep: number;
}

const defaultLayoutOptions: LayoutOptions = {
  direction: 'LR',
  nodeWidth: 172,
  nodeHeight: 36,
  rankSep: 150,
  nodeSep: 100,
};

export function getLayoutedElements(
  nodes: Node[],
  edges: Edge[],
  options: Partial<LayoutOptions> = {}
): { nodes: Node[]; edges: Edge[] } {
  const opts = { ...defaultLayoutOptions, ...options };

  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: opts.direction,
    ranksep: opts.rankSep,
    nodesep: opts.nodeSep,
  });

  nodes.forEach((node) => {
    const { width, height } = resolveNodeDimensions(node, opts.nodeWidth, opts.nodeHeight);
    dagreGraph.setNode(node.id, { width, height });
  });

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  const layoutedNodes = nodes.map((node) => {
    const nodeWithPosition = dagreGraph.node(node.id);
    const { width, height } = resolveNodeDimensions(node, opts.nodeWidth, opts.nodeHeight);
    return {
      ...node,
      targetPosition: Position.Left,
      sourcePosition: Position.Right,
      position: {
        x: Math.round(nodeWithPosition.x - width / 2),
        y: Math.round(nodeWithPosition.y - height / 2),
      },
    };
  });

  return { nodes: layoutedNodes, edges };
}

export function autoLayoutNodes(
  selectedNodes: Node[],
  allNodes: Node[],
  edges: Edge[],
  options?: Partial<LayoutOptions>
): Node[] {
  if (selectedNodes.length === 0) {
    return allNodes;
  }

  const selectedNodeIds = new Set(selectedNodes.map(n => n.id));
  const relevantEdges = edges.filter(edge =>
    selectedNodeIds.has(edge.source) || selectedNodeIds.has(edge.target)
  );

  const connectedNodeIds = new Set(selectedNodeIds);
  relevantEdges.forEach(edge => {
    connectedNodeIds.add(edge.source);
    connectedNodeIds.add(edge.target);
  });

  const nodesToLayout = allNodes.filter(node => connectedNodeIds.has(node.id));
  const unchangedNodes = allNodes.filter(node => !connectedNodeIds.has(node.id));

  const { nodes: layoutedNodes } = getLayoutedElements(
    nodesToLayout,
    relevantEdges,
    options
  );

  const lockedLayoutedNodes = lockGroupChildrenPositions(allNodes, layoutedNodes);

  return [...unchangedNodes, ...lockedLayoutedNodes];
}

// ---------------------------------------------------------------------------
// Hierarchical layout (parentId-based tree) — kept for subtree operations
// ---------------------------------------------------------------------------

export interface HierarchicalLayoutOptions {
  nodeWidth: number;
  nodeHeight: number;
  rankSep: number;
  nodeSep: number;
  margin: number;
  startY: number;
  renderGroupBoxes?: boolean;
}

const defaultHierarchicalOptions: HierarchicalLayoutOptions = {
  nodeWidth: 200,
  nodeHeight: 80,
  rankSep: 150,
  nodeSep: 100,
  margin: 50,
  startY: 50,
  renderGroupBoxes: false,
};

export function getHierarchicalLayout(
  nodes: Node[],
  edges: Edge[],
  options: Partial<HierarchicalLayoutOptions> = {}
): { nodes: Node[]; edges: Edge[] } {
  const opts = { ...defaultHierarchicalOptions, ...options };

  const nodeMap = new Map(nodes.map(n => [n.id, { ...n }]));
  const roots = nodes.filter(n => !getParentId(n));

  const getVisibleChildren = (nodeId: string): Node[] =>
    nodes.filter(n => {
      const data = n.data as { visible?: boolean } | undefined;
      return getParentId(n) === nodeId && data?.visible !== false;
    });

  const computeSubtreeWidth = (nodeId: string): number => {
    const node = nodeMap.get(nodeId);
    if (!node) return opts.nodeWidth;

    const children = getVisibleChildren(nodeId);
    const dims = resolveNodeDimensions(node, opts.nodeWidth, opts.nodeHeight);

    if (children.length === 0) {
      (node as Node & { _subtreeWidth?: number })._subtreeWidth = dims.width;
      return dims.width;
    }

    const childWidths = children.map(child => computeSubtreeWidth(child.id));
    const totalChildWidth = childWidths.reduce((a, b) => a + b, 0);
    const childGaps = (children.length - 1) * opts.nodeSep;
    const subtreeWidth = Math.max(dims.width, totalChildWidth + childGaps);

    (node as Node & { _subtreeWidth?: number })._subtreeWidth = subtreeWidth;
    return subtreeWidth;
  };

  roots.forEach(root => computeSubtreeWidth(root.id));

  const placeNode = (nodeId: string, xStart: number, y: number): void => {
    const node = nodeMap.get(nodeId);
    if (!node) return;

    const subtreeWidth = (node as Node & { _subtreeWidth?: number })._subtreeWidth || opts.nodeWidth;
    const dims = resolveNodeDimensions(node, opts.nodeWidth, opts.nodeHeight);
    const children = getVisibleChildren(nodeId);

    const nodeX = Math.round(xStart + (subtreeWidth - dims.width) / 2);
    node.position = { x: nodeX, y };

    if (children.length > 0) {
      let childX = xStart;
      const childY = y + dims.height + opts.rankSep;

      children.forEach(child => {
        const childSubtreeWidth = (nodeMap.get(child.id) as Node & { _subtreeWidth?: number })?._subtreeWidth || opts.nodeWidth;
        placeNode(child.id, childX, childY);
        childX += childSubtreeWidth + opts.nodeSep;
      });
    }
  };

  let cursorX = opts.margin;
  roots.forEach(root => {
    const subtreeWidth = (nodeMap.get(root.id) as Node & { _subtreeWidth?: number })?._subtreeWidth || opts.nodeWidth;
    placeNode(root.id, cursorX, opts.startY);
    cursorX += subtreeWidth + opts.nodeSep;
  });

  const layoutedNodes = Array.from(nodeMap.values()).map(node => ({
    ...node,
    targetPosition: Position.Top,
    sourcePosition: Position.Bottom,
  }));

  return { nodes: layoutedNodes, edges };
}

export function autoLayoutSubtree(
  rootId: string,
  nodes: Node[],
  edges: Edge[],
  options: Partial<HierarchicalLayoutOptions> = {}
): Node[] {
  const rootNode = nodes.find(n => n.id === rootId);
  if (!rootNode) return nodes;

  const getParentIdLocal = (node: Node): string | null => {
    if (typeof node.parentId === 'string') {
      return node.parentId;
    }
    const data = node.data as { parentId?: string | null } | undefined;
    return typeof data?.parentId === 'string' ? data.parentId : null;
  };

  const getDescendants = (nodeId: string): Set<string> => {
    const descendants = new Set<string>([nodeId]);
    const children = nodes.filter(n => getParentIdLocal(n) === nodeId);

    children.forEach(child => {
      const childDescendants = getDescendants(child.id);
      childDescendants.forEach(id => descendants.add(id));
    });

    return descendants;
  };

  const descendantIds = getDescendants(rootId);
  const subtreeNodes = nodes.filter(n => descendantIds.has(n.id));
  const otherNodes = nodes.filter(n => !descendantIds.has(n.id));

  const { nodes: layoutedSubtree } = getHierarchicalLayout(subtreeNodes, edges, {
    ...options,
    margin: rootNode.position.x,
    startY: rootNode.position.y,
  });

  return [...otherNodes, ...layoutedSubtree];
}

// ---------------------------------------------------------------------------
// C4-aware tiered layout
// ---------------------------------------------------------------------------

/**
 * C4 tier map: for each view kind, maps c4Type → tier (0=top, 1=middle, 2=bottom).
 * Unknown types default to tier 1 (middle) for future-proofing.
 */
const C4_TIER_MAP: Record<ViewKind, Record<string, number>> = {
  context:   { person: 0, system: 1 },
  app:       { person: 0, system: 0, container: 1, store: 2 },
  component: { person: 0, system: 0, container: 0, component: 1, store: 2 },
};
const DEFAULT_TIER = 1;

export interface C4LayoutOptions {
  rankSep: number;
  nodeSep: number;
}

const defaultC4Options: C4LayoutOptions = {
  rankSep: 150,
  nodeSep: 100,
};

const C4_FALLBACK_WIDTH = 280;
const C4_FALLBACK_HEIGHT = 140;

/**
 * C4-aware auto-layout using dagre with tier-based rank constraints.
 *
 * Persons/external actors are placed at the top, the main system/containers
 * in the middle, and stores/databases at the bottom. Edges are assigned
 * geometrically correct handles after positioning.
 */
export function getC4Layout(
  nodes: Node[],
  edges: Edge[],
  viewKind: ViewKind,
  options?: Partial<C4LayoutOptions>,
): { nodes: Node[]; edges: Edge[] } {
  const opts = { ...defaultC4Options, ...options };

  if (nodes.length === 0) return { nodes, edges };

  const tierMap = C4_TIER_MAP[viewKind] ?? C4_TIER_MAP.context;

  // --- 1. Partition nodes into layoutable vs excluded -----------------------
  const allNodeMap = new Map(nodes.map(n => [n.id, n]));
  const layoutable: Node[] = [];
  const excluded: Node[] = [];

  for (const node of nodes) {
    // Exclude sticky notes from layout
    if (node.type === 'sticky-note') {
      excluded.push(node);
      continue;
    }
    // Exclude children of expanded groups (they use relative positioning)
    const parentId = getParentId(node);
    if (parentId) {
      const parent = allNodeMap.get(parentId);
      if (parent?.type === 'group') {
        excluded.push(node);
        continue;
      }
    }
    layoutable.push(node);
  }

  if (layoutable.length === 0) return { nodes, edges };

  // --- 2. Classify tiers ---------------------------------------------------
  const nodeTier = new Map<string, number>();
  for (const node of layoutable) {
    const c4Type = getNodeC4Type(node);
    nodeTier.set(node.id, tierMap[c4Type] ?? DEFAULT_TIER);
  }

  // Determine which tiers are actually used
  const usedTiers = new Set(nodeTier.values());

  // --- 3. Separate connected vs disconnected --------------------------------
  const layoutableIds = new Set(layoutable.map(n => n.id));
  const relevantEdges = edges.filter(
    e => layoutableIds.has(e.source) && layoutableIds.has(e.target),
  );

  const connectedIds = new Set<string>();
  for (const edge of relevantEdges) {
    connectedIds.add(edge.source);
    connectedIds.add(edge.target);
  }

  const connectedNodes = layoutable.filter(n => connectedIds.has(n.id));
  const disconnectedNodes = layoutable.filter(n => !connectedIds.has(n.id));

  // --- 4. Build dagre graph with tier anchors --------------------------------
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'TB', ranksep: opts.rankSep, nodesep: opts.nodeSep });
  g.setDefaultEdgeLabel(() => ({}));

  // Virtual tier anchors — chain them to establish rank ordering
  const tierAnchors: string[] = [];
  const sortedTiers = Array.from(usedTiers).sort((a, b) => a - b);
  for (const tier of sortedTiers) {
    const anchorId = `__tier_${tier}__`;
    tierAnchors.push(anchorId);
    g.setNode(anchorId, { width: 1, height: 1 });
  }
  for (let i = 0; i < tierAnchors.length - 1; i++) {
    g.setEdge(tierAnchors[i], tierAnchors[i + 1], { weight: 100, minlen: 1 });
  }

  // Add connected nodes + pin to tier anchor (minlen: 1 ensures same-rank as anchor)
  for (const node of connectedNodes) {
    const dims = resolveNodeDimensions(node, C4_FALLBACK_WIDTH, C4_FALLBACK_HEIGHT);
    g.setNode(node.id, { width: dims.width, height: dims.height });

    const tier = nodeTier.get(node.id) ?? DEFAULT_TIER;
    const anchorId = `__tier_${tier}__`;
    if (g.hasNode(anchorId)) {
      g.setEdge(anchorId, node.id, { weight: 0, minlen: 1 });
    }
  }

  // Also add disconnected nodes to dagre so they get tier-aware positioning
  for (const node of disconnectedNodes) {
    const dims = resolveNodeDimensions(node, C4_FALLBACK_WIDTH, C4_FALLBACK_HEIGHT);
    g.setNode(node.id, { width: dims.width, height: dims.height });

    const tier = nodeTier.get(node.id) ?? DEFAULT_TIER;
    const anchorId = `__tier_${tier}__`;
    if (g.hasNode(anchorId)) {
      g.setEdge(anchorId, node.id, { weight: 0, minlen: 1 });
    }
  }

  // Add real edges
  for (const edge of relevantEdges) {
    g.setEdge(edge.source, edge.target, { weight: 1, minlen: 1 });
  }

  // --- 5. Run dagre --------------------------------------------------------
  dagre.layout(g);

  // --- 6. Extract positions (skip virtual anchors) --------------------------
  const virtualIds = new Set(tierAnchors);
  const positionedNodes: Node[] = [];

  for (const node of layoutable) {
    const dagreNode = g.node(node.id);
    if (!dagreNode) {
      // Shouldn't happen, but keep original position as safety net
      positionedNodes.push(node);
      continue;
    }
    const dims = resolveNodeDimensions(node, C4_FALLBACK_WIDTH, C4_FALLBACK_HEIGHT);
    positionedNodes.push({
      ...node,
      position: {
        x: Math.round(dagreNode.x - dims.width / 2),
        y: Math.round(dagreNode.y - dims.height / 2),
      },
    });
  }

  // --- 7. Merge with excluded nodes (keep original positions) ---------------
  const finalNodes = [...positionedNodes, ...excluded];

  // --- 8. Assign smart edge handles ----------------------------------------
  // Only assign handles for edges between layoutable nodes (not excluded group
  // children whose positions are relative to their parent). Force reassignment
  // since the layout just moved nodes, making any prior handles stale.
  const smartEdges = assignSmartHandles(positionedNodes, relevantEdges, true);

  // Merge smart edges back with edges that weren't layouted
  const smartEdgeMap = new Map(smartEdges.map(e => [e.id, e]));
  const mergedEdges = edges.map(e => smartEdgeMap.get(e.id) ?? e);

  return { nodes: finalNodes, edges: mergedEdges };
}

// ---------------------------------------------------------------------------
// Smart edge handle assignment
// ---------------------------------------------------------------------------

/**
 * Assign geometrically correct sourceHandle / targetHandle on each edge
 * based on the relative positions of source and target nodes.
 *
 * By default, only assigns handles when both are null/undefined (preserves
 * user-set handles). Pass `forceReassign = true` to recompute all handles
 * (used after layout moves nodes, making prior handles geometrically stale).
 */
export function assignSmartHandles(
  nodes: Node[],
  edges: Edge[],
  forceReassign = false,
): Edge[] {
  const nodeMap = new Map<string, { cx: number; cy: number; w: number; h: number }>();

  for (const node of nodes) {
    const w = node.measured?.width
      ?? (typeof node.width === 'number' ? node.width : null)
      ?? resolveNodeDimensions(node, C4_FALLBACK_WIDTH, C4_FALLBACK_HEIGHT).width;
    const h = node.measured?.height
      ?? (typeof node.height === 'number' ? node.height : null)
      ?? resolveNodeDimensions(node, C4_FALLBACK_WIDTH, C4_FALLBACK_HEIGHT).height;

    nodeMap.set(node.id, {
      cx: node.position.x + w / 2,
      cy: node.position.y + h / 2,
      w,
      h,
    });
  }

  return edges.map(edge => {
    // Preserve user-set handles unless forced reassignment (post-layout)
    if (!forceReassign && edge.sourceHandle && edge.targetHandle) return edge;

    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src || !tgt) return edge;

    const dx = tgt.cx - src.cx;
    const dy = tgt.cy - src.cy;

    let sourceHandle: string;
    let targetHandle: string;
    let edgeType: 'TB' | 'LR';

    if (Math.abs(dy) >= Math.abs(dx)) {
      // Predominantly vertical
      edgeType = 'TB';
      if (dy >= 0) {
        sourceHandle = 'bottom';
        targetHandle = 'top';
      } else {
        sourceHandle = 'top-source';
        targetHandle = 'bottom-target';
      }
    } else {
      // Predominantly horizontal
      edgeType = 'LR';
      if (dx >= 0) {
        sourceHandle = 'right';
        targetHandle = 'left';
      } else {
        sourceHandle = 'left-source';
        targetHandle = 'right-target';
      }
    }

    return {
      ...edge,
      sourceHandle,
      targetHandle,
      data: { ...edge.data, edgeType },
    };
  });
}
