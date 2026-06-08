/**
 * Context menu actions hook
 * Handles context menu action → effect mapping
 * 
 * NOTE: This hook uses getState() inside callbacks because these are event handlers
 * that need the current state at invocation time, not the state at render time.
 * This is a valid pattern for event handlers.
 */
import { useCallback, type RefObject } from 'react';
import type { Edge, ReactFlowInstance } from '@xyflow/react';
import { useWorkflowStore } from '../stores/workflowStore';
import { useModelStore, nodeExistsInOtherViews } from '../stores/modelStore';
import { resolveVisibleSets } from '../stores/viewDerived';
import type { AppNode, AppEdge } from '../types/workflow';
import {
  getSnappedCanvasPosition,
  createStickyNote,
} from '../components/WorkflowCanvas/helpers';
import { DEFAULT_STICKY_NOTE_COLOR } from '../constants/colors';

/** Grouped refs for context menu actions */
export interface ContextMenuRefs {
  reactFlowInstance: RefObject<ReactFlowInstance<AppNode, AppEdge> | null>;
  isDeletingRef: RefObject<boolean>;
}

/** Grouped UI state setters */
export interface ContextMenuUI {
  setIsPaletteOpen: (open: boolean) => void;
  setContextMenuAddPosition: (pos: { x: number; y: number } | null) => void;
  setAutoConnectSourceNodeId: (id: string | null) => void;
  setContextMenuTargetGroupId: (id: string | null) => void;
  handleEdgeDelete: (edgeId: string) => void;
}

/** Grouped actions */
export interface ContextMenuActions {
  addNode: (node: AppNode) => void;
  updateNode: (id: string, updates: Partial<AppNode>) => void;
  saveToHistory: () => void;
  autoLayout: () => void;
  closeMenu: () => void;
}

/** Dialog callbacks */
export interface ContextMenuDialogs {
  openGroupDeleteDialog: (groupId: string, isMultiView: boolean) => void;
  openNodeDeleteDialog: (
    nodeIds: string[],
    totalViewCount: number,
    connectedEdgesCount: number,
    associatedChildViewsCount: number,
    cascadingNodesCount: number,
    cascadingEdgesCount: number
  ) => void;
  openColorPicker: (nodeIds: string[], currentColor: string, position: { x: number; y: number }) => void;
}

export interface UseContextMenuActionsOptions {
  refs: ContextMenuRefs;
  ui: ContextMenuUI;
  actions: ContextMenuActions;
  dialogs: ContextMenuDialogs;
  state: {
    nodes: AppNode[];
    edges: Edge[];
  };
  config: {
    selectionClearDelayMs: number;
  };
}

export interface UseContextMenuActionsReturn {
  handleContextMenuAction: (action: string) => void;
  handlePaneContextMenu: (event: MouseEvent | React.MouseEvent) => void;
  handleNodeContextMenu: (event: React.MouseEvent, node: AppNode) => void;
  handleEdgeContextMenu: (event: React.MouseEvent, edge: Edge) => void;
}

/**
 * Hook for handling context menu actions
 * Centralizes all context menu action → effect logic
 */
export function useContextMenuActions(
  options: UseContextMenuActionsOptions
): UseContextMenuActionsReturn {
  const { refs, ui, actions, dialogs, config } = options;
  const { reactFlowInstance, isDeletingRef } = refs;
  const { setIsPaletteOpen, setContextMenuAddPosition, setAutoConnectSourceNodeId, setContextMenuTargetGroupId, handleEdgeDelete } = ui;
  const { addNode, saveToHistory, autoLayout, closeMenu } = actions;
  const { openGroupDeleteDialog, openNodeDeleteDialog, openColorPicker } = dialogs;
  const { selectionClearDelayMs } = config;

  // Get store actions - these are stable references
  const { 
    openMenu, 
    setNodes,
    setEdges,
    copy, 
    paste, 
    duplicate, 
    delete: deleteSelected,
    expandAll,
    reduceAll,
    ungroupNode, 
    groupSelectedNodes, 
    collapseGroup, 
    collapseC4Node, 
    expandC4Node, 
    expandCollapsedNode,
    detachNodeFromGroup,
    recordNavEntry,
    rederiveFromModel,
    setPendingInlineEditNodeId,
    setPendingEdgeLabelEditId,
  } = useWorkflowStore();

  const handlePaneContextMenu = useCallback((event: MouseEvent | React.MouseEvent) => {
    event.preventDefault();
    // Read current state at event time
    const { nodes, edges } = useWorkflowStore.getState();
    const hasNodeSelection = nodes.some(node => node.selected);
    const hasEdgeSelection = edges.some(edge => edge.selected);
    const hasSelection = hasNodeSelection || hasEdgeSelection;
    const menuType = hasSelection ? 'selection' : 'global';
    openMenu(menuType, { x: event.clientX, y: event.clientY });
  }, [openMenu]);

  const handleNodeContextMenu = useCallback((event: React.MouseEvent, node: AppNode) => {
    event.preventDefault();
    // Read current state at event time
    const { nodes } = useWorkflowStore.getState();
    
    const currentlySelectedNodes = nodes.filter(n => n.selected);
    const hasMultipleSelection = currentlySelectedNodes.length > 1;
    const isThisNodeSelected = currentlySelectedNodes.some(n => n.id === node.id);
    
    if (hasMultipleSelection) {
      openMenu('selection', { x: event.clientX, y: event.clientY });
      return;
    }
    
    if (!isThisNodeSelected) {
      setNodes(nodes.map(n => ({ ...n, selected: n.id === node.id })));
    }

    // Emit specialised menu types for group and collapsed-group nodes
    if (node.type === 'collapsed-group') {
      openMenu('collapsed-group', { x: event.clientX, y: event.clientY }, node.id);
    } else if (node.type === 'group') {
      openMenu('group', { x: event.clientX, y: event.clientY }, node.id);
    } else {
      openMenu('node', { x: event.clientX, y: event.clientY }, node.id);
    }
  }, [openMenu, setNodes]);

  const handleEdgeContextMenu = useCallback((event: React.MouseEvent, edge: Edge) => {
    event.preventDefault();
    // Read current state at event time
    const { edges } = useWorkflowStore.getState();
    const isEdgeSelected = edges.find(e => e.id === edge.id)?.selected;
    if (!isEdgeSelected) {
      setEdges(edges.map(e => ({ ...e, selected: e.id === edge.id })));
    }
    openMenu('edge', { x: event.clientX, y: event.clientY }, edge.id);
  }, [openMenu, setEdges]);

  const handleContextMenuAction = useCallback((action: string) => {
    // Read current state at action time
    const { nodes, edges, contextMenu } = useWorkflowStore.getState();
    
    switch (action) {
      case 'add-node':
        setContextMenuAddPosition(contextMenu.position);
        if (contextMenu.menuType === 'node' && contextMenu.id) {
          setAutoConnectSourceNodeId(contextMenu.id);
        } else if (contextMenu.menuType === 'selection') {
          const selectedNodes = nodes.filter(node => node.selected);
          if (selectedNodes.length === 1) {
            setAutoConnectSourceNodeId(selectedNodes[0].id);
          } else {
            setAutoConnectSourceNodeId(null);
          }
        } else {
          setAutoConnectSourceNodeId(null);
        }
        setIsPaletteOpen(true);
        break;
        
      case 'add-sticky':
        if (contextMenu.position) {
          const snappedPosition = getSnappedCanvasPosition(
            contextMenu.position.x,
            contextMenu.position.y,
            reactFlowInstance.current
          );
          if (snappedPosition) {
            addNode(createStickyNote(snappedPosition));
            saveToHistory();
          }
        }
        break;
        
      case 'select-all':
        setNodes(nodes.map(node => ({ ...node, selected: true })));
        break;
        
      case 'clear-selection':
        setNodes(nodes.map(node => ({ ...node, selected: false })));
        setEdges(edges.map(edge => ({ ...edge, selected: false })));
        break;
        
      case 'tidy-up':
        autoLayout();
        break;
        
      case 'expand-all':
        expandAll();
        saveToHistory();
        break;
        
      case 'reduce-all':
        reduceAll();
        saveToHistory();
        break;
        
      case 'copy':
        copy();
        break;
        
      case 'paste':
        paste();
        break;
        
      case 'duplicate':
        duplicate();
        break;
        
      case 'rename': {
        const { contextMenu: cm } = useWorkflowStore.getState();
        const targetId = cm.id;
        if (cm.menuType === 'edge') {
          // Inline edge label edit
          if (targetId) {
            setPendingEdgeLabelEditId(targetId);
          }
        } else if (targetId) {
          setPendingInlineEditNodeId(targetId);
        } else {
          // Fallback: rename the first selected node
          const selectedNodesList = nodes.filter(n => n.selected);
          if (selectedNodesList.length > 0 && selectedNodesList[0]) {
            setPendingInlineEditNodeId(selectedNodesList[0].id);
          }
        }
        closeMenu();
        break;
      }
      
      case 'change-color': {
        const selectedStickyNoteNodes = nodes.filter(
          node => node.selected && node.type === 'sticky-note'
        );
        if (selectedStickyNoteNodes.length > 0) {
          const currentColor = (selectedStickyNoteNodes[0].data as Record<string, unknown>)?.color as string || DEFAULT_STICKY_NOTE_COLOR;
          const nodeIds = selectedStickyNoteNodes.map(n => n.id);
          const position = contextMenu.position || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
          openColorPicker(nodeIds, currentColor, position);
        }
        closeMenu();
        break;
      }
      
      case 'add-node-here': {
        // Used by the group context menu: open palette and attach created node inside this group
        const { contextMenu: cm } = useWorkflowStore.getState();
        if (cm.id && cm.position) {
          setContextMenuTargetGroupId(cm.id);
          setContextMenuAddPosition(cm.position);
          setAutoConnectSourceNodeId(null);
          setIsPaletteOpen(true);
        }
        closeMenu();
        break;
      }

      case 'group': {
        groupSelectedNodes();
        saveToHistory();
        break;
      }
      
      case 'ungroup': {
        const selectedNodes = nodes.filter(n => n.selected);
        
        const groupNodes = selectedNodes.filter(node => 
          node.type === 'group'
        );
        
        const groupedNodes = selectedNodes.filter(node => 
          node.parentId && node.type !== 'group'
        );
        
        groupNodes.forEach(groupNode => {
          ungroupNode(groupNode.id);
        });
        
        if (groupedNodes.length > 0) {
          const updatedNodes = nodes.map(node => {
            if (groupedNodes.some(gn => gn.id === node.id)) {
              const getAbsolutePosition = (n: AppNode): { x: number; y: number } => {
                if (!n.parentId) return { x: n.position.x, y: n.position.y };
                const parent = nodes.find(p => p.id === n.parentId);
                if (!parent) return { x: n.position.x, y: n.position.y };
                const parentAbs = getAbsolutePosition(parent as AppNode);
                return { x: parentAbs.x + n.position.x, y: parentAbs.y + n.position.y };
              };
              
              const absolutePos = getAbsolutePosition(node as AppNode);
              return {
                ...node,
                parentId: undefined,
                position: absolutePos,
                extent: undefined
              };
            }
            return node;
          });
          
          setNodes(updatedNodes);
        }
        
        saveToHistory();
        break;
      }
      
      case 'detach': {
        const nodeToDetach = nodes.find(node => 
          node.selected && node.parentId
        );
        
        if (nodeToDetach) {
          detachNodeFromGroup(nodeToDetach.id);
          saveToHistory();
        }
        break;
      }
      
      case 'collapse': {
        const selectedNode = nodes.find(node => node.selected);

        if (selectedNode) {
          if (selectedNode.data?.c4Level && selectedNode.data?.children && 
              Array.isArray(selectedNode.data.children) && selectedNode.data.children.length > 0) {
            collapseC4Node(selectedNode.id);
          } else if (selectedNode.type === 'group') {
            collapseGroup(selectedNode.id);
          }

          saveToHistory();
        }
        break;
      }
      
      case 'expand': {
        const selectedNode = nodes.find(node => node.selected);

        if (selectedNode) {
          if (selectedNode.data?.c4Level && selectedNode.data?.collapsed) {
            expandC4Node(selectedNode.id);
          } else if (selectedNode.type === 'collapsed-group') {
            expandCollapsedNode(selectedNode.id);
          }

          saveToHistory();
        }
        break;
      }
      
      case 'delete': {
        const { contextMenu: cm } = useWorkflowStore.getState();
        // Edge deletion via context menu
        if (cm.menuType === 'edge' && cm.id) {
          handleEdgeDelete(cm.id);
          closeMenu();
          break;
        }

        const selectedNodeIds = nodes.filter(n => n.selected).map(n => n.id);
        
        // Check if any selected node is a group
        const selectedGroup = nodes.find(n =>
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
            saveToHistory();
            return;
          }

          openGroupDeleteDialog(selectedGroup.id, isMultiView);
          return;
        }

        // Show node delete dialog for all selected non-group nodes to confirm deletion safely
        const { views, activeViewId, viewConfig, nodeToChildView } = useModelStore.getState();
        const modelNodes = useModelStore.getState().nodes;
        const modelEdges = useModelStore.getState().edges;

        const nonGroupSelected = selectedNodeIds.filter(id => {
          const node = nodes.find(n => n.id === id);
          return node && node.type !== 'group' && node.type !== 'collapsed-group';
        });

        if (nonGroupSelected.length > 0) {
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

          // Determine dying views
          const dyingViews = new Set<string>();
          const queue: string[] = [];
          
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
            if (!survivingNodes.has(id) && !nonGroupSelected.includes(id)) {
              exclusivelyOwnedNodes.add(id);
            }
          }
          
          const cascadingNodesCount = exclusivelyOwnedNodes.size;

          // Cascade Edges
          const explicitEdgesCount = edges.filter(
            e => nonGroupSelected.includes(e.source) || nonGroupSelected.includes(e.target)
          ).length;
          
          const explicitEdgesSet = new Set(
            edges
              .filter(e => nonGroupSelected.includes(e.source) || nonGroupSelected.includes(e.target))
              .map(e => e.id)
          );

          // We must use 'modelEdges' here because the React Flow edges array won't have the deeply cascading hidden edges.
          // The explicit edges logic can still use 'edges' and 'nonGroupSelected' reliably.
          const cascadingEdgesCount = Object.values(modelEdges).filter(
            e => !explicitEdgesSet.has(e.id) && 
                 (exclusivelyOwnedNodes.has(e.source.nodeId) || exclusivelyOwnedNodes.has(e.dest.nodeId))
          ).length;

          openNodeDeleteDialog(
            selectedNodeIds,
            totalViewCount,
            explicitEdgesCount,
            associatedChildViewsCount,
            cascadingNodesCount,
            cascadingEdgesCount
          );
          closeMenu();
          return;
        }
        
        // Perform delete
        isDeletingRef.current = true;
        deleteSelected();
        saveToHistory();
        
        // Reset deletion flag after a brief delay
        setTimeout(() => {
          isDeletingRef.current = false;
        }, selectionClearDelayMs);
        
        closeMenu();
        break;
      }

      case 'drill': {
        const { contextMenu: cm } = useWorkflowStore.getState();
        const nodeId = cm.id;
        if (nodeId) {
          const { activeViewId } = useModelStore.getState();
          recordNavEntry(activeViewId);
          useModelStore.getState().openChildView(nodeId);
          rederiveFromModel();
        }
        closeMenu();
        break;
      }
    }
  }, [
    reactFlowInstance,
    isDeletingRef,
    selectionClearDelayMs,
    addNode,
    saveToHistory,
    autoLayout,
    closeMenu,
    setIsPaletteOpen,
    setContextMenuAddPosition,
    setAutoConnectSourceNodeId,
    setContextMenuTargetGroupId,
    handleEdgeDelete,
    openGroupDeleteDialog,
    openNodeDeleteDialog,
    openColorPicker,
    setPendingInlineEditNodeId,
    setPendingEdgeLabelEditId,
    setNodes,
    setEdges,
    copy,
    paste,
    duplicate,
    deleteSelected,
    expandAll,
    reduceAll,
    groupSelectedNodes,
    ungroupNode,
    detachNodeFromGroup,
    collapseGroup,
    collapseC4Node,
    expandC4Node,
    expandCollapsedNode,
    recordNavEntry,
    rederiveFromModel,
  ]);

  return {
    handleContextMenuAction,
    handlePaneContextMenu,
    handleNodeContextMenu,
    handleEdgeContextMenu,
  };
}
