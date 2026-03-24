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

  // Actions
  open: (interrupt, checkpointId) =>
    set({
      isOpen: true,
      interrupt,
      checkpointId,
      activeFileIndex: 0,
    }),

  closePanel: () =>
    set({ isOpen: false }),

  reset: () =>
    set({
      isOpen: false,
      interrupt: null,
      checkpointId: null,
      activeFileIndex: 0,
    }),

  setActiveFileIndex: (index) => set({ activeFileIndex: index }),
}));
