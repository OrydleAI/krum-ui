/**
 * File Tree Structural Sharing Merge
 *
 * When doing background reloads, instead of replacing the entire tree and
 * re-rendering every FileTreeNode, we walk the old and new trees together and
 * reuse old object references wherever the content has not changed.
 *
 * This enables React.memo on FileTreeNode to bail out for unchanged subtrees,
 * making background reloads essentially free in the React render cycle.
 */

import { FileNode } from '@/lib/types/sandbox';

/**
 * Merge a freshly-fetched tree into the currently-rendered tree, preserving
 * object references for unchanged nodes so React.memo can skip re-renders.
 *
 * Rules:
 * - File nodes: same reference if path, name, and size all match.
 * - Folder nodes: merge children recursively; same reference if every child
 *   reference is unchanged AND the child count is the same.
 * - Brand-new or moved nodes always use the new reference.
 */
export function mergeFileTrees(oldTree: FileNode, newTree: FileNode): FileNode {
  return mergeNode(oldTree, newTree);
}

function mergeNode(old: FileNode | undefined, next: FileNode): FileNode {
  // No old node at this path (or path mismatch) → brand new, use as-is
  if (!old || old.path !== next.path || old.type !== next.type) {
    return next;
  }

  // File node: identity is path + name + size
  if (next.type === 'file') {
    return old.name === next.name && old.size === next.size ? old : next;
  }

  // Folder node: recursively merge children
  const nextChildren = next.children ?? [];
  const oldChildren = old.children ?? [];

  // KEY FIX: if the new tree has no children for this folder but the old tree
  // does, the API just didn't recurse into it (shallow fetch) — it does NOT
  // mean the folder became empty. Preserve the old subtree entirely so
  // user-expanded folders don't collapse on every reload.
  if (nextChildren.length === 0 && oldChildren.length > 0) {
    return old;
  }

  // Build lookup from path → old child node  (O(n) map, not O(n²) find)
  const oldChildMap = new Map<string, FileNode>(oldChildren.map(c => [c.path, c]));

  const mergedChildren = nextChildren.map(child =>
    mergeNode(oldChildMap.get(child.path), child)
  );

  // If every merged child is the exact same reference as before (same order,
  // same count), the folder itself is unchanged — return the old reference.
  const unchanged =
    mergedChildren.length === oldChildren.length &&
    mergedChildren.every((c, i) => c === oldChildren[i]);

  if (unchanged) return old;

  return { ...next, children: mergedChildren };
}
