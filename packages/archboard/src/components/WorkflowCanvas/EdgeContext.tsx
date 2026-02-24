/**
 * Edge Context for passing handlers to edge components
 * Avoids recreating edge components when handlers change
 */
import { createContext, useContext, type ReactNode } from 'react';

interface EdgeContextValue {
  onDeleteEdge: (edgeId: string) => void;
  onOpenPalette: (edgeId: string, position: { x: number; y: number }) => void;
  onUpdateEdgeLabel: (edgeId: string, nextLabel: string) => void;
  pendingEdgeLabelEditId: string | null;
  onConsumePendingEdgeLabelEdit: (edgeId: string) => void;
}

const EdgeContext = createContext<EdgeContextValue | null>(null);

export function useEdgeContext(): EdgeContextValue {
  const context = useContext(EdgeContext);
  if (!context) {
    throw new Error('useEdgeContext must be used within EdgeContextProvider');
  }
  return context;
}

interface EdgeContextProviderProps {
  children: ReactNode;
  onDeleteEdge: (edgeId: string) => void;
  onOpenPalette: (edgeId: string, position: { x: number; y: number }) => void;
  onUpdateEdgeLabel: (edgeId: string, nextLabel: string) => void;
  pendingEdgeLabelEditId: string | null;
  onConsumePendingEdgeLabelEdit: (edgeId: string) => void;
}

export function EdgeContextProvider({ 
  children, 
  onDeleteEdge, 
  onOpenPalette,
  onUpdateEdgeLabel,
  pendingEdgeLabelEditId,
  onConsumePendingEdgeLabelEdit,
}: EdgeContextProviderProps) {
  return (
    <EdgeContext.Provider
      value={{
        onDeleteEdge,
        onOpenPalette,
        onUpdateEdgeLabel,
        pendingEdgeLabelEditId,
        onConsumePendingEdgeLabelEdit,
      }}
    >
      {children}
    </EdgeContext.Provider>
  );
}
