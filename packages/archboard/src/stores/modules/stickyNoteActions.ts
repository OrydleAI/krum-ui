/* eslint-disable @typescript-eslint/no-explicit-any */
import type { StickyNote } from '../../types/workflow';
import { useModelStore } from '../modelStore';

export interface StickyNoteActionsInterface {
  // Sticky note actions
  setStickyNotes: (notes: StickyNote[]) => void;
  addStickyNote: (note: StickyNote) => void;
  removeStickyNote: (id: string) => void;
  updateStickyNote: (id: string, updates: Partial<StickyNote>) => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createStickyNoteActions = (set: any, get: any): StickyNoteActionsInterface => {
  return ({
  // Sticky note actions
  setStickyNotes: (notes: StickyNote[]) => {
    const currentState = get();
    const model = useModelStore.getState();

    const existingIds = new Set((currentState.stickyNotes as StickyNote[]).map((note) => note.id));
    const nextIds = new Set(notes.map((note) => note.id));

    existingIds.forEach((id) => {
      if (!nextIds.has(id)) {
        model.removeModelStickyNote(id);
      }
    });

    notes.forEach((note) => {
      const position = note.position || { x: 0, y: 0 };
      if (existingIds.has(note.id)) {
        model.updateModelStickyNote(note.id, {
          text: note.text,
          color: note.color,
          width: note.width,
          height: note.height,
        });
        model.updateNodePosition(note.id, position);
      } else {
        model.addModelStickyNote(
          {
            id: note.id,
            text: note.text,
            color: note.color,
            width: note.width,
            height: note.height,
          },
          position
        );
      }
    });

    set(() => ({
      stickyNotes: notes,
      isDirty: true
    }));
  },
  
  addStickyNote: (note: StickyNote) => {
    const position = note.position || { x: 0, y: 0 };
    useModelStore.getState().addModelStickyNote(
      {
        id: note.id,
        text: note.text,
        color: note.color,
        width: note.width,
        height: note.height,
      },
      position
    );
    set((state: any) => ({
      stickyNotes: [...state.stickyNotes, note],
      isDirty: true
    }));
  },
  
  removeStickyNote: (id: string) => {
    useModelStore.getState().removeModelStickyNote(id);
    set((state: any) => ({
      stickyNotes: state.stickyNotes.filter((note: StickyNote) => note.id !== id),
      isDirty: true
    }));
  },
  
  updateStickyNote: (id: string, updates: Partial<StickyNote>) => {
    const model = useModelStore.getState();
    model.updateModelStickyNote(id, {
      ...(updates.text !== undefined ? { text: updates.text } : {}),
      ...(updates.color !== undefined ? { color: updates.color } : {}),
      ...(updates.width !== undefined ? { width: updates.width } : {}),
      ...(updates.height !== undefined ? { height: updates.height } : {}),
    });
    if (updates.position) {
      model.updateNodePosition(id, updates.position);
    }

    set((state: any) => ({
      stickyNotes: state.stickyNotes.map((note: StickyNote) => 
        note.id === id ? { ...note, ...updates } : note
      ),
      isDirty: true
    }));
  },
  });
};
