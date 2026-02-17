/**
 * Node-related helper functions
 * Pure functions for node operations
 */
import type { Node, Position } from './types';
import type { AppNode } from '../../../types/workflow';
import { DEFAULT_STICKY_NOTE_COLOR } from '../../../constants/colors';
import { snapToGrid } from '../../../utils/grid';

/**
 * Check if a node is a group node
 * @param node - Node to check
 * @returns true if the node is a group
 */
export function isGroupNode(node: Node): boolean {
  return node.type === 'group' || 
         (node.type === 'custom' && node.data?.originalType === 'group');
}

/**
 * Find all direct children of a group node
 * @param groupId - ID of the group node
 * @param nodes - Array of all nodes
 * @returns Array of direct child nodes
 */
export function getGroupChildren(groupId: string, nodes: Node[]): Node[] {
  return nodes.filter(n => n.parentId === groupId);
}

/**
 * Find all descendants of a group node (children, grandchildren, etc.)
 * @param groupId - ID of the group node
 * @param nodes - Array of all nodes
 * @returns Array of all descendant nodes
 */
export function getGroupDescendants(groupId: string, nodes: Node[]): Node[] {
  const directChildren = nodes.filter(n => n.parentId === groupId);
  const allDescendants: Node[] = [...directChildren];
  
  for (const child of directChildren) {
    allDescendants.push(...getGroupDescendants(child.id, nodes));
  }
  
  return allDescendants;
}

/**
 * Check if any selected node is a group with children
 * @param selectedNodeIds - Array of selected node IDs
 * @param nodes - Array of all nodes
 * @returns Object with found flag, groupId, and childCount (includes all descendants)
 */
export function findGroupWithChildren(
  selectedNodeIds: string[],
  nodes: Node[]
): { found: boolean; groupId: string | null; childCount: number } {
  const selectedNodes = nodes.filter(n => selectedNodeIds.includes(n.id));
  
  const groupWithChildren = selectedNodes.find(node => {
    if (!isGroupNode(node)) return false;
    const children = getGroupChildren(node.id, nodes);
    return children.length > 0;
  });
  
  if (groupWithChildren) {
    // Count all descendants, not just direct children
    const descendantCount = getGroupDescendants(groupWithChildren.id, nodes).length;
    return { found: true, groupId: groupWithChildren.id, childCount: descendantCount };
  }
  
  return { found: false, groupId: null, childCount: 0 };
}

/**
 * Create a sticky note node at the given position
 * @param position - Canvas position (will be snapped to grid)
 * @returns New sticky note node
 */
export function createStickyNote(position: Position): AppNode {
  return {
    id: `sticky-node-${Date.now()}`,
    type: 'sticky-note' as any,
    position: snapToGrid(position),
    data: {
      label: '',
      text: 'New sticky note',
      color: DEFAULT_STICKY_NOTE_COLOR,
      width: 200,
      height: 150,
    },
  };
}
