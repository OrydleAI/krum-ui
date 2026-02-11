import { create } from 'zustand';
import type { Node, Edge, Viewport, NodeChange, EdgeChange, Connection } from '@xyflow/react';
import { applyNodeChanges, applyEdgeChanges, addEdge as rfAddEdge, MarkerType } from '@xyflow/react';
import type { 
  WorkflowJSON, 
  ClipboardData,
  StickyNote,
  AppNode,
  AppEdge
} from '../types/workflow';
import { createClipboardActions } from './modules/clipboardActions';
import { createGroupActions } from './modules/groupActions';
import { createStickyNoteActions } from './modules/stickyNoteActions';
import { createHistoryActions } from './modules/historyActions';
import { createWorkflowActions } from './modules/workflowActions';
import { getNodeDimensions } from '../utils/nodeDimensions';
import { GRID_SIZE } from '../utils/grid';
import { GROUP_PADDING } from '../constants/canvas';
import { debugLog } from '../utils/debugLog';

interface HistoryState {
  nodes: AppNode[];
  edges: AppEdge[];
  viewport: Viewport;
  stickyNotes: StickyNote[];
}

interface ContextMenuState {
  menuType: 'none' | 'node' | 'edge' | 'canvas' | 'sticky' | 'global' | 'selection';
  position: { x: number; y: number };
  id?: string; // ID of the node/edge/sticky note
}

interface WorkflowState {
  // Current state
  nodes: AppNode[];
  edges: AppEdge[];
  viewport: Viewport;
  stickyNotes: StickyNote[];
  selectedNodes: string[];
  selectedEdges: string[];
  selectedStickyNotes: string[];
  
  // Context menu state
  contextMenu: ContextMenuState;
  
  // Collapsed nodes storage (for restoring when expanding)
  hiddenNodes: Record<string, AppNode[]>; // groupId -> hidden nodes
  hiddenEdges: Record<string, AppEdge[]>; // groupId -> hidden edges
  
  // History for undo/redo
  history: HistoryState[];
  historyIndex: number;
  maxHistorySize: number;
  
  // Clipboard
  clipboard: ClipboardData | null;
  
  // Auto-save
  lastSaved: number;
  isDirty: boolean;
  
  // UI preferences
  showNodeTypes: boolean;
  
  // Dragging state for history tracking
  wasDragging: boolean;
  
  // Actions
  setNodes: (nodes: AppNode[]) => void;
  setEdges: (edges: AppEdge[]) => void;
  setViewport: (viewport: Viewport) => void;
  addNode: (node: AppNode) => void;
  removeNode: (id: string) => void;
  updateNode: (id: string, updates: Partial<AppNode>) => void;
  addEdge: (edge: AppEdge) => void;
  removeEdge: (id: string) => void;
  forceRemoveEdge: (id: string) => void; // Bypass tunnel edge protection
  setSelectedNodes: (ids: string[]) => void;
  setSelectedEdges: (ids: string[]) => void;
  setSelectedStickyNotes: (ids: string[]) => void;
  
  // ReactFlow change handlers (single source of truth)
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (connection: Connection) => void;
  
  // Grouping actions
  groupSelectedNodes: () => void;
  ungroupNode: (groupId: string) => void;
  
  // Group collapse/expand actions
  collapseGroup: (groupId: string) => void;
  expandGroup: (groupId: string) => void;
  toggleGroupCollapse: (groupId: string) => void;
  expandCollapsedNode: (nodeId: string) => void;
  
  // Sticky note actions
  setStickyNotes: (notes: StickyNote[]) => void;
  addStickyNote: (note: StickyNote) => void;
  removeStickyNote: (id: string) => void;
  updateStickyNote: (id: string, updates: Partial<StickyNote>) => void;
  
  // Node attachment/detachment actions
  detachNodeFromGroup: (nodeId: string) => void;
  attachNodeToGroup: (nodeId: string, groupId: string) => void;
  
  // Group boundary management
  updateParentGroupBoundaries: (changedGroupId: string) => void;
  expandParentForChildGroup: (childGroupId: string) => void;

  // Context menu actions
  openMenu: (type: ContextMenuState['menuType'], position: { x: number; y: number }, id?: string) => void;
  closeMenu: () => void;
  
  // History actions
  // ═══════════════════════════════════════════════════════════════════════════════
  // HISTORY CONVENTION:
  // Store mutations are ATOMIC and do NOT save history internally.
  // UI (WorkflowCanvas/hooks) orchestrates composite actions and calls saveToHistory()
  // once per user-perceived action.
  //
  // EXCEPTIONS (store-managed history):
  //   • onNodesChange: saves history on drag-end (dragging: true → false)
  //   • onConnect: saves history after edge creation
  //
  // DO NOT add saveToHistory() to other store actions. See Rule 3.3 in rulebook.md.
  // ═══════════════════════════════════════════════════════════════════════════════
  saveToHistory: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  
  // Clipboard actions
  copy: (nodeIds?: string[], edgeIds?: string[], stickyNoteIds?: string[]) => void;
  paste: (position?: { x: number; y: number }) => void;
  cut: (nodeIds?: string[], edgeIds?: string[], stickyNoteIds?: string[]) => void;
  duplicate: (nodeIds?: string[], edgeIds?: string[], stickyNoteIds?: string[]) => void;
  delete: () => void;

  // Add Node and Connect
  addNodeAndConnect: (sourceNodeId: string) => void;

  // Workflow import/export
  exportToJSON: () => WorkflowJSON;
  importFromJSON: (json: WorkflowJSON) => void;
  importWorkflow: (workflow: WorkflowJSON) => void;
  exportWorkflow: () => WorkflowJSON;
  resetWorkflow: () => void;
  
  // Helper functions
  getNodeByLabel: (label: string) => AppNode | undefined;
  getNodeLabelById: (id: string) => string;

  // Group actions (from modules)
  constrainChildGroupWithinParent: (childGroupId: string) => void;

  // C4 hierarchical collapse/expand
  collapseC4Node: (nodeId: string) => void;
  expandC4Node: (nodeId: string) => void;
  expandAll: () => void;
  reduceAll: () => void;
  attachNodeToParent: (nodeId: string, parentId: string) => void;
  
  // Utility
  markDirty: () => void;
  markClean: () => void;
  
  // UI preference actions
  setShowNodeTypes: (show: boolean) => void;
  toggleShowNodeTypes: () => void;
}

const initialViewport: Viewport = { x: 0, y: 0, zoom: 1 };

// Boundary expansion/shrink constants
// MIN_PADDING: Minimum distance from group edge to any child node (enforced on all 4 sides)
const MIN_PADDING = GROUP_PADDING;
const SHRINK_THRESHOLD_MULTIPLIER = 1; // Shrink when difference > 1 grid step

interface PositionChange {
  id: string;
  position?: { x: number; y: number };
  dragging?: boolean;
}

/**
 * Expand group boundaries when child nodes are dragged near or outside edges.
 * Inline version for use in store actions.
 */
function expandGroupBoundariesInline(nodes: AppNode[], positionChanges: PositionChange[]): AppNode[] {
  let modifiedNodes = [...nodes];

  positionChanges.forEach((change) => {
    const movingNode = nodes.find((n) => n.id === change.id);
    if (!movingNode || !movingNode.parentId || !change.position) return;

    const parentGroup = nodes.find(
      (n) => n.id === movingNode.parentId && n.type === 'group'
    );
    if (!parentGroup) return;

    const groupWidth = typeof parentGroup.style?.width === 'number' ? parentGroup.style.width : 300;
    const groupHeight = typeof parentGroup.style?.height === 'number' ? parentGroup.style.height : 200;
    const { width: nodeWidth, height: nodeHeight } = getNodeDimensions(movingNode);

    // Calculate node boundaries relative to group
    const nodeRight = change.position.x + nodeWidth;
    const nodeBottom = change.position.y + nodeHeight;
    const nodeLeft = change.position.x;
    const nodeTop = change.position.y;

    let newWidth = groupWidth;
    let newHeight = groupHeight;
    const positionAdjustment = { x: 0, y: 0 };

    // Check right boundary - ensure MIN_PADDING from edge
    if (nodeRight > groupWidth - MIN_PADDING) {
      newWidth = nodeRight + MIN_PADDING;
      newWidth = Math.ceil(newWidth / GRID_SIZE) * GRID_SIZE;
    }

    // Check bottom boundary - ensure MIN_PADDING from edge
    if (nodeBottom > groupHeight - MIN_PADDING) {
      newHeight = nodeBottom + MIN_PADDING;
      newHeight = Math.ceil(newHeight / GRID_SIZE) * GRID_SIZE;
    }

    // Check left boundary - ensure MIN_PADDING from edge
    if (nodeLeft < MIN_PADDING) {
      const expansion = MIN_PADDING - nodeLeft;
      const gridExpansion = Math.ceil(expansion / GRID_SIZE) * GRID_SIZE;
      newWidth += gridExpansion;
      positionAdjustment.x = -gridExpansion;

      // Update all child positions
      modifiedNodes = modifiedNodes.map((node) => {
        if (node.parentId === parentGroup.id) {
          return {
            ...node,
            position: {
              x: node.position.x + gridExpansion,
              y: node.position.y,
            },
          };
        }
        return node;
      });
    }

    // Check top boundary - ensure MIN_PADDING from edge
    if (nodeTop < MIN_PADDING) {
      const expansion = MIN_PADDING - nodeTop;
      const gridExpansion = Math.ceil(expansion / GRID_SIZE) * GRID_SIZE;
      newHeight += gridExpansion;
      positionAdjustment.y = -gridExpansion;

      // Update all child positions
      modifiedNodes = modifiedNodes.map((node) => {
        if (node.parentId === parentGroup.id) {
          return {
            ...node,
            position: {
              x: node.position.x,
              y: node.position.y + gridExpansion,
            },
          };
        }
        return node;
      });
    }

    // Update the group if boundaries changed
    if (
      newWidth !== groupWidth ||
      newHeight !== groupHeight ||
      positionAdjustment.x !== 0 ||
      positionAdjustment.y !== 0
    ) {
      modifiedNodes = modifiedNodes.map((node) => {
        if (node.id === parentGroup.id) {
          return {
            ...node,
            position: {
              x: node.position.x + positionAdjustment.x,
              y: node.position.y + positionAdjustment.y,
            },
            style: {
              ...node.style,
              width: newWidth,
              height: newHeight,
            },
          };
        }
        return node;
      });
    }
  });

  return modifiedNodes;
}

/**
 * Shrink group boundaries when child nodes are moved away from edges.
 * Inline version for use in store actions.
 */
function shrinkGroupBoundariesInline(nodes: AppNode[], positionChanges: PositionChange[]): AppNode[] {
  let modifiedNodes = [...nodes];

  // Get all unique group IDs that have children that moved
  const affectedGroupIds = new Set<string>();
  positionChanges.forEach((change) => {
    const movingNode = nodes.find((n) => n.id === change.id);
    if (movingNode?.parentId) {
      const parentGroup = nodes.find(
        (n) => n.id === movingNode.parentId && n.type === 'group'
      );
      if (parentGroup) {
        affectedGroupIds.add(parentGroup.id);
      }
    }
  });

  // Check each affected group for potential shrinking
  affectedGroupIds.forEach((groupId) => {
    const groupNode = modifiedNodes.find((n) => n.id === groupId);
    if (!groupNode) return;

    const children = modifiedNodes.filter((n) => n.parentId === groupId);
    if (children.length === 0) return;

    // Calculate the bounding box of all children
    const childBounds = children.map((child) => {
      const { width, height } = getNodeDimensions(child);
      const absoluteX = groupNode.position.x + child.position.x;
      const absoluteY = groupNode.position.y + child.position.y;

      return {
        id: child.id,
        absoluteX,
        absoluteY,
        relativeX: child.position.x,
        relativeY: child.position.y,
        width,
        height,
      };
    });

    const minAbsoluteX = Math.min(...childBounds.map((b) => b.absoluteX));
    const minAbsoluteY = Math.min(...childBounds.map((b) => b.absoluteY));
    const maxAbsoluteX = Math.max(...childBounds.map((b) => b.absoluteX + b.width));
    const maxAbsoluteY = Math.max(...childBounds.map((b) => b.absoluteY + b.height));

    // Calculate optimal group position with MIN_PADDING on all sides
    const newGroupX = minAbsoluteX - MIN_PADDING;
    const newGroupY = minAbsoluteY - MIN_PADDING;
    
    // Snap group position to grid
    const gridAlignedGroupX = Math.floor(newGroupX / GRID_SIZE) * GRID_SIZE;
    const gridAlignedGroupY = Math.floor(newGroupY / GRID_SIZE) * GRID_SIZE;
    
    // Calculate required group size with MIN_PADDING on all sides
    const contentWidth = maxAbsoluteX - minAbsoluteX;
    const contentHeight = maxAbsoluteY - minAbsoluteY;
    const requiredWidth = contentWidth + (MIN_PADDING * 2);
    const requiredHeight = contentHeight + (MIN_PADDING * 2);

    // Snap to grid
    const gridAlignedWidth = Math.ceil(requiredWidth / GRID_SIZE) * GRID_SIZE;
    const gridAlignedHeight = Math.ceil(requiredHeight / GRID_SIZE) * GRID_SIZE;

    const currentWidth = typeof groupNode.style?.width === 'number' ? groupNode.style.width : 300;
    const currentHeight = typeof groupNode.style?.height === 'number' ? groupNode.style.height : 200;

    // Only shrink if the new size is significantly smaller
    const shrinkThreshold = GRID_SIZE * SHRINK_THRESHOLD_MULTIPLIER;
    const shouldShrinkWidth =
      gridAlignedWidth < currentWidth - shrinkThreshold &&
      gridAlignedWidth >= requiredWidth;
    const shouldShrinkHeight =
      gridAlignedHeight < currentHeight - shrinkThreshold &&
      gridAlignedHeight >= requiredHeight;

    if (shouldShrinkWidth || shouldShrinkHeight) {
      const finalWidth = shouldShrinkWidth
        ? Math.max(gridAlignedWidth, requiredWidth)
        : currentWidth;
      const finalHeight = shouldShrinkHeight
        ? Math.max(gridAlignedHeight, requiredHeight)
        : currentHeight;

      modifiedNodes = modifiedNodes.map((node) => {
        if (node.id === groupId) {
          return {
            ...node,
            position: {
              x: gridAlignedGroupX,
              y: gridAlignedGroupY,
            },
            style: {
              ...node.style,
              width: finalWidth,
              height: finalHeight,
            },
          };
        } else if (node.parentId === groupId) {
          // Recalculate child positions
          const childBound = childBounds.find((b) => b.id === node.id);
          if (childBound) {
            return {
              ...node,
              position: {
                x: childBound.absoluteX - gridAlignedGroupX,
                y: childBound.absoluteY - gridAlignedGroupY,
              },
            };
          }
        }
        return node;
      });
    }
  });

  return modifiedNodes;
}

export const useWorkflowStore = create<WorkflowState>((set, get) => ({
  // Initial state
  nodes: [],
  edges: [],
  viewport: initialViewport,
  stickyNotes: [],
  selectedNodes: [],
  selectedEdges: [],
  selectedStickyNotes: [],
  
  // Dragging state for history tracking
  wasDragging: false,
  
  // Context menu state
  contextMenu: {
    menuType: 'none',
    position: { x: 0, y: 0 },
    id: undefined,
  },
  
  hiddenNodes: {},
  hiddenEdges: {},
  
  history: [],
  historyIndex: -1,
  maxHistorySize: 50,
  
  clipboard: null,
  
  lastSaved: Date.now(),
  isDirty: false,
  
  // UI preferences
  showNodeTypes: true,
  
  // Actions
  setNodes: (nodes) => set({ nodes, isDirty: true }),
  setEdges: (edges) => set({ edges, isDirty: true }),
  setViewport: (viewport) => set({ viewport }),
  addNode: (node) => set((state) => ({ nodes: [...state.nodes, node], isDirty: true })),
  removeNode: (id) => set((state) => {
    const nodeToRemove = state.nodes.find((n) => n.id === id);
    if (!nodeToRemove) return state;

    // Helper to get absolute position of a node by traversing parent chain
    const getAbsolutePosition = (node: Node): { x: number; y: number } => {
      if (!node.parentId) {
        return { x: node.position.x, y: node.position.y };
      }
      const parent = state.nodes.find((n) => n.id === node.parentId);
      if (!parent) {
        return { x: node.position.x, y: node.position.y };
      }
      const parentAbsolute = getAbsolutePosition(parent);
      return {
        x: parentAbsolute.x + node.position.x,
        y: parentAbsolute.y + node.position.y
      };
    };

    // If removing a group node, we need to handle its children
    if (nodeToRemove.type === 'group' || (nodeToRemove.type === 'custom' && nodeToRemove.data?.originalType === 'group')) {
      // Find all direct child nodes
      const childNodes = state.nodes.filter((n) => n.parentId === id);
      
      if (childNodes.length > 0) {
        // Update direct child nodes to remove their parent reference and convert to absolute positions
        // Grandchildren and deeper descendants keep their relative parent references
        const updatedNodes = state.nodes.map((node) => {
          if (node.parentId === id) {
            // Only direct children get unparented - calculate their absolute position
            const absolutePos = getAbsolutePosition(node);
            
            return {
              ...node,
              parentId: undefined, // Remove parent reference
              position: absolutePos, // Set absolute position
              extent: undefined // Remove extent constraint
            };
          }
          return node;
        }).filter((n) => n.id !== id); // Remove the group node itself
        
        return { 
          nodes: updatedNodes, 
          isDirty: true 
        };
      }
    }
    
    // For non-group nodes or groups with no children, just remove the node
    return { 
      nodes: state.nodes.filter((n) => n.id !== id), 
      isDirty: true 
    };
  }),
  updateNode: (id, updates) =>
    set((state) => ({
      nodes: state.nodes.map((n) => (n.id === id ? { ...n, ...updates } : n)),
      isDirty: true,
    })),
  addEdge: (edge) => set((state) => {
    // ⚠️ CRITICAL: Prevent duplicate edges (same source→target combination)
    const isDuplicate = state.edges.some(e => e.source === edge.source && e.target === edge.target);
    if (isDuplicate) {
      console.warn(`⚠️ Skipping duplicate edge: ${edge.source} → ${edge.target}`);
      return state;
    }
    return { edges: [...state.edges, edge], isDirty: true };
  }),
  removeEdge: (id) => set((state) => ({ edges: state.edges.filter((e) => e.id !== id), isDirty: true })),
  forceRemoveEdge: (id) => set((state) => ({ 
    edges: state.edges.filter((e) => e.id !== id), 
    isDirty: true 
  })),
  setSelectedNodes: (ids) => set({ selectedNodes: ids }),
  setSelectedEdges: (ids) => set({ selectedEdges: ids }),
  setSelectedStickyNotes: (ids) => set({ selectedStickyNotes: ids }),

  // ReactFlow change handlers - single source of truth
  onNodesChange: (changes: NodeChange[]) => {
    const state = get();
    
    // Apply changes using ReactFlow's applyNodeChanges
    let nextNodes = applyNodeChanges(changes, state.nodes) as AppNode[];
    
    // Track dragging state for history
    const positionChanges = changes.filter((change): change is NodeChange & { 
      type: 'position'; 
      id: string; 
      position?: { x: number; y: number }; 
      dragging?: boolean 
    } => change.type === 'position' && 'dragging' in change);
    
    const draggingChanges = positionChanges.filter(change => change.dragging === true);
    const droppedChanges = positionChanges.filter(change => change.dragging === false);
    
    // Handle group boundary expansion during dragging
    if (draggingChanges.length > 0) {
      nextNodes = expandGroupBoundariesInline(nextNodes, draggingChanges);
      
      // Collect affected parent groups that might need ancestor expansion
      const affectedParentGroupIds = new Set<string>();
      draggingChanges.forEach(change => {
        const movingNode = nextNodes.find(n => n.id === change.id);
        if (movingNode?.parentId) {
          const parentGroup = nextNodes.find(n => n.id === movingNode.parentId && n.type === 'group');
          if (parentGroup?.parentId) {
            // This parent has a grandparent - it needs ancestor chain expansion
            affectedParentGroupIds.add(parentGroup.id);
          }
        }
      });
      
      // Expand ancestor chain for any groups that have parents
      if (affectedParentGroupIds.size > 0) {
        // We need to update state first, then call ancestor expansion
        set({ nodes: nextNodes, isDirty: true, wasDragging: true });
        
        // Trigger ancestor expansion for each affected group
        affectedParentGroupIds.forEach(groupId => {
          get().expandParentForChildGroup(groupId);
        });
        return;
      }
      
      set({ nodes: nextNodes, isDirty: true, wasDragging: true });
      return;
    }
    
    // Handle drop: shrink boundaries + save history
    if (droppedChanges.length > 0 && state.wasDragging) {
      nextNodes = shrinkGroupBoundariesInline(nextNodes, droppedChanges);
      
      // Collect affected parent groups that might need ancestor shrinking
      const affectedParentGroupIdsForShrink = new Set<string>();
      droppedChanges.forEach(change => {
        const movedNode = nextNodes.find(n => n.id === change.id);
        if (movedNode?.parentId) {
          const parentGroup = nextNodes.find(n => n.id === movedNode.parentId && n.type === 'group');
          if (parentGroup?.parentId) {
            // This parent has a grandparent - it needs ancestor chain shrinking
            affectedParentGroupIdsForShrink.add(parentGroup.id);
          }
        }
      });
      
      // Handle collapsed group position tracking
      for (const change of droppedChanges) {
        if (!change.position) continue;
        
        const nodeIndex = nextNodes.findIndex(n => n.id === change.id);
        if (nodeIndex === -1) continue;
        
        const node = nextNodes[nodeIndex];
        const oldNode = state.nodes.find(n => n.id === node.id);
        
        if (
          node.data?.isCollapsed &&
          node.data?.originalType === 'group' &&
          node.data?.originalPosition &&
          oldNode
        ) {
          const deltaX = change.position.x - oldNode.position.x;
          const deltaY = change.position.y - oldNode.position.y;
          const currentOriginalPos = node.data.originalPosition as { x: number; y: number };
          
          nextNodes[nodeIndex] = {
            ...node,
            data: {
              ...node.data,
              originalPosition: {
                x: currentOriginalPos.x + deltaX,
                y: currentOriginalPos.y + deltaY
              }
            }
          };
        }
      }
      
      // Shrink ancestor chain for any groups that have parents
      if (affectedParentGroupIdsForShrink.size > 0) {
        // Update state first, then call ancestor shrinking
        set({ nodes: nextNodes, isDirty: true, wasDragging: false });
        
        // Trigger ancestor shrinking for each affected group
        affectedParentGroupIdsForShrink.forEach(groupId => {
          get().updateParentGroupBoundaries(groupId);
        });
        
        // EXCEPTION: Store-managed history for drag-end (see History Convention above)
        get().saveToHistory();
        return;
      }
      
      set({ nodes: nextNodes, isDirty: true, wasDragging: false });
      // EXCEPTION: Store-managed history for drag-end (see History Convention above)
      // Saves history only once on drop (dragging: true → false transition)
      get().saveToHistory();
      return;
    }
    
    // For all other changes (selection, remove, etc.)
    set({ nodes: nextNodes, isDirty: true });
    
    // Update selectedNodes based on node.selected state
    const selectedNodeIds = nextNodes.filter(n => n.selected).map(n => n.id);
    set({ selectedNodes: selectedNodeIds });
  },
  
  onEdgesChange: (changes: EdgeChange[]) => {
    const state = get();
    
    // Filter out removal changes for tunnel edges (protected edges)
    const filteredChanges = changes.filter(change => {
      if (change.type === 'remove') {
        const edge = state.edges.find(e => e.id === change.id);
        if (edge?.data?.isTunneled) {
          debugLog('EDGE', 'Preventing removal of tunnel edge', change.id);
          return false; // Don't allow removal of tunnel edges
        }
      }
      return true; // Allow all other changes
    });
    
    // Apply changes using ReactFlow's applyEdgeChanges
    const nextEdges = applyEdgeChanges(filteredChanges, state.edges);
    
    set({ edges: nextEdges, isDirty: true });
    
    // Update selectedEdges based on edge.selected state
    const selectedEdgeIds = nextEdges.filter(e => e.selected).map(e => e.id);
    set({ selectedEdges: selectedEdgeIds });
  },
  
  onConnect: (connection: Connection) => {
    const state = get();
    
    const newEdge: Edge = {
      ...connection,
      id: `edge-${Date.now()}`,
      type: (connection as Connection & { type?: string }).type || 'default',
      animated: false,
      style: { stroke: '#676767', strokeWidth: 2 },
      markerEnd: {
        type: MarkerType.Arrow,
        color: '#5a5a5d',
      },
    };
    
    const nextEdges = rfAddEdge(newEdge, state.edges);
    set({ edges: nextEdges, isDirty: true });
    // EXCEPTION: Store-managed history for edge connection (see History Convention above)
    get().saveToHistory();
  },

  // Context menu actions
  openMenu: (type, position, id) => set({
    contextMenu: {
      menuType: type,
      position,
      id,
    },
  }),
  closeMenu: () => set({
    contextMenu: {
      menuType: 'none',
      position: { x: 0, y: 0 },
      id: undefined,
    },
  }),

  addNodeAndConnect: (sourceNodeId: string) => {
    const { nodes, addNode, addEdge } = get();
    const sourceNode = nodes.find((n) => n.id === sourceNodeId);

    if (!sourceNode) {
      console.error("Source node not found for connection.");
      return;
    }

    const newNodeId = `node_${Date.now()}`;
    const timestamp = new Date().toLocaleTimeString('en-US', { hour12: false });
    const newNode: AppNode = {
      id: newNodeId,
      type: 'default',
      position: {
        x: sourceNode.position.x,
        y: sourceNode.position.y + (sourceNode.height || 100) + 50,
      },
      data: { label: `Node-${timestamp}` },
    };

    const newEdge: Edge = {
      id: `edge_${Date.now()}`,
      source: sourceNodeId,
      target: newNodeId,
      sourceHandle: 'bottom',
      targetHandle: 'top',
    };

    addNode(newNode);
    addEdge(newEdge);
  },

  // Grouping, history, clipboard, and other actions are spread below
  ...createGroupActions(set, get),
  ...createHistoryActions(set, get),
  ...createClipboardActions(set, get),
  ...createStickyNoteActions(set, get),
  ...createWorkflowActions(set, get),
  
  // C4 hierarchical collapse/expand
  collapseC4Node: (nodeId: string) => set((state) => {
    const nodes = state.nodes.map(node => {
      if (node.id === nodeId) {
        return {
          ...node,
          data: { ...node.data, collapsed: true }
        };
      }
      // Hide all descendants recursively
      const isDescendant = (checkId: string, ancestorId: string): boolean => {
        const parent = state.nodes.find(n => n.id === checkId);
        if (!parent) return false;
        const parentData = parent.data as { parentId?: string | null };
        if (parentData.parentId === ancestorId) return true;
        if (!parentData.parentId) return false;
        return isDescendant(parentData.parentId, ancestorId);
      };
      
      if (isDescendant(node.id, nodeId)) {
        return {
          ...node,
          data: { ...node.data, visible: false }
        };
      }
      return node;
    });
    
    return { nodes, isDirty: true };
  }),
  
  expandC4Node: (nodeId: string) => set((state) => {
    const nodes = state.nodes.map(node => {
      if (node.id === nodeId) {
        return {
          ...node,
          data: { ...node.data, collapsed: false }
        };
      }
      // Show immediate children
      const nodeData = node.data as { parentId?: string | null };
      if (nodeData.parentId === nodeId) {
        return {
          ...node,
          data: { ...node.data, visible: true }
        };
      }
      return node;
    });
    
    return { nodes, isDirty: true };
  }),

  expandAll: () => {
    // 1) Expand ALL collapsed groups (may be nested). Use a safety cap.
    const MAX_PASSES = 50;
    for (let i = 0; i < MAX_PASSES; i++) {
      const { nodes } = get();
      const collapsedGroup = nodes.find((n) => n?.data?.isCollapsed === true);
      if (!collapsedGroup) break;
      get().expandGroup(collapsedGroup.id);
    }

    // 2) Expand ALL C4 nodes and make them visible
    set((state) => {
      const nodes = state.nodes.map((node) => {
        if (!node.data?.c4Level) return node;
        return {
          ...node,
          data: { ...node.data, collapsed: false, visible: true },
        };
      });
      return { nodes, isDirty: true };
    });
  },

  reduceAll: () => {
    // 1) Collapse ALL groups. Use a safety cap.
    const MAX_PASSES = 50;
    for (let i = 0; i < MAX_PASSES; i++) {
      const { nodes } = get();
      const groupNode = nodes.find((n) => n.type === 'group' && n?.data?.isCollapsed !== true);
      if (!groupNode) break;
      get().collapseGroup(groupNode.id);
    }

    // 2) Collapse C4 hierarchy to roots (only roots visible)
    set((state) => {
      const nodes = state.nodes.map((node) => {
        if (!node.data?.c4Level) return node;

        const data = node.data as { parentId?: string | null; children?: string[] };
        const isRoot = !data.parentId || data.parentId === null;
        const hasChildren = Array.isArray(data.children) && data.children.length > 0;

        return {
          ...node,
          data: {
            ...node.data,
            collapsed: hasChildren ? true : node.data.collapsed,
            visible: isRoot,
          },
        };
      });
      return { nodes, isDirty: true };
    });
  },
  
  attachNodeToParent: (nodeId: string, parentId: string) => set((state) => {
    const nodes = state.nodes.map(node => {
      if (node.id === nodeId) {
        const parentNode = state.nodes.find(n => n.id === parentId);
        if (!parentNode) return node;
        
        return {
          ...node,
          data: { 
            ...node.data, 
            parentId,
          }
        };
      }
      
      // Update parent's children list
      if (node.id === parentId) {
        const nodeData = node.data as { children?: string[] };
        const newChildren = [...(nodeData.children || [])];
        if (!newChildren.includes(nodeId)) {
          newChildren.push(nodeId);
        }
        return {
          ...node,
          data: {
            ...node.data,
            children: newChildren
          }
        };
      }
      
      return node;
    });
    
    return { nodes, isDirty: true };
  }),

  // UI preference actions
  setShowNodeTypes: (show: boolean) => set({ showNodeTypes: show }),
  toggleShowNodeTypes: () => set((state) => ({ showNodeTypes: !state.showNodeTypes })),
  
  // These are aliases for actions in createWorkflowActions
  exportToJSON: () => get().exportWorkflow(),
  importFromJSON: (json) => get().importWorkflow(json),
  
  // Utility
  markDirty: () => set(() => ({
    isDirty: true
  })),
  
  markClean: () => set(() => ({
    isDirty: false,
    lastSaved: Date.now()
  })),
}));

// Expose store on window for debugging (development only)
if (typeof window !== 'undefined' && process.env.NODE_ENV === 'development') {
  (window as any).useWorkflowStore = useWorkflowStore;
  (window as any).__workflowStore = useWorkflowStore.getState;
}
