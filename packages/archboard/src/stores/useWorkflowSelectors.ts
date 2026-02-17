/**
 * Custom selectors and hooks for workflow store
 * 
 * These hooks provide proper React subscriptions to store state,
 * avoiding the anti-pattern of using useWorkflowStore.getState() in callbacks.
 * 
 * Benefits:
 * - Proper React reactivity (components re-render when subscribed state changes)
 * - No stale closure bugs
 * - Better testability
 * - DevTools visibility
 */

import { useCallback } from 'react';
import { useWorkflowStore } from './workflowStore';
import type { AppNode, AppEdge } from '../types/workflow';

// ============================================================================
// SELECTORS - Use these for reading state with proper subscriptions
// ============================================================================

/** Get nodes with proper React subscription */
export const useNodes = () => useWorkflowStore(state => state.nodes) as AppNode[];

/** Get edges with proper React subscription */
export const useEdges = () => useWorkflowStore(state => state.edges) as AppEdge[];

/** Get viewport with proper React subscription */
export const useViewport = () => useWorkflowStore(state => state.viewport);

/** Get selected node IDs */
export const useSelectedNodeIds = () => useWorkflowStore(state => state.selectedNodes);

/** Get selected edge IDs */
export const useSelectedEdgeIds = () => useWorkflowStore(state => state.selectedEdges);

/** Get context menu state */
export const useContextMenu = () => useWorkflowStore(state => state.contextMenu);

/** Check if a specific node is selected */
export const useIsNodeSelected = (nodeId: string) => 
  useWorkflowStore(state => state.nodes.some(n => n.id === nodeId && n.selected));

/** Get selected nodes (full objects) */
export const useSelectedNodes = () => 
  useWorkflowStore(state => state.nodes.filter(n => n.selected)) as AppNode[];

/** Get selected edges (full objects) */
export const useSelectedEdges = () => 
  useWorkflowStore(state => state.edges.filter(e => e.selected)) as AppEdge[];

// ============================================================================
// ACTION HOOKS - Use these for callbacks that need current state
// ============================================================================

/**
 * Hook for node operations that need current state
 * Returns memoized callbacks that operate on latest state
 */
export function useNodeActions() {
  const setNodes = useWorkflowStore(state => state.setNodes);
  const nodes = useNodes();

  const selectNode = useCallback((nodeId: string) => {
    setNodes(nodes.map(n => ({ ...n, selected: n.id === nodeId })));
  }, [nodes, setNodes]);

  const selectAllNodes = useCallback(() => {
    setNodes(nodes.map(n => ({ ...n, selected: true })));
  }, [nodes, setNodes]);

  const clearNodeSelection = useCallback(() => {
    setNodes(nodes.map(n => ({ ...n, selected: false })));
  }, [nodes, setNodes]);

  const toggleNodeSelection = useCallback((nodeId: string) => {
    setNodes(nodes.map(n => 
      n.id === nodeId ? { ...n, selected: !n.selected } : n
    ));
  }, [nodes, setNodes]);

  const filterNodes = useCallback((predicate: (node: AppNode) => boolean) => {
    setNodes(nodes.filter(predicate));
  }, [nodes, setNodes]);

  return {
    nodes,
    setNodes,
    selectNode,
    selectAllNodes,
    clearNodeSelection,
    toggleNodeSelection,
    filterNodes,
  };
}

/**
 * Hook for edge operations that need current state
 * Returns memoized callbacks that operate on latest state
 */
export function useEdgeActions() {
  const setEdges = useWorkflowStore(state => state.setEdges);
  const forceRemoveEdge = useWorkflowStore(state => state.forceRemoveEdge);
  const edges = useEdges();

  const selectEdge = useCallback((edgeId: string) => {
    setEdges(edges.map(e => ({ ...e, selected: e.id === edgeId })));
  }, [edges, setEdges]);

  const clearEdgeSelection = useCallback(() => {
    setEdges(edges.map(e => ({ ...e, selected: false })));
  }, [edges, setEdges]);

  const deleteEdge = useCallback((edgeId: string) => {
    const edge = edges.find(e => e.id === edgeId);
    if (edge?.data?.isTunneled) {
      // Use force remove for tunneled edges
      forceRemoveEdge(edgeId);
    } else {
      setEdges(edges.filter(e => e.id !== edgeId));
    }
  }, [edges, setEdges, forceRemoveEdge]);

  const filterEdges = useCallback((predicate: (edge: AppEdge) => boolean) => {
    setEdges(edges.filter(predicate));
  }, [edges, setEdges]);

  return {
    edges,
    setEdges,
    selectEdge,
    clearEdgeSelection,
    deleteEdge,
    filterEdges,
  };
}

/**
 * Hook for selection operations across nodes and edges
 */
export function useSelectionActions() {
  const { nodes, setNodes, selectAllNodes, clearNodeSelection } = useNodeActions();
  const { edges, setEdges, clearEdgeSelection } = useEdgeActions();

  const clearAllSelection = useCallback(() => {
    setNodes(nodes.map(n => ({ ...n, selected: false })));
    setEdges(edges.map(e => ({ ...e, selected: false })));
  }, [nodes, edges, setNodes, setEdges]);

  const hasSelection = useCallback(() => {
    return nodes.some(n => n.selected) || edges.some(e => e.selected);
  }, [nodes, edges]);

  const getSelectionType = useCallback((): 'none' | 'node' | 'edge' | 'mixed' => {
    const hasNodeSelection = nodes.some(n => n.selected);
    const hasEdgeSelection = edges.some(e => e.selected);
    
    if (!hasNodeSelection && !hasEdgeSelection) return 'none';
    if (hasNodeSelection && hasEdgeSelection) return 'mixed';
    if (hasNodeSelection) return 'node';
    return 'edge';
  }, [nodes, edges]);

  return {
    nodes,
    edges,
    selectAllNodes,
    clearNodeSelection,
    clearEdgeSelection,
    clearAllSelection,
    hasSelection,
    getSelectionType,
  };
}

/**
 * Hook for context menu actions that need current state
 */
export function useContextMenuState() {
  const contextMenu = useContextMenu();
  const nodes = useNodes();
  const edges = useEdges();
  const selectedNodes = useSelectedNodes();
  const selectedEdges = useSelectedEdges();

  return {
    contextMenu,
    nodes,
    edges,
    selectedNodes,
    selectedEdges,
    hasNodeSelection: selectedNodes.length > 0,
    hasEdgeSelection: selectedEdges.length > 0,
    hasSelection: selectedNodes.length > 0 || selectedEdges.length > 0,
  };
}

/**
 * Hook for group operations
 */
export function useGroupActions() {
  const nodes = useNodes();
  const ungroupNode = useWorkflowStore(state => state.ungroupNode);
  const groupSelectedNodes = useWorkflowStore(state => state.groupSelectedNodes);
  const collapseGroup = useWorkflowStore(state => state.collapseGroup);
  const expandGroup = useWorkflowStore(state => state.expandGroup);
  const collapseC4Node = useWorkflowStore(state => state.collapseC4Node);
  const expandC4Node = useWorkflowStore(state => state.expandC4Node);
  const expandCollapsedNode = useWorkflowStore(state => state.expandCollapsedNode);
  const detachNodeFromGroup = useWorkflowStore(state => state.detachNodeFromGroup);

  const getGroupChildren = useCallback((groupId: string) => {
    return nodes.filter(n => n.parentId === groupId);
  }, [nodes]);

  const isGroupNode = useCallback((nodeId: string) => {
    const node = nodes.find(n => n.id === nodeId);
    return node?.type === 'group' || (node?.type === 'custom' && node?.data?.originalType === 'group');
  }, [nodes]);

  const hasChildren = useCallback((nodeId: string) => {
    return nodes.some(n => n.parentId === nodeId);
  }, [nodes]);

  return {
    nodes,
    ungroupNode,
    groupSelectedNodes,
    collapseGroup,
    expandGroup,
    collapseC4Node,
    expandC4Node,
    expandCollapsedNode,
    detachNodeFromGroup,
    getGroupChildren,
    isGroupNode,
    hasChildren,
  };
}
