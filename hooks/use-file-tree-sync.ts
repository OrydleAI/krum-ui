/**
 * useFileTreeSync Hook
 * Handles optimistic file tree updates when AI tools modify sandbox files
 * 
 * Features:
 * - Instant UI updates from tool call data
 * - Parent-folder refresh strategy (not full tree)
 * - Silent background validation with debounce
 * - No loading spinners on refresh
 */

import { useEffect, useCallback, useRef } from 'react';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { ToolCall } from '@/lib/types/agent-state';
import {
  isFileOperationTool,
  parseFileOperation,
  applyOptimisticAdd,
  applyOptimisticDelete,
  FileOperation,
} from '@/lib/utils/file-tree-sync';
import { getParentPath } from '@/lib/utils/file-tree-update';

interface UseFileTreeSyncOptions {
  sandboxId: string;
  basePath?: string;
  enabled?: boolean;
  debounceMs?: number;
}

interface UseFileTreeSyncReturn {
  /** Queue a file operation for optimistic update */
  queueOperation: (operation: FileOperation) => void;
  /** Trigger silent parent-folder refresh */
  triggerSync: () => void;
  /** Refresh specific parent folder */
  refreshParentFolder: (filePath: string) => Promise<void>;
}

/**
 * Hook to sync file tree with AI tool operations
 */
export function useFileTreeSync({
  sandboxId,
  basePath = '',
  enabled = true,
  debounceMs = 300,
}: UseFileTreeSyncOptions): UseFileTreeSyncReturn {
  const { fileTrees, updateNodeChildren, setFileTreeSilently } = useFileSystemStore();
  
  // Refs for debouncing
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingOperationsRef = useRef<FileOperation[]>([]);
  const isSyncingRef = useRef<Set<string>>(new Set()); // Track in-flight refreshes by path

  /**
   * Apply optimistic update immediately
   */
  const applyOptimisticUpdate = useCallback((operation: FileOperation) => {
    const currentTree = fileTrees.get(sandboxId);
    if (!currentTree) {
      return;
    }

    let newTree = currentTree;
    
    if (operation.type === 'add') {
      newTree = applyOptimisticAdd(currentTree, operation.path, operation.nodeType);
    } else if (operation.type === 'delete') {
      newTree = applyOptimisticDelete(currentTree, operation.path);
    }

    // Update tree silently (no loading state)
    setFileTreeSilently(sandboxId, newTree);
  }, [sandboxId, fileTrees, setFileTreeSilently]);

  /**
   * Refresh a specific parent folder only (not the entire tree)
   */
  const refreshParentFolder = useCallback(async (filePath: string) => {
    const parentPath = getParentPath(filePath);
    
    // Avoid duplicate refreshes for the same path
    if (isSyncingRef.current.has(parentPath)) {
      return;
    }

    isSyncingRef.current.add(parentPath);

    try {
      // Fetch fresh children for parent folder
      const response = await fetch(
        `/api/sandbox/${sandboxId}/files/tree?path=${encodeURIComponent(parentPath)}`
      );

      if (!response.ok) {
        return;
      }

      const data = await response.json();
      
      if (!data.success || !data.tree) {
        return;
      }

      // Update only this folder's children
      updateNodeChildren(sandboxId, parentPath, data.tree);
    } catch (error) {
      // Silent fail for background sync
      console.error('Failed to refresh parent folder:', error);
    } finally {
      isSyncingRef.current.delete(parentPath);
    }
  }, [sandboxId, updateNodeChildren]);
  /**
   * Schedule a debounced background sync for all pending operations
   */
  const scheduleSyncDebounced = useCallback(() => {
    // Clear existing timeout
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    // Schedule new sync
    syncTimeoutRef.current = setTimeout(() => {
      // Get unique parent paths from pending operations
      const uniqueParentPaths = new Set(
        pendingOperationsRef.current.map(op => getParentPath(op.path))
      );

      // Refresh each unique parent folder
      for (const parentPath of uniqueParentPaths) {
        // Construct a file path for this parent (append dummy to get parent)
        refreshParentFolder(parentPath + '/dummy');
      }

      pendingOperationsRef.current = [];
    }, debounceMs);
  }, [refreshParentFolder, debounceMs]);

  /**
   * Queue a file operation
   */
  const queueOperation = useCallback((operation: FileOperation) => {
    if (!enabled) return;

    // Apply optimistic update immediately
    applyOptimisticUpdate(operation);
    
    // Queue for batch sync
    pendingOperationsRef.current.push(operation);
    
    // Schedule debounced background sync
    scheduleSyncDebounced();
  }, [enabled, applyOptimisticUpdate, scheduleSyncDebounced]);

  /**
   * Trigger immediate sync (bypasses debounce)
   */
  const triggerSync = useCallback(() => {
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    // Get unique parent paths from pending operations
    const uniqueParentPaths = new Set(
      pendingOperationsRef.current.map(op => getParentPath(op.path))
    );

    // Refresh each unique parent folder immediately
    for (const parentPath of uniqueParentPaths) {
      refreshParentFolder(parentPath + '/dummy');
    }

    pendingOperationsRef.current = [];
  }, [refreshParentFolder]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
      }
    };
  }, []);

  return {
    queueOperation,
    triggerSync,
    refreshParentFolder,
  };
}

/**
 * Process tool calls and extract file operations
 */
export function extractFileOperationsFromToolCalls(
  toolCalls: ToolCall[]
): FileOperation[] {
  const operations: FileOperation[] = [];

  for (const toolCall of toolCalls) {
    if (toolCall.status !== 'completed') continue;
    
    if (!isFileOperationTool(toolCall.name)) continue;

    const operation = parseFileOperation(toolCall.name, toolCall.args);
    if (operation) {
      operations.push(operation);
    }
  }

  return operations;
}

/**
 * Hook to watch tool calls and trigger file tree updates
 */
export function useFileTreeToolWatcher({
  sandboxId,
  toolCalls,
  enabled = true,
}: {
  sandboxId: string;
  toolCalls: ToolCall[];
  enabled?: boolean;
}) {
  const { queueOperation } = useFileTreeSync({ sandboxId, enabled });
  
  // Track which tool call IDs we've already processed
  const processedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled || !toolCalls.length) return;

    // Find newly completed file operation tool calls
    for (const toolCall of toolCalls) {
      // Skip if already processed
      if (processedIdsRef.current.has(toolCall.id)) continue;
      
      // Skip if not completed
      if (toolCall.status !== 'completed') continue;
      
      // Skip if not a file operation tool
      if (!isFileOperationTool(toolCall.name)) continue;

      // Parse the operation
      const operation = parseFileOperation(toolCall.name, toolCall.args);
      
      if (operation) {
        console.log('[FileTreeToolWatcher] Detected file operation:', operation);
        queueOperation(operation);
      }
      
      // Mark as processed
      processedIdsRef.current.add(toolCall.id);
    }
  }, [toolCalls, enabled, queueOperation]);
}
