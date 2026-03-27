import { create } from "zustand";
import type {
  MCQClarificationInterrupt,
} from "@/lib/types/agent-state";

/* ── Types ──────────────────────────────────────────────────────── */

export type ArtifactDecision = "approve" | "reject" | "request_changes";

export interface ArtifactPanelState {
  /** Whether the panel is visible */
  isOpen: boolean;
  /** The MCQ interrupt that opened the panel */
  interrupt: MCQClarificationInterrupt | null;
  /** Checkpoint ID for resume */
  checkpointId: string | null;
  /** Index of the currently displayed file */
  activeFileIndex: number;
  /** File path auto-opened in the file viewer for review (null when no review) */
  autoOpenedFilePath: string | null;
}

export interface ArtifactPanelActions {
  /** Open the panel with a new interrupt */
  open: (interrupt: MCQClarificationInterrupt, checkpointId: string) => void;
  /** Hide the panel (keeps payload so exit animation can read state) */
  closePanel: () => void;
  /** Full reset — call only after successful submission */
  reset: () => void;
  /** Switch the active file tab */
  setActiveFileIndex: (index: number) => void;
}

/* ── Store ──────────────────────────────────────────────────────── */

export const useArtifactPanelStore = create<
  ArtifactPanelState & ArtifactPanelActions
>()((set) => ({
  // State
  isOpen: false,
  interrupt: null,
  checkpointId: null,
  activeFileIndex: 0,
  autoOpenedFilePath: null,

  // Actions
  open: (interrupt, checkpointId) => {
    // Derive auto-open file path from interrupt context
    const ctx = interrupt.context;
    const files = ctx?.files ?? Object.keys(ctx?.diffs ?? {});
    // file_contents keys starting with _unnamed_ are synthetic fallbacks — skip them
    const contentKeys = Object.keys(ctx?.file_contents ?? {}).filter(
      (k) => !k.startsWith("_unnamed_"),
    );
    const rawPath = files.length > 0
      ? files[0]
      : (contentKeys[0] ?? null);
    // Strip known sandbox root prefixes so the path matches the file tree
    const SANDBOX_ROOTS = ["/home/krum/", "/home/daytona/"];
    const autoPath = rawPath
      ? SANDBOX_ROOTS.reduce(
          (p, root) => (p.startsWith(root) ? p.slice(root.length) : p),
          rawPath,
        )
      : null;
    set({
      isOpen: true,
      interrupt,
      checkpointId,
      activeFileIndex: 0,
      autoOpenedFilePath: autoPath,
    });
  },

  closePanel: () =>
    set({ isOpen: false }),

  reset: () =>
    set({
      isOpen: false,
      interrupt: null,
      checkpointId: null,
      activeFileIndex: 0,
      autoOpenedFilePath: null,
    }),

  setActiveFileIndex: (index) => set({ activeFileIndex: index }),
}));
