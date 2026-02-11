import dagre from 'dagre';
import { Position } from '@xyflow/react';
import type { Node, Edge } from '@xyflow/react';
import { getNodeType, mapLegacyTypeToCanonicalType } from './nodeRegistry';

const getParentId = (node: Node): string | null => {
  if (typeof node.parentId === 'string') {
    return node.parentId;
  }
  const data = node.data as { parentId?: string | null } | undefined;
  return typeof data?.parentId === 'string' ? data.parentId : null;
};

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

export interface LayoutOptions {
  direction: 'TB' | 'BT' | 'LR' | 'RL';
  nodeWidth: number;
  nodeHeight: number;
  rankSep: number;
  nodeSep: number;
}

export interface HierarchicalLayoutOptions {
  nodeWidth: number;
  nodeHeight: number;
  rankSep: number; // Vertical spacing between parent and children
  nodeSep: number; // Horizontal spacing between siblings
  margin: number; // Left/top margin for root nodes
  startY: number; // Starting Y position
  renderGroupBoxes?: boolean; // Whether to render bounding boxes
}

const defaultLayoutOptions: LayoutOptions = {
  direction: 'LR',
  nodeWidth: 172,
  nodeHeight: 36,
  rankSep: 150,
  nodeSep: 100,
};

const defaultHierarchicalOptions: HierarchicalLayoutOptions = {
  nodeWidth: 200,
  nodeHeight: 80,
  rankSep: 150,
  nodeSep: 100,
  margin: 50,
  startY: 50,
  renderGroupBoxes: false,
};

export function getLayoutedElements(
  nodes: Node[],
  edges: Edge[],
  options: Partial<LayoutOptions> = {}
): { nodes: Node[]; edges: Edge[] } {
  const opts = { ...defaultLayoutOptions, ...options };

  const getNodeDimensions = (node: Node): { width: number; height: number } => {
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
      width: nodeType?.preferredWidth || opts.nodeWidth,
      height: nodeType?.preferredHeight || opts.nodeHeight,
    };
  };
  
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: opts.direction,
    ranksep: opts.rankSep,
    nodesep: opts.nodeSep,
  });

  nodes.forEach((node) => {
    const { width, height } = getNodeDimensions(node);
    dagreGraph.setNode(node.id, {
      width,
      height,
    });
  });

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  const layoutedNodes = nodes.map((node) => {
    const nodeWithPosition = dagreGraph.node(node.id);
    const { width, height } = getNodeDimensions(node);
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

  // Get all edges connected to selected nodes
  const selectedNodeIds = new Set(selectedNodes.map(n => n.id));
  const relevantEdges = edges.filter(edge => 
    selectedNodeIds.has(edge.source) || selectedNodeIds.has(edge.target)
  );

  // Get all nodes that are connected to selected nodes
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

/**
 * Hierarchical layout for C4 architecture diagrams
 * Places parent nodes above their children in a tree-like structure
 */
export function getHierarchicalLayout(
  nodes: Node[],
  edges: Edge[],
  options: Partial<HierarchicalLayoutOptions> = {}
): { nodes: Node[]; edges: Edge[] } {
  const opts = { ...defaultHierarchicalOptions, ...options };
  
  // Create a map of nodes for quick lookup
  const nodeMap = new Map(nodes.map(n => [n.id, { ...n }]));
  
  // Find root nodes (nodes without parentId or with null parentId)
  const roots = nodes.filter(n => !getParentId(n));
  
  // Helper: Get node dimensions from measured size or registry
  const getNodeDimensions = (node: Node): { width: number; height: number } => {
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
    const width = nodeType?.preferredWidth || opts.nodeWidth;
    const height = nodeType?.preferredHeight || opts.nodeHeight;
    return { width, height };
  };
  
  // Helper: Get visible children of a node
  const getVisibleChildren = (nodeId: string): Node[] =>
    nodes.filter(n => {
      const data = n.data as { visible?: boolean } | undefined;
      return getParentId(n) === nodeId && data?.visible !== false;
    });
  
  // Recursively compute subtree width for each node
  const computeSubtreeWidth = (nodeId: string): number => {
    const node = nodeMap.get(nodeId);
    if (!node) return opts.nodeWidth;
    
    const children = getVisibleChildren(nodeId);
    const dims = getNodeDimensions(node);
    
    if (children.length === 0) {
      // Leaf node
      (node as Node & { _subtreeWidth?: number })._subtreeWidth = dims.width;
      return dims.width;
    }
    
    // Compute children widths
    const childWidths = children.map(child => computeSubtreeWidth(child.id));
    const totalChildWidth = childWidths.reduce((a, b) => a + b, 0);
    const childGaps = (children.length - 1) * opts.nodeSep;
    const subtreeWidth = Math.max(dims.width, totalChildWidth + childGaps);
    
    (node as Node & { _subtreeWidth?: number })._subtreeWidth = subtreeWidth;
    return subtreeWidth;
  };
  
  // Compute widths for all roots
  roots.forEach(root => computeSubtreeWidth(root.id));
  
  // Recursively position nodes
  const placeNode = (nodeId: string, xStart: number, y: number): void => {
    const node = nodeMap.get(nodeId);
    if (!node) return;
    
    const subtreeWidth = (node as Node & { _subtreeWidth?: number })._subtreeWidth || opts.nodeWidth;
    const dims = getNodeDimensions(node);
    const children = getVisibleChildren(nodeId);
    
    // Center this node horizontally in its subtree
    const nodeX = Math.round(xStart + (subtreeWidth - dims.width) / 2);
    node.position = { x: nodeX, y };
    
    // Position children below this node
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
  
  // Position all root nodes
  let cursorX = opts.margin;
  roots.forEach(root => {
    const subtreeWidth = (nodeMap.get(root.id) as Node & { _subtreeWidth?: number })?._subtreeWidth || opts.nodeWidth;
    placeNode(root.id, cursorX, opts.startY);
    cursorX += subtreeWidth + opts.nodeSep;
  });
  
  // Update source/target positions for hierarchical flow
  const layoutedNodes = Array.from(nodeMap.values()).map(node => ({
    ...node,
    targetPosition: Position.Top,
    sourcePosition: Position.Bottom,
  }));
  
  return { nodes: layoutedNodes, edges };
}

/**
 * Layout only a subtree starting from a given root node
 * Useful for incremental updates when expanding/collapsing nodes
 */
export function autoLayoutSubtree(
  rootId: string,
  nodes: Node[],
  edges: Edge[],
  options: Partial<HierarchicalLayoutOptions> = {}
): Node[] {
  // Find the root node
  const rootNode = nodes.find(n => n.id === rootId);
  if (!rootNode) return nodes;
  
  // Get all descendants of this root
  const getParentId = (node: Node): string | null => {
    if (typeof node.parentId === 'string') {
      return node.parentId;
    }
    const data = node.data as { parentId?: string | null } | undefined;
    return typeof data?.parentId === 'string' ? data.parentId : null;
  };

  const getDescendants = (nodeId: string): Set<string> => {
    const descendants = new Set<string>([nodeId]);
    const children = nodes.filter(n => getParentId(n) === nodeId);
    
    children.forEach(child => {
      const childDescendants = getDescendants(child.id);
      childDescendants.forEach(id => descendants.add(id));
    });
    
    return descendants;
  };
  
  const descendantIds = getDescendants(rootId);
  const subtreeNodes = nodes.filter(n => descendantIds.has(n.id));
  const otherNodes = nodes.filter(n => !descendantIds.has(n.id));
  
  // Layout the subtree
  const { nodes: layoutedSubtree } = getHierarchicalLayout(subtreeNodes, edges, {
    ...options,
    margin: rootNode.position.x,
    startY: rootNode.position.y,
  });
  
  // Merge back with other nodes
  return [...otherNodes, ...layoutedSubtree];
}
