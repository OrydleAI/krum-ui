/**
 * Edge Context for passing handlers to edge components
 * Avoids recreating edge components when handlers change
 */
import { createContext, useContext, type ReactNode } from 'react';

interface EdgeContextValue {
  onDeleteEdge: (edgeId: string) => void;
  onOpenPalette: (edgeId: string, position: { x: number; y: number }) => void;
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
}

export function EdgeContextProvider({ 
  children, 
  onDeleteEdge, 
  onOpenPalette 
}: EdgeContextProviderProps) {
  return (
    <EdgeContext.Provider value={{ onDeleteEdge, onOpenPalette }}>
      {children}
    </EdgeContext.Provider>
  );
}
