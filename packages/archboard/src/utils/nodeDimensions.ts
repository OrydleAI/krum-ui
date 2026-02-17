import type { Node } from '@xyflow/react';
import {
  DEFAULT_NODE_WIDTH,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_GROUP_WIDTH,
  DEFAULT_GROUP_HEIGHT,
  DEFAULT_STICKY_NOTE_WIDTH,
  DEFAULT_STICKY_NOTE_HEIGHT,
} from '../constants/canvas';

export interface NodeDimensions {
  width: number;
  height: number;
}

/**
 * Gets the dimensions of a node based on its type and available measurements.
 * Handles sticky notes, groups, and regular workflow nodes with appropriate fallbacks.
 */
export function getNodeDimensions(node: Node): NodeDimensions {
  if (node.type === 'sticky-note') {
    const data = node.data as Record<string, unknown>;
    return {
      width: (data?.width as number) || DEFAULT_STICKY_NOTE_WIDTH,
      height: (data?.height as number) || DEFAULT_STICKY_NOTE_HEIGHT,
    };
  }

  if (node.type === 'group') {
    return {
      width: (node.style?.width as number) || DEFAULT_GROUP_WIDTH,
      height: (node.style?.height as number) || DEFAULT_GROUP_HEIGHT,
    };
  }

  // For regular nodes, prefer measured dimensions, then explicit props, then style, then defaults
  return {
    width: node.measured?.width || node.width || (node.style?.width as number) || DEFAULT_NODE_WIDTH,
    height: node.measured?.height || node.height || (node.style?.height as number) || DEFAULT_NODE_HEIGHT,
  };
}

/**
 * Gets the dimensions of a group node specifically.
 * Provides clearer semantics when working with groups.
 */
export function getGroupDimensions(node: Node): NodeDimensions {
  return {
    width: (node.style?.width as number) || DEFAULT_GROUP_WIDTH,
    height: (node.style?.height as number) || DEFAULT_GROUP_HEIGHT,
  };
}

/**
 * Calculates the center point of a node given its position and dimensions.
 */
export function getNodeCenter(node: Node): { x: number; y: number } {
  const { width, height } = getNodeDimensions(node);
  return {
    x: node.position.x + width / 2,
    y: node.position.y + height / 2,
  };
}

/**
 * Calculates the bounding box of a node (absolute coordinates).
 */
export function getNodeBounds(node: Node): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const { width, height } = getNodeDimensions(node);
  return {
    left: node.position.x,
    top: node.position.y,
    right: node.position.x + width,
    bottom: node.position.y + height,
  };
}

/**
 * Checks if a point is within a node's bounds.
 */
export function isPointInNode(
  point: { x: number; y: number },
  node: Node
): boolean {
  const bounds = getNodeBounds(node);
  return (
    point.x >= bounds.left &&
    point.x <= bounds.right &&
    point.y >= bounds.top &&
    point.y <= bounds.bottom
  );
}

/**
 * Checks if a node's center is within another node's bounds.
 * Useful for determining if a node is inside a group.
 */
export function isNodeCenterInBounds(
  node: Node,
  containerNode: Node
): boolean {
  const center = getNodeCenter(node);
  return isPointInNode(center, containerNode);
}
