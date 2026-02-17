import type { Node } from '@xyflow/react';
import type { TerminalSystemNodeData } from '../components/WorkflowCanvas/TerminalSystemNode';

/**
 * Creates a new terminal system node with default values
 */
export function createTerminalNode(
  id: string,
  position: { x: number; y: number },
  data: Partial<TerminalSystemNodeData> = {}
): Node<TerminalSystemNodeData> {
  return {
    id,
    type: 'terminal-system',
    position,
    draggable: true,
    data: {
      label: data.label ?? '1',
      title: data.title ?? 'System',
      subtitle: data.subtitle ?? 'System',
      width: data.width ?? 240,
      height: data.height ?? 120,
      ...data,
    },
  };
}

/**
 * Validates node dimensions
 */
export function validateNodeDimensions(
  width: number,
  height: number,
  minWidth: number = 180,
  minHeight: number = 100
): { width: number; height: number } {
  return {
    width: Math.max(minWidth, width),
    height: Math.max(minHeight, height),
  };
}

/**
 * Updates node data while preserving existing properties
 */
export function updateNodeData<T extends TerminalSystemNodeData>(
  nodeData: T,
  updates: Partial<T>
): T {
  return {
    ...nodeData,
    ...updates,
  };
}

/**
 * Clones a node with optional overrides
 */
export function cloneNode(
  node: Node<TerminalSystemNodeData>,
  overrides: Partial<Node<TerminalSystemNodeData>> = {}
): Node<TerminalSystemNodeData> {
  return {
    ...node,
    id: `${node.id}-clone-${Date.now()}`,
    position: {
      x: node.position.x + 50,
      y: node.position.y + 50,
    },
    ...overrides,
    data: {
      ...node.data,
      ...overrides.data,
    },
  };
}

/**
 * Gets the bounding box of multiple nodes
 */
export function getNodesBoundingBox(nodes: Node[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
} {
  if (nodes.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  nodes.forEach((node) => {
    const width = (node.width || 240) as number;
    const height = (node.height || 120) as number;
    minX = Math.min(minX, node.position.x);
    minY = Math.min(minY, node.position.y);
    maxX = Math.max(maxX, node.position.x + width);
    maxY = Math.max(maxY, node.position.y + height);
  });

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}
