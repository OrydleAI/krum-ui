/**
 * Keyboard shortcuts hook
 * Handles all keyboard event handling for WorkflowCanvas
 */
import { useEffect, useRef, useCallback } from 'react';
import type { Edge, ReactFlowInstance } from '@xyflow/react';
import { useWorkflowStore } from '../stores/workflowStore';
import { useModelStore, nodeExistsInOtherViews, otherViewCountForNode } from '../stores/modelStore';
import { resolveVisibleSets } from '../stores/viewDerived';
import {
  getViewportCenter,
  createStickyNote,
} from '../components/WorkflowCanvas/helpers';
import type { WorkflowJSON, AppNode, AppEdge } from '../types/workflow';

/** Grouped refs for keyboard shortcuts */
export interface KeyboardShortcutRefs {
  reactFlowInstance: React.MutableRefObject<ReactFlowInstance<AppNode, AppEdge> | null>;
  reactFlowWrapper: React.RefObject<HTMLDivElement | null>;
  isDeletingRef: React.MutableRefObject<boolean>;
}

/** Grouped state for keyboard shortcuts - now uses store state names */
export interface KeyboardShortcutState {
  nodes: AppNode[];
  edges: Edge[];
}

/** Grouped actions for keyboard shortcuts */
export interface KeyboardShortcutActions {
  addNode: (node: AppNode) => void;
  saveToHistory: () => void;
  exportWorkflow: () => WorkflowJSON;
  markClean: () => void;
  onSave?: (workflow: WorkflowJSON) => Promise<void>;
  autoLayout?: () => void;
}

/** UI callbacks for keyboard shortcuts */
export interface KeyboardShortcutUI {
  setIsPaletteOpen: (open: boolean) => void;
  closePanel: () => void;
}

/** Grouped config for keyboard shortcuts */
export interface KeyboardShortcutConfig {
  selectionClearDelayMs: number;
  fitViewPadding: number;
}

export interface UseKeyboardShortcutsOptions {
  refs: KeyboardShortcutRefs;
  state: KeyboardShortcutState;
  actions: KeyboardShortcutActions;
  ui: KeyboardShortcutUI;
  config: KeyboardShortcutConfig;
  openGroupDeleteDialog: (groupId: string, isMultiView: boolean) => void;
  openNodeDeleteDialog: (
    nodeIds: string[],
    totalViewCount: number,
    connectedEdgesCount: number,
    associatedChildViewsCount: number,
    cascadingNodesCount: number,
    cascadingEdgesCount: number
  ) => void;
}

export interface UseKeyboardShortcutsReturn {
  isMultiSelectMode: React.MutableRefObject<boolean>;
  handleDelete: () => boolean;
}

/**
 * Hook for handling keyboard shortcuts
 * Centralizes all keyboard event handling logic
 */
export function useKeyboardShortcuts(
  options: UseKeyboardShortcutsOptions
): UseKeyboardShortcutsReturn {
  const { refs, state, actions, ui, config, openGroupDeleteDialog, openNodeDeleteDialog } = options;
  const { reactFlowInstance, reactFlowWrapper, isDeletingRef } = refs;
  const { nodes, edges } = state;
  const { addNode, saveToHistory, exportWorkflow, markClean, onSave, autoLayout } = actions;
  const { setIsPaletteOpen, closePanel } = ui;
  const { selectionClearDelayMs, fitViewPadding } = config;

  const isMultiSelectMode = useRef(false);

  // Handle delete action - now uses store directly
  const handleDelete = useCallback(() => {
    const store = useWorkflowStore.getState();
    
    // Check if we need to show group delete dialog
    const selectedNodeIds = store.nodes.filter(n => n.selected).map(n => n.id);
    // Check if any selected node is a group
    const selectedGroup = store.nodes.find(n =>
      selectedNodeIds.includes(n.id) &&
      (n.type === 'group' || n.type === 'collapsed-group')
    );

    if (selectedGroup) {
      const ms = useModelStore.getState();
      const hasChildren = Object.values(ms.nodes).some(n => n.parentId === selectedGroup.id);
      const viewCount = Object.values(ms.views).filter(v => {
        const { nodeIds: vis } = resolveVisibleSets(ms.nodes, ms.edges, v, ms.viewConfig);
        return vis.has(selectedGroup.id);
      }).length;
      const isMultiView = viewCount > 1;

      // Single-view empty group: delete directly, no dialog needed
      if (!isMultiView && !hasChildren) {
        useWorkflowStore.getState().removeNode(selectedGroup.id);
        useWorkflowStore.getState().saveToHistory();
        return true;
      }

      openGroupDeleteDialog(selectedGroup.id, isMultiView);
      return true;
    }

    // Show node delete dialog for all selected non-group nodes to confirm deletion safely
    const { views, activeViewId } = useModelStore.getState();
    const nonGroupSelected = selectedNodeIds.filter(id => {
      const node = store.nodes.find(n => n.id === id);
      return node && node.type !== 'group' && node.type !== 'collapsed-group';
    });

    if (nonGroupSelected.length > 0) {
      const { views, activeViewId, viewConfig } = useModelStore.getState();
      
      // Calculate total views affected
      const otherViewCounts = new Set<string>();
      for (const id of nonGroupSelected) {
        for (const [viewId, view] of Object.entries(views)) {
          if (viewId === activeViewId) continue;
          if (view.scopeNodeId === id) continue; // Do not count its own child view!
          if (view.membership?.overrides?.removeNodeIds?.includes(id)) continue;
          if (
            view.layout[id] ||
            (view.membership?.overrides?.addNodeIds ?? []).includes(id)
          ) {
            otherViewCounts.add(viewId);
          }
        }
      }
      const totalViewCount = otherViewCounts.size + 1; // Including the current view

      // Determine dying views (the child views of the deleted nodes, and their descendants)
      const dyingViews = new Set<string>();
      const queue: string[] = [];
      const { nodeToChildView, nodes: modelNodes, edges: modelEdges } = useModelStore.getState();
      
      for (const nodeId of nonGroupSelected) {
        const childViewId = nodeToChildView[nodeId];
        if (childViewId && !dyingViews.has(childViewId)) {
          dyingViews.add(childViewId);
          queue.push(childViewId);
        }
      }

      while (queue.length > 0) {
        const vId = queue.shift()!;
        for (const [id, view] of Object.entries(views)) {
          if (view.parentViewId === vId && !dyingViews.has(id)) {
            dyingViews.add(id);
            queue.push(id);
          }
        }
      }
      
      const associatedChildViewsCount = dyingViews.size;

      // Identify exclusively owned nodes inside dying views
      const dyingViewNodes = new Set<string>();
      for (const vId of dyingViews) {
        const view = views[vId];
        if (!view) continue;
        const { nodeIds } = resolveVisibleSets(modelNodes, modelEdges, view, viewConfig);
        for (const id of nodeIds) {
          if (view.scopeNodeId !== id) {
            dyingViewNodes.add(id);
          }
        }
      }

      // See which of those nodes actually survive somewhere else
      const survivingNodes = new Set<string>();
      for (const [vId, view] of Object.entries(views)) {
        if (dyingViews.has(vId)) continue;
        const { nodeIds } = resolveVisibleSets(modelNodes, modelEdges, view, viewConfig);
        for (const id of nodeIds) {
          if (view.scopeNodeId !== id) {
            survivingNodes.add(id);
          }
        }
      }
      for (const [nId, vId] of Object.entries(nodeToChildView)) {
        if (!dyingViews.has(vId)) survivingNodes.add(nId);
      }

      // Calculate the final exclusive cascade
      const exclusivelyOwnedNodes = new Set<string>();
      for (const id of dyingViewNodes) {
        // If it doesn't survive and it isn't one of the nodes we're explicitly deleting anyway
        if (!survivingNodes.has(id) && !nonGroupSelected.includes(id)) {
          exclusivelyOwnedNodes.add(id);
        }
      }
      
      const cascadingNodesCount = exclusivelyOwnedNodes.size;

      // Cascade Edges (Edges that connect to exclusively owned nodes, BUT aren't explicitly deleted edges)
      // Direct explicit edges: Edges touching the nodes we are manually deleting.
      const explicitEdgesCount = store.edges.filter(
        e => nonGroupSelected.includes(e.source) || nonGroupSelected.includes(e.target)
      ).length;
      
      const explicitEdgesSet = new Set(
        store.edges
          .filter(e => nonGroupSelected.includes(e.source) || nonGroupSelected.includes(e.target))
          .map(e => e.id)
      );

      // Cascading edges: Edges touching exclusively owned nodes, that are NOT already in explicitEdgesSet
      const cascadingEdgesCount = store.edges.filter(
        e => !explicitEdgesSet.has(e.id) && 
             (exclusivelyOwnedNodes.has(e.source) || exclusivelyOwnedNodes.has(e.target))
      ).length;

      openNodeDeleteDialog(
        selectedNodeIds,
        totalViewCount,
        explicitEdgesCount,
        associatedChildViewsCount,
        cascadingNodesCount,
        cascadingEdgesCount
      );
      return true;
    }
    
    // Set deletion flag and perform delete
    isDeletingRef.current = true;
    closePanel();
    store.delete();
    saveToHistory();
    
    // Reset deletion flag after a brief delay
    setTimeout(() => {
      isDeletingRef.current = false;
    }, selectionClearDelayMs);
    
    return false;
  }, [isDeletingRef, selectionClearDelayMs, openGroupDeleteDialog, openNodeDeleteDialog, saveToHistory]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Track multi-selection mode
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        isMultiSelectMode.current = true;
      }
      
      // ALWAYS allow text inputs to handle their own events
      const target = event.target as HTMLElement;
      if (
        target.tagName === 'INPUT' || 
        target.tagName === 'TEXTAREA' || 
        target.isContentEditable ||
        target.closest('[contenteditable="true"]') ||
        target.closest('input') ||
        target.closest('textarea')
      ) {
        return;
      }

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const cmdOrCtrl = isMac ? event.metaKey : event.ctrlKey;

      // Check selection state from store
      const store = useWorkflowStore.getState();
      const hasSelectedNodes = store.nodes.some(node => node.selected);
      const hasSelectedEdges = store.edges.some(edge => edge.selected);
      const hasSelection = hasSelectedNodes || hasSelectedEdges;

      // Handle shortcuts that should ALWAYS work (regardless of selection)
      if (cmdOrCtrl) {
        switch (event.key.toLowerCase()) {
          case 'a':
            event.preventDefault();
            // Select all nodes via store
            useWorkflowStore.getState().setNodes(
              useWorkflowStore.getState().nodes.map(node => ({ ...node, selected: true }))
            );
            return;
            
          case 'z':
            event.preventDefault();
            if (event.shiftKey) {
              useWorkflowStore.getState().redo();
            } else {
              useWorkflowStore.getState().undo();
            }
            return;
            
          case 's':
            event.preventDefault();
            if (onSave) {
              const workflow = exportWorkflow();
              onSave(workflow);
              markClean();
            }
            return;
            
          case '=':
          case '+':
            event.preventDefault();
            reactFlowInstance.current?.zoomIn();
            return;
            
          case '-':
            event.preventDefault();
            reactFlowInstance.current?.zoomOut();
            return;
            
          case '0':
            event.preventDefault();
            reactFlowInstance.current?.fitView({ padding: fitViewPadding });
            return;
            
          case 'f':
            if (event.shiftKey) {
              event.preventDefault();
              reactFlowInstance.current?.fitView({ padding: fitViewPadding });
            }
            return;
            
          case 'g':
            event.preventDefault();
            if (event.shiftKey) {
              // Ctrl+Shift+G: Ungroup selected group nodes
              const currentStore = useWorkflowStore.getState();
              const selectedGroupNodes = currentStore.nodes.filter(n => 
                n.selected && (n.type === 'group' || (n.type === 'custom' && n.data?.originalType === 'group'))
              );
              selectedGroupNodes.forEach(groupNode => {
                currentStore.ungroupNode(groupNode.id);
              });
            } else {
              // Ctrl+G: Group selected nodes
              useWorkflowStore.getState().groupSelectedNodes();
            }
            saveToHistory();
            return;
        }
      }

      // Tab: Open node palette
      if (event.key === 'Tab') {
        event.preventDefault();
        setIsPaletteOpen(true);
        return;
      }

      // T: Tidy up / auto-layout (when not in input)
      if (event.key.toLowerCase() === 't' && !cmdOrCtrl && !event.shiftKey) {
        event.preventDefault();
        autoLayout?.();
        return;
      }

      // Handle non-Ctrl/Cmd shortcuts that should always work
      if (event.shiftKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        const rect = reactFlowWrapper.current?.getBoundingClientRect();
        if (rect) {
          const centerPosition = getViewportCenter(rect, reactFlowInstance.current);
          if (centerPosition) {
            addNode(createStickyNote(centerPosition));
            saveToHistory();
          }
        }
        return;
      }

      // Shift+E / Shift+R: Expand all / Reduce all
      if (event.shiftKey && !cmdOrCtrl) {
        const keyLower = event.key.toLowerCase();
        if (keyLower === 'e') {
          event.preventDefault();
          useWorkflowStore.getState().expandAll();
          saveToHistory();
          return;
        }
        if (keyLower === 'r') {
          event.preventDefault();
          useWorkflowStore.getState().reduceAll();
          saveToHistory();
          return;
        }
      }

      // Handle shortcuts that only work when something is selected
      if (!hasSelection) {
        return;
      }

      // Selection-based shortcuts
      if (cmdOrCtrl) {
        switch (event.key.toLowerCase()) {
          case 'c':
            event.preventDefault();
            useWorkflowStore.getState().copy();
            return;
          case 'x':
            event.preventDefault();
            useWorkflowStore.getState().cut();
            return;
          case 'v':
            event.preventDefault();
            useWorkflowStore.getState().paste();
            return;
          case 'd':
            event.preventDefault();
            useWorkflowStore.getState().duplicate();
            return;
        }
      } else {
        const key = event.key;
        const keyCode = event.keyCode || event.which;
        
        // Handle Delete key and Backspace
        if (key === 'Delete' || keyCode === 46 || key === 'Backspace' || keyCode === 8) {
          event.preventDefault();
          event.stopPropagation();
          handleDelete();
          return;
        }
        
        // Handle Escape - clear selections via store
        if (event.key === 'Escape') {
          event.preventDefault();
          const currentNodes = useWorkflowStore.getState().nodes;
          const currentEdges = useWorkflowStore.getState().edges;
          useWorkflowStore.getState().setNodes(currentNodes.map(n => ({ ...n, selected: false })));
          useWorkflowStore.getState().setEdges(currentEdges.map(e => ({ ...e, selected: false })));
          return;
        }
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
        isMultiSelectMode.current = false;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);
    
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    nodes,
    edges,
    reactFlowInstance,
    reactFlowWrapper,
    fitViewPadding,
    onSave,
    exportWorkflow,
    markClean,
    addNode,
    saveToHistory,
    handleDelete,
    autoLayout,
    setIsPaletteOpen,
    closePanel,
  ]);

  return { isMultiSelectMode, handleDelete };
}