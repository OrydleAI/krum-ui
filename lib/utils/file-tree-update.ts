/**
 * File Tree Update Utilities
 * Helpers for updating file tree nodes immutably
 */

import { FileNode } from '@/lib/types/sandbox';

/**
 * Get parent folder path from a file/folder path
 */
export function getParentPath(path: string): string {
  const normalized = path.replace(/\/+$/, ''); // Remove trailing slashes
  const lastSlashIndex = normalized.lastIndexOf('/');
  
  if (lastSlashIndex === -1) {
    return ''; // Already at root
  }
  
  return normalized.substring(0, lastSlashIndex);
}

/**
 * Update children of a specific node by path (immutable)
 */
export function updateNodeChildren(
  tree: FileNode,
  targetPath: string,
  newChildren: FileNode[]
): FileNode {
  if (tree.path === targetPath) {
    return { ...tree, children: newChildren };
  }

  if (tree.children) {
    return {
      ...tree,
      children: tree.children.map((child) =>
        updateNodeChildren(child, targetPath, newChildren)
      ),
    };
  }

  return tree;
}

/**
 * Find a node by path in the tree
 */
export function findNodeByPath(
  tree: FileNode,
  targetPath: string
): FileNode | null {
  if (tree.path === targetPath) {
    return tree;
  }

  if (tree.children) {
    for (const child of tree.children) {
      const found = findNodeByPath(child, targetPath);
      if (found) return found;
    }
  }

  return null;
}

/**
 * Check if a node exists in the tree
 */
export function nodeExists(tree: FileNode, targetPath: string): boolean {
  return findNodeByPath(tree, targetPath) !== null;
}
