/**
 * File Tree Prefetch Utilities
 * Background prefetching of folders and file contents
 */

import { FileNode } from '@/lib/types/sandbox';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { isHeavyDirectory, shouldPrefetchFile, PREFETCH_CONFIG } from '@/lib/constants/file-tree';

/**
 * Run `fn` for each item in `items` with at most `limit` concurrent executions.
 * Unlike sequential batching (await batch 1, then await batch 2...), this keeps
 * `limit` workers running simultaneously, pulling from a shared queue.
 * Total time ≈ max(individual item latency) rather than sum(batch latencies).
 */
async function withConcurrency<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  const queue = [...items];
  const worker = async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (item !== undefined) {
        await fn(item).catch(() => {}); // silent fail per item
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
}

/**
 * Prefetch direct subfolders in the background.
 * Skips heavy directories to avoid unnecessary API calls.
 * Runs up to MAX_CONCURRENT_PREFETCH fetches simultaneously (worker pool,
 * not sequential batches).
 */
export async function prefetchSubfolders(sandboxId: string, children: FileNode[] | undefined) {
  if (!children || children.length === 0) return;

  const { inFlightByPath, setInFlight, updateNodeChildren } = useFileSystemStore.getState();

  const foldersToPreload = children.filter(
    child =>
      child.type === 'folder' &&
      !isHeavyDirectory(child.name) &&
      !child.children?.length &&       // skip already-populated folders
      !inFlightByPath.has(child.path)  // skip in-flight
  );

  const MAX_CONCURRENT_PREFETCH = 5;

  await withConcurrency(foldersToPreload, MAX_CONCURRENT_PREFETCH, async (folder) => {
    // Re-check in-flight inside worker (another worker may have started it)
    if (inFlightByPath.has(folder.path)) return;

    try {
      setInFlight(folder.path, true);

      const response = await fetch(
        `/api/sandbox/${sandboxId}/files/tree?path=${encodeURIComponent(folder.path)}`
      );

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.tree) {
          updateNodeChildren(sandboxId, folder.path, data.tree);
          // Recursively prefetch file contents for this folder
          prefetchFileContents(sandboxId, data.tree);
        }
      }
    } finally {
      setInFlight(folder.path, false);
    }
  });
}

/**
 * Prefetch file contents for small text/code files.
 * Runs up to MAX_CONCURRENT_FILE_PREFETCH fetches simultaneously.
 */
export async function prefetchFileContents(sandboxId: string, children: FileNode[] | undefined) {
  if (!children || children.length === 0) return;

  const { inFlightFilesByPath, setFileInFlight, openFiles, setFileContent } = useFileSystemStore.getState();

  const filesToPrefetch = children
    .filter(child =>
      child.type === 'file' &&
      shouldPrefetchFile(child.name, child.size) &&
      !openFiles.has(child.path) &&
      !inFlightFilesByPath.has(child.path)
    )
    .slice(0, PREFETCH_CONFIG.MAX_FILES_PER_FOLDER);

  if (filesToPrefetch.length === 0) return;

  const MAX_CONCURRENT_FILE_PREFETCH = 4;

  await withConcurrency(filesToPrefetch, MAX_CONCURRENT_FILE_PREFETCH, async (file) => {
    try {
      setFileInFlight(file.path, true);

      const response = await fetch(
        `/api/sandbox/${sandboxId}/files/read?path=${encodeURIComponent(file.path)}`
      );

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setFileContent(file.path, {
            path: file.path,
            content: data.content,
            fileType: data.fileType,
            language: data.language,
            size: data.size,
          });
        }
      }
    } finally {
      setFileInFlight(file.path, false);
    }
  });
}
