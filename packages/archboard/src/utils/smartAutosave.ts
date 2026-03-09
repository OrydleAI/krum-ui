import { useCallback, useEffect, useRef } from 'react';
import type { WorkflowJSON } from '../types/workflow';

// Local storage key for draft changes
const LOCAL_STORAGE_KEY = 'workflow_draft';

function getDrafts(): Record<string, WorkflowJSON & { timestamp: number }> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function setDrafts(drafts: Record<string, unknown>): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(drafts));
  } catch (error) {
    console.warn('Failed to save drafts:', error);
  }
}

export function saveDraftLocally(projectId: string, workflow: WorkflowJSON): void {
  const drafts = getDrafts();
  drafts[projectId] = { ...workflow, timestamp: Date.now() };
  setDrafts(drafts);
}

export function loadDraftLocally(projectId: string): WorkflowJSON | null {
  return getDrafts()[projectId] || null;
}

export function clearDraftLocally(projectId: string): void {
  const drafts = getDrafts();
  delete drafts[projectId];
  setDrafts(drafts);
}

export interface SmartAutosaveOptions {
  projectId: string;
  onSave: (workflow: WorkflowJSON) => Promise<void>;
  debounceMs: number;
  snapshotIntervalMs: number;
  enabled: boolean;
}

export function useSmartAutosave(
  exportWorkflow: () => WorkflowJSON,
  isDirty: boolean,
  options: SmartAutosaveOptions
) {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastSaveRef = useRef<string>('');
  const lastSnapshotRef = useRef<number>(Date.now());
  const pendingChangesRef = useRef<boolean>(false);
  const currentProjectIdRef = useRef<string>(options.projectId);

  // Update projectId ref when it changes
  useEffect(() => {
    // If projectId changed, clear any pending saves for the old project
    if (currentProjectIdRef.current !== options.projectId) {
      // Clear pending timeout
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = undefined;
      }

      // Reset pending changes
      pendingChangesRef.current = false;
      lastSaveRef.current = '';

      // Update to new projectId
      currentProjectIdRef.current = options.projectId;
    }
  }, [options.projectId]);

  const performSave = useCallback(async () => {
    // ⚠️ CRITICAL: Verify projectId hasn't changed during the debounce
    if (currentProjectIdRef.current !== options.projectId) {
      console.warn('⚠️ Autosave cancelled: projectId changed during debounce', {
        expected: currentProjectIdRef.current,
        actual: options.projectId,
      });
      return;
    }

    if (!options.enabled || !pendingChangesRef.current) return;

    try {
      const workflow = exportWorkflow();
      const workflowString = JSON.stringify(workflow);

      // Only save if content has actually changed
      if (workflowString !== lastSaveRef.current) {
        // Save to server
        await options.onSave(workflow);

        // Update refs
        lastSaveRef.current = workflowString;
        pendingChangesRef.current = false;

        // Clear local draft after successful save
        clearDraftLocally(options.projectId);
      }
    } catch (error) {
      // Version conflicts are handled by the save handler (shows conflict warning)
      // — don't log them as errors since they're expected in concurrent editing
      if (error instanceof Error && error.message === 'version_conflict_terminal') {
        console.info('ℹ️ Auto-save: version conflict handled, draft saved locally');
      } else {
        console.error('❌ Auto-save failed:', error);
      }
      // Keep the draft locally if save fails (only if projectId still matches)
      if (currentProjectIdRef.current === options.projectId) {
        const workflow = exportWorkflow();
        saveDraftLocally(options.projectId, workflow);
      }
    }
  }, [exportWorkflow, options]);

  const scheduleAutosave = useCallback(() => {
    if (!options.enabled) return;

    // ⚠️ CRITICAL: Verify we're still on the same project
    if (currentProjectIdRef.current !== options.projectId) {
      console.warn('⚠️ Autosave cancelled: projectId mismatch', {
        current: currentProjectIdRef.current,
        requested: options.projectId,
      });
      return;
    }

    // Mark that we have pending changes
    pendingChangesRef.current = true;

    // Save draft locally immediately (local-first)
    const workflow = exportWorkflow();
    saveDraftLocally(options.projectId, workflow);

    // Clear existing timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    // Schedule debounced save to server
    timeoutRef.current = setTimeout(performSave, options.debounceMs);
  }, [exportWorkflow, options.projectId, options.debounceMs, options.enabled, performSave]);

  // Handle periodic snapshots
  useEffect(() => {
    if (!options.enabled) return;

    const snapshotInterval = setInterval(() => {
      // ⚠️ CRITICAL: Only snapshot if projectId still matches
      if (currentProjectIdRef.current !== options.projectId) {
        return;
      }

      const now = Date.now();
      if (now - lastSnapshotRef.current >= options.snapshotIntervalMs && pendingChangesRef.current) {
        performSave();
        lastSnapshotRef.current = now;
      }
    }, options.snapshotIntervalMs);

    return () => clearInterval(snapshotInterval);
  }, [options.enabled, options.snapshotIntervalMs, options.projectId, performSave]);

  // Auto-save when isDirty changes
  useEffect(() => {
    if (isDirty && options.enabled) {
      scheduleAutosave();
    }
  }, [isDirty, scheduleAutosave, options.enabled]);

  // Save immediately before page unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      // ⚠️ CRITICAL: Only save if projectId still matches
      if (pendingChangesRef.current && currentProjectIdRef.current === options.projectId) {
        // Save draft locally before leaving
        const workflow = exportWorkflow();
        saveDraftLocally(options.projectId, workflow);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [exportWorkflow, options.projectId]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  // Force immediate save (used when switching projects)
  const forceSaveNow = useCallback(async () => {
    // Clear any pending timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = undefined;
    }

    // If there are pending changes, save immediately
    if (pendingChangesRef.current && currentProjectIdRef.current === options.projectId) {
      await performSave();
      return true;
    }

    return false;
  }, [performSave, options.projectId]);

  return {
    saveNow: performSave,
    forceSaveNow,
    hasPendingChanges: () => pendingChangesRef.current,
  };
}