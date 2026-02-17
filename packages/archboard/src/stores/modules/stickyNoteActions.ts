/* eslint-disable @typescript-eslint/no-explicit-any */
import type { StickyNote } from '../../types/workflow';

export interface StickyNoteActionsInterface {
  // Sticky note actions
  setStickyNotes: (notes: StickyNote[]) => void;
  addStickyNote: (note: StickyNote) => void;
  removeStickyNote: (id: string) => void;
  updateStickyNote: (id: string, updates: Partial<StickyNote>) => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createStickyNoteActions = (set: any, get: any): StickyNoteActionsInterface => {
  // TypeScript noUnusedParameters: this module currently doesn't need `get`,
  // but the store factory passes it consistently across modules.
  void get;

  return ({
  // Sticky note actions
  setStickyNotes: (notes: StickyNote[]) => set(() => ({
    stickyNotes: notes,
    isDirty: true
  })),
  
  addStickyNote: (note: StickyNote) => set((state: any) => ({
    stickyNotes: [...state.stickyNotes, note],
    isDirty: true
  })),
  
  removeStickyNote: (id: string) => set((state: any) => ({
    stickyNotes: state.stickyNotes.filter((note: StickyNote) => note.id !== id),
    isDirty: true
  })),
  
  updateStickyNote: (id: string, updates: Partial<StickyNote>) => set((state: any) => ({
    stickyNotes: state.stickyNotes.map((note: StickyNote) => 
      note.id === id ? { ...note, ...updates } : note
    ),
    isDirty: true
  })),
  });
};
