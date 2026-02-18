import type { Node } from '@xyflow/react';
import {
  DEFAULT_GROUP_HEIGHT,
  DEFAULT_GROUP_WIDTH,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_NODE_WIDTH,
  DEFAULT_STICKY_NOTE_HEIGHT,
  DEFAULT_STICKY_NOTE_WIDTH,
} from '../../../constants/canvas';

/**
 * Sorts nodes so that parent nodes always appear before their children.
 * This is required by React Flow for proper rendering of parent-child relationships.
 */
export function sortNodesByHierarchy(nodes: Node[]): Node[] {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const sorted: Node[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();

  function visit(nodeId: string) {
    if (visited.has(nodeId)) return;
    if (visiting.has(nodeId)) {
      return;
    }

    visiting.add(nodeId);
    const node = nodeMap.get(nodeId);

    if (node && node.parentId) {
      visit(node.parentId);
    }

    visiting.delete(nodeId);
    visited.add(nodeId);

    if (node) {
      sorted.push(node);
    }
  }

  for (const node of nodes) {
    visit(node.id);
  }

  return sorted;
}

export function getAbsolutePosition(
  node: Node,
  nodes: Node[],
  _visited = new Set<string>(),
): { x: number; y: number } {
  // Cycle guard — if we've already seen this node while walking up the chain,
  // treat it as a root to avoid infinite recursion from corrupt parentId data.
  if (_visited.has(node.id)) {
    return { x: node.position.x, y: node.position.y };
  }
  _visited.add(node.id);

  if (!node.parentId) {
    return { x: node.position.x, y: node.position.y };
  }

  const parentNode = nodes.find((n) => n.id === node.parentId);
  if (!parentNode) {
    return { x: node.position.x, y: node.position.y };
  }

  const parentAbsolute = getAbsolutePosition(parentNode, nodes, _visited);
  return {
    x: parentAbsolute.x + node.position.x,
    y: parentAbsolute.y + node.position.y,
  };
}

export function getNodeSize(node: Node): { width: number; height: number } {
  if (node.type === 'sticky-note') {
    const stickyData = node.data as Record<string, unknown>;
    return {
      width: (stickyData?.width as number) || DEFAULT_STICKY_NOTE_WIDTH,
      height: (stickyData?.height as number) || DEFAULT_STICKY_NOTE_HEIGHT,
    };
  }

  if (node.type === 'group' || (node.type === 'custom' && node.data?.originalType === 'group')) {
    return {
      width: (node.style?.width as number) || DEFAULT_GROUP_WIDTH,
      height: (node.style?.height as number) || DEFAULT_GROUP_HEIGHT,
    };
  }

  return {
    width: node.measured?.width || node.width || (node.style?.width as number) || DEFAULT_NODE_WIDTH,
    height: node.measured?.height || node.height || (node.style?.height as number) || DEFAULT_NODE_HEIGHT,
  };
}
