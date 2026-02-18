/**
 * useFileTree Hook
 * Custom hook for fetching and managing file trees from sandboxes
 */

import { useState, useEffect, useCallback } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { getCachedFileTree, fileTreeCache } from '@/lib/utils/file-tree-cache';
import { buildFileTreeArray } from '@/lib/utils/file-tree';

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
   * Fetch file tree from API (core logic)
   */
  const fetchFromApi = useCallback(async (): Promise<FileNode> => {
    // Fetch from API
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

    // Store work_dir in localStorage for reference (agents use this path)
    if (data.workDir) {
      localStorage.setItem(`sandbox_workdir_${sandboxId}`, data.workDir);
    }

    // Build hierarchical tree from flat list (as array of root-level nodes)
    const fileTreeArray = buildFileTreeArray(data.tree, data.workDir || data.basePath);
    
    // Wrap in a virtual root for cache storage
    const fileTree: FileNode = {
      name: 'root',
      path: data.workDir || data.basePath,
      type: 'folder',
      children: fileTreeArray,
      isExpanded: true,
    };
    
    // Update cache
    fileTreeCache.set(sandboxId, basePath, fileTree);
    
    return fileTree;
  }, [sandboxId, basePath]);

  /**
   * Standard fetch with loading states
   */
  const fetchFileTree = useCallback(async (forceRefresh: boolean = false) => {
    setIsLoading(true);
    setLoadingTree(true);
    setError(null);
    setTreeError(null);

    try {
      const fileTree = forceRefresh
        ? await (async () => {
            fileTreeCache.invalidate(sandboxId, basePath);
            const freshTree = await fetchFromApi();
            fileTreeCache.set(sandboxId, basePath, freshTree);
            return freshTree;
          })()
        : await getCachedFileTree(sandboxId, basePath, fetchFromApi);

      // Update store
      setFileTree(sandboxId, fileTree);
      
      // Prefetch root-level subfolders after initial load
      if (fileTree.children && fileTree.children.length > 0) {
        // Import prefetch function dynamically to avoid circular deps
        import('@/lib/utils/file-tree-prefetch').then(({ prefetchSubfolders }) => {
          prefetchSubfolders(sandboxId, fileTree.children);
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
  }, [sandboxId, basePath, setFileTree, setLoadingTree, setTreeError, fetchFromApi]);

  /**
   * Silent refetch - no loading state changes (for background refresh)
   */
  const silentRefetch = useCallback(async () => {
    try {
      fileTreeCache.invalidate(sandboxId, basePath);
      const fileTree = await fetchFromApi();
      fileTreeCache.set(sandboxId, basePath, fileTree);
      
      // Update store silently (no loading state)
      setFileTreeSilently(sandboxId, fileTree);
    } catch (err) {
      // Silent fail for background refresh
    }
  }, [sandboxId, basePath, fetchFromApi, setFileTreeSilently]);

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
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const { openFiles, setFileContent, setLoadingFile, setFileError } = useFileSystemStore();
  
  const fileContent = filePath ? openFiles.get(filePath) : null;

  const fetchFileContent = useCallback(async () => {
    if (!filePath) return;

    setIsLoading(true);
    setLoadingFile(true);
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
      setIsLoading(false);
      setLoadingFile(false);
    }
  }, [sandboxId, filePath, setFileContent, setLoadingFile, setFileError]);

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
