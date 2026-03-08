/**
 * useFileTree Hook
 * Custom hook for fetching and managing file trees from sandboxes
 */

import { useState, useEffect, useCallback } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { getCachedFileTree, fileTreeCache } from '@/lib/utils/file-tree-cache';
import { buildFileTreeArray } from '@/lib/utils/file-tree';
import { mergeFileTrees } from '@/lib/utils/file-tree-merge';

interface UseFileTreeOptions {
  sandboxId: string;
  basePath?: string;
  autoLoad?: boolean;
}

interface UseFileTreeReturn {
  tree: FileNode | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  silentRefetch: () => Promise<void>; // Refetch without loading state
  invalidate: () => void;
}

export function useFileTree({
  sandboxId,
  basePath = '',
  autoLoad = true,
}: UseFileTreeOptions): UseFileTreeReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const { 
    fileTrees, 
    setFileTree,
    setFileTreeSilently,
    setLoadingTree, 
    setTreeError 
  } = useFileSystemStore();
  
  const tree = fileTrees.get(sandboxId) || null;

  /**
   * Fetch full file tree in one shot via find (primary path).
   * Returns a virtual-root FileNode identical in shape to fetchViaApi output.
   */
  const fetchViaFullTree = useCallback(async (): Promise<FileNode> => {
    const response = await fetch(`/api/sandbox/${sandboxId}/files/tree/full`);

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Failed to fetch full file tree');
    }

    const data = await response.json();

    if (!data.success) {
      throw new Error(data.error || 'Failed to fetch full file tree');
    }

    const workDir: string = data.work_dir || '/home/krum';

    // Store work_dir for agents
    localStorage.setItem(`sandbox_workdir_${sandboxId}`, workDir);

    // entries is a flat list — reuse existing buildFileTreeArray
    const fileTreeArray = buildFileTreeArray(data.entries, workDir);

    const fileTree: FileNode = {
      name: 'root',
      path: workDir,
      type: 'folder',
      children: fileTreeArray,
      isExpanded: true,
    };

    fileTreeCache.set(sandboxId, basePath, fileTree);
    return fileTree;
  }, [sandboxId, basePath]);

  /**
   * Fetch file tree from the per-folder API (fallback path).
   */
  const fetchViaApi = useCallback(async (): Promise<FileNode> => {
    const response = await fetch(
      `/api/sandbox/${sandboxId}/files/tree?path=${encodeURIComponent(basePath)}`
    );

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || 'Failed to fetch file tree');
    }

    const data = await response.json();
    
    if (!data.success) {
      throw new Error(data.error || 'Failed to fetch file tree');
    }

    if (data.workDir) {
      localStorage.setItem(`sandbox_workdir_${sandboxId}`, data.workDir);
    }

    const fileTreeArray = buildFileTreeArray(data.tree, data.workDir || data.basePath);
    
    const fileTree: FileNode = {
      name: 'root',
      path: data.workDir || data.basePath,
      type: 'folder',
      children: fileTreeArray,
      isExpanded: true,
    };
    
    fileTreeCache.set(sandboxId, basePath, fileTree);
    return fileTree;
  }, [sandboxId, basePath]);

  /**
   * Try full-tree find first; on any error fall back to per-folder API.
   * Returns { tree, fromFullTree } so callers know which path was used.
   */
  const fetchWithFallback = useCallback(async (): Promise<{
    tree: FileNode;
    fromFullTree: boolean;
  }> => {
    try {
      const result = await fetchViaFullTree();
      return { tree: result, fromFullTree: true };
    } catch {
      // Silent fall back to per-folder API
      const result = await fetchViaApi();
      return { tree: result, fromFullTree: false };
    }
  }, [fetchViaFullTree, fetchViaApi]);

  /**
   * Standard fetch with loading states
   */
  const fetchFileTree = useCallback(async (forceRefresh: boolean = false) => {
    setIsLoading(true);
    setLoadingTree(true);
    setError(null);
    setTreeError(null);

    try {
      let fileTree: FileNode;
      let fromFullTree = false;

      if (forceRefresh) {
        fileTreeCache.invalidate(sandboxId, basePath);
        const result = await fetchWithFallback();
        fileTree = result.tree;
        fromFullTree = result.fromFullTree;
        fileTreeCache.set(sandboxId, basePath, fileTree);
      } else {
        // Check cache first; on miss use fetchWithFallback
        const cached = await getCachedFileTree(sandboxId, basePath, async () => {
          const result = await fetchWithFallback();
          fromFullTree = result.fromFullTree;
          return result.tree;
        });
        fileTree = cached;
      }

      setFileTree(sandboxId, fileTree);
      
      // Prefetch files regardless of whether it's from fullTree or shallow API
      if (fileTree.children && fileTree.children.length > 0) {
        import('@/lib/utils/file-tree-prefetch').then(({ prefetchSubfolders, prefetchFileContents }) => {
          if (!fromFullTree) {
            // Shallow API: prefetch subfolders which then recursively prefetches files
            prefetchSubfolders(sandboxId, fileTree.children);
          } else {
            // Full tree API: all folders already populated, just prefetch root files
            prefetchFileContents(sandboxId, fileTree.children);
          }
        });
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load file tree';
      setError(errorMessage);
      setTreeError(errorMessage);
    } finally {
      setIsLoading(false);
      setLoadingTree(false);
    }
  }, [sandboxId, basePath, setFileTree, setLoadingTree, setTreeError, fetchWithFallback]);

  /**
   * Silent refetch — spins the refresh icon but no skeleton.
   * Uses structural sharing merge so React only re-renders changed nodes.
   */
  const silentRefetch = useCallback(async () => {
    setIsLoading(true);
    try {
      fileTreeCache.invalidate(sandboxId, basePath);
      const { tree: freshTree } = await fetchWithFallback();
      fileTreeCache.set(sandboxId, basePath, freshTree);

      const currentTree = useFileSystemStore.getState().fileTrees.get(sandboxId);
      const mergedTree = currentTree ? mergeFileTrees(currentTree, freshTree) : freshTree;

      setFileTreeSilently(sandboxId, mergedTree);
    } catch {
      // Silent fail for background refresh
    } finally {
      setIsLoading(false);
    }
  }, [sandboxId, basePath, fetchWithFallback, setFileTreeSilently]);

  const invalidate = useCallback(() => {
    fileTreeCache.invalidate(sandboxId, basePath);
  }, [sandboxId, basePath]);

  // Auto-load on mount
  useEffect(() => {
    if (autoLoad && sandboxId) {
      fetchFileTree(false);
    }
  }, [autoLoad, sandboxId, fetchFileTree]);

  return {
    tree,
    isLoading,
    error,
    refetch: () => fetchFileTree(true),
    silentRefetch,
    invalidate,
  };
}

/**
 * useFileContent Hook
 * Custom hook for fetching file content
 */
interface UseFileContentOptions {
  sandboxId: string;
  filePath: string | null;
  autoLoad?: boolean;
}

interface UseFileContentReturn {
  content: string | null;
  fileType: 'code' | 'text' | 'markdown' | 'binary' | null;
  language: string | null;
  size: number | null;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export function useFileContent({
  sandboxId,
  filePath,
  autoLoad = true,
}: UseFileContentOptions): UseFileContentReturn {
  const [error, setError] = useState<string | null>(null);
  
  const { openFiles, setFileContent, setFileError, inFlightFilesByPath, setFileInFlight } = useFileSystemStore();
  
  const fileContent = filePath ? openFiles.get(filePath) : null;
  const isLoading = filePath ? (inFlightFilesByPath.get(filePath) || false) : false;

  const fetchFileContent = useCallback(async () => {
    if (!filePath) return;

    setFileInFlight(filePath, true);
    setError(null);
    setFileError(null);

    try {
      const response = await fetch(
        `/api/sandbox/${sandboxId}/files/read?path=${encodeURIComponent(filePath)}`
      );

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to read file');
      }

      const data = await response.json();
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to read file');
      }

      // Store in state
      setFileContent(filePath, {
        path: filePath,
        content: data.content,
        fileType: data.fileType,
        language: data.language,
        size: data.size,
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load file';
      setError(errorMessage);
      setFileError(errorMessage);
      console.error('Error reading file:', err);
    } finally {
      setFileInFlight(filePath, false);
    }
  }, [sandboxId, filePath, setFileContent, setFileInFlight, setFileError]);

  // Auto-load when file path changes
  useEffect(() => {
    if (autoLoad && filePath && !fileContent) {
      fetchFileContent();
    }
  }, [autoLoad, filePath, fileContent, fetchFileContent]);

  return {
    content: fileContent?.content || null,
    fileType: fileContent?.fileType || null,
    language: fileContent?.language || null,
    size: fileContent?.size || null,
    isLoading,
    error,
    refetch: fetchFileContent,
  };
}
