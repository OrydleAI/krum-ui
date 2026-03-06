import type { Viewport } from '@xyflow/react';
import { useModelStore } from '../modelStore';

// Re-export so consumers can import HistoryEntry from here if needed.
export type { HistoryEntry } from '../modelStore';

export interface HistoryActionsInterface {
  saveToHistory: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------
// `set` / `get` come from workflowStore (the caller).
// We reach into modelStore directly to read/write history and model state.
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createHistoryActions = (set: any, get: any): HistoryActionsInterface => ({
  // -------------------------------------------------------------------------
  // saveToHistory
  // -------------------------------------------------------------------------
  // Captures a full model snapshot + current viewport + active view.
  // Called by UI orchestrators after every user-perceived edit action.
  // -------------------------------------------------------------------------
  saveToHistory: () => {
    const ms = useModelStore.getState();
    const viewport: Viewport = { ...get().viewport };

    ms.saveHistoryEntry({
      snapshot: ms.exportData(),
      activeViewId: ms.activeViewId,
      viewport,
    });
  },

  // -------------------------------------------------------------------------
  // undo
  // -------------------------------------------------------------------------
  // Two-pass cross-view logic:
  //   Pass 1 (different view): navigate to prev entry's view, restore that
  //           view's viewport. historyIndex stays put.
  //   Pass 2 (same view as prev entry): restore the full snapshot, decrement
  //           historyIndex, restore viewport.
  //
  // Single-view undo: previous entry is already in the current view →
  //   behaves identically to Pass 2 (one press restores the snapshot).
  // -------------------------------------------------------------------------
  undo: () => {
    const ms = useModelStore.getState();
    const { history, historyIndex } = ms;

    // Need at least index 1 so we can undo to index 0.
    if (historyIndex <= 0) return;

    const prevEntry = history[historyIndex - 1];

    if (ms.activeViewId !== prevEntry.activeViewId) {
      // --- Pass 1: navigate to the view where the prev edit happened ---
      // Record in nav history (clears forward entries) so back/forward arrows
      // reflect this undo-driven view change.
      ms.setActiveView(prevEntry.activeViewId);
      get().rederiveFromModel();
      get().recordNavEntry(prevEntry.activeViewId);
      set({ viewport: { ...prevEntry.viewport } });
      // historyIndex intentionally NOT decremented — next Ctrl+Z does the real undo.
    } else {
      // --- Pass 2 (or single-view undo): restore snapshot ---
      ms.applyHistoryEntry(historyIndex - 1);
      get().rederiveFromModel();
      set({ viewport: { ...prevEntry.viewport }, isDirty: true });
    }
  },

  // -------------------------------------------------------------------------
  // redo
  // -------------------------------------------------------------------------
  // Symmetric two-pass logic:
  //   Pass 1 (different view): navigate to next entry's view, restore viewport.
  //   Pass 2 (same view as next entry): restore snapshot, increment index.
  // -------------------------------------------------------------------------
  redo: () => {
    const ms = useModelStore.getState();
    const { history, historyIndex } = ms;

    if (historyIndex >= history.length - 1) return;

    const nextEntry = history[historyIndex + 1];

    if (ms.activeViewId !== nextEntry.activeViewId) {
      // --- Pass 1: navigate to the view where the next entry lives ---
      // Record in nav history so the back arrow can return to where we were.
      ms.setActiveView(nextEntry.activeViewId);
      get().rederiveFromModel();
      get().recordNavEntry(nextEntry.activeViewId);
      set({ viewport: { ...nextEntry.viewport } });
    } else {
      // --- Pass 2 (or single-view redo): restore snapshot ---
      ms.applyHistoryEntry(historyIndex + 1);
      get().rederiveFromModel();
      set({ viewport: { ...nextEntry.viewport }, isDirty: true });
    }
  },

  // -------------------------------------------------------------------------
  // canUndo / canRedo  — delegate to modelStore
  // -------------------------------------------------------------------------
  canUndo: () => useModelStore.getState().historyCanUndo(),
  canRedo: () => useModelStore.getState().historyCanRedo(),
});
