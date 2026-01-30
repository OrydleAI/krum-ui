/**
 * useFileTreeSync Hook
 * Handles optimistic file tree updates when AI tools modify sandbox files
 * 
 * Features:
 * - Instant UI updates from tool call data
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
  treesMatch,
  FileOperation,
} from '@/lib/utils/file-tree-sync';
import { getCachedFileTree, fileTreeCache } from '@/lib/utils/file-tree-cache';
import { buildFileTree } from '@/lib/utils/file-tree';

interface UseFileTreeSyncOptions {
  sandboxId: string;
  basePath?: string;
  enabled?: boolean;
  debounceMs?: number;
}

interface UseFileTreeSyncReturn {
  /** Queue a file operation for optimistic update */
  queueOperation: (operation: FileOperation) => void;
  /** Trigger silent background sync */
  triggerSync: () => void;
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
  const { fileTrees, setFileTree, setFileTreeSilently } = useFileSystemStore();
  
  // Refs for debouncing
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingOperationsRef = useRef<FileOperation[]>([]);
  const isSyncingRef = useRef(false);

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
   * Perform silent background fetch and compare
   */
  const silentRefetch = useCallback(async () => {
    if (isSyncingRef.current || !sandboxId) {
      return;
    }

    isSyncingRef.current = true;

    try {
      // Invalidate cache first
      fileTreeCache.invalidate(sandboxId, basePath);

      // Fetch fresh tree from API
      const response = await fetch(
        `/api/sandbox/${sandboxId}/files/tree?path=${encodeURIComponent(basePath)}`
      );

      if (!response.ok) {
        return;
      }

      const data = await response.json();
      
      if (!data.success) {
        return;
      }

      // Build the new tree
      const freshTree = buildFileTree(data.tree, data.workDir || data.basePath);
      
      // Compare with current tree
      const currentTree = fileTrees.get(sandboxId);
      
      if (!treesMatch(currentTree || null, freshTree)) {
        // Trees don't match - update silently
        setFileTreeSilently(sandboxId, freshTree);
        
        // Update cache
        fileTreeCache.set(sandboxId, basePath, freshTree);
      }
    } catch (error) {
      // Silent fail for background sync
    } finally {
      isSyncingRef.current = false;
    }
  }, [sandboxId, basePath, fileTrees, setFileTreeSilently]);

  /**
   * Schedule a debounced background sync
   */
  const scheduleSyncDebounced = useCallback(() => {
    // Clear existing timeout
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    // Schedule new sync
    syncTimeoutRef.current = setTimeout(() => {
      silentRefetch();
      pendingOperationsRef.current = [];
    }, debounceMs);
  }, [silentRefetch, debounceMs]);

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
    silentRefetch();
  }, [silentRefetch]);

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
