/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Node, Edge, Viewport } from '@xyflow/react';
import type { StickyNote } from '../../types/workflow';

interface HistoryState {
  nodes: Node[];
  edges: Edge[];
  viewport: Viewport;
  stickyNotes: StickyNote[];
}

export interface HistoryActionsInterface {
  // History actions
  saveToHistory: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

/**
 * Deep compare two history states to check if they're equivalent
 * Only compares structural properties that matter for undo/redo
 */
function areStatesEqual(a: HistoryState | undefined, b: HistoryState): boolean {
  if (!a) return false;
  
  // Quick length checks
  if (a.nodes.length !== b.nodes.length) return false;
  if (a.edges.length !== b.edges.length) return false;
  if (a.stickyNotes.length !== b.stickyNotes.length) return false;
  
  // Compare nodes (id, position, parentId, data, type)
  for (let i = 0; i < a.nodes.length; i++) {
    const nodeA = a.nodes[i];
    const nodeB = b.nodes.find(n => n.id === nodeA.id);
    if (!nodeB) return false;
    
    if (nodeA.position.x !== nodeB.position.x || 
        nodeA.position.y !== nodeB.position.y ||
        nodeA.parentId !== nodeB.parentId ||
        nodeA.type !== nodeB.type ||
        JSON.stringify(nodeA.data) !== JSON.stringify(nodeB.data) ||
        JSON.stringify(nodeA.style) !== JSON.stringify(nodeB.style)) {
      return false;
    }
  }
  
  // Compare edges (id, source, target)
  for (let i = 0; i < a.edges.length; i++) {
    const edgeA = a.edges[i];
    const edgeB = b.edges.find(e => e.id === edgeA.id);
    if (!edgeB) return false;
    
    if (edgeA.source !== edgeB.source || 
        edgeA.target !== edgeB.target) {
      return false;
    }
  }
  
  return true;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createHistoryActions = (set: any, get: any): HistoryActionsInterface => ({
  // History actions
  saveToHistory: () => set((state: any) => {
    const currentState: HistoryState = {
      nodes: [...state.nodes],
      edges: [...state.edges],
      viewport: { ...state.viewport },
      stickyNotes: [...state.stickyNotes]
    };
    
    // Get the last saved state (if any)
    const lastState = state.history[state.historyIndex] as HistoryState | undefined;
    
    // Don't save if the state hasn't changed
    if (areStatesEqual(lastState, currentState)) {
      return {}; // No change needed
    }
    
    const newHistory = state.history.slice(0, state.historyIndex + 1);
    newHistory.push(currentState);
    
    // Limit history size
    if (newHistory.length > state.maxHistorySize) {
      newHistory.shift();
      return { history: newHistory };
    }
    
    return {
      history: newHistory,
      historyIndex: state.historyIndex + 1
    };
  }),
  
  undo: () => set((state: any) => {
    if (state.historyIndex > 0) {
      const newIndex = state.historyIndex - 1;
      const previousState = state.history[newIndex];
      return {
        nodes: [...previousState.nodes],
        edges: [...previousState.edges],
        viewport: { ...previousState.viewport },
        stickyNotes: [...previousState.stickyNotes],
        historyIndex: newIndex,
        isDirty: true
      };
    }
    return {};
  }),
  
  redo: () => set((state: any) => {
    if (state.historyIndex < state.history.length - 1) {
      const newIndex = state.historyIndex + 1;
      const nextState = state.history[newIndex];
      return {
        nodes: [...nextState.nodes],
        edges: [...nextState.edges],
        viewport: { ...nextState.viewport },
        stickyNotes: [...nextState.stickyNotes],
        historyIndex: newIndex,
        isDirty: true
      };
    }
    return {};
  }),
  
  canUndo: () => get().historyIndex > 0,
  canRedo: () => get().historyIndex < get().history.length - 1,
});
