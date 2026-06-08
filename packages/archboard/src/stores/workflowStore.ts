import { create } from 'zustand';
import type { Node, Edge, Viewport, NodeChange, EdgeChange, Connection } from '@xyflow/react';
import { applyNodeChanges, applyEdgeChanges, addEdge as rfAddEdge, MarkerType } from '@xyflow/react';
import type { 
  LegacyWorkflowJSON, 
  WorkflowJSON,
  ClipboardData,
  StickyNote,
  AppNode,
  AppEdge,
  WorkflowNodeType,
  ModelNode,
  ModelEdge,
  WorkflowLayoutEntry,
  WorkflowPosition,
} from '../types/workflow';
import { createClipboardActions } from './modules/clipboardActions';
import { createGroupActions } from './modules/groupActions';
import { createStickyNoteActions } from './modules/stickyNoteActions';
import { createHistoryActions } from './modules/historyActions';
import { createWorkflowActions } from './modules/workflowActions';
import { useModelStore } from './modelStore';
import { deriveReactFlowNodes, deriveReactFlowEdges } from './viewDerived';
import { detectVersion, migrateV1ToV2 } from '../utils/modelMigration';
import { getNodeDimensions } from '../utils/nodeDimensions';
import { GRID_SIZE } from '../utils/grid';
import { GROUP_PADDING, GROUP_TOP_CLEARANCE } from '../constants/canvas';
import { debugLog } from '../utils/debugLog';
import {
  inferEdgeTypeFromHandleIds,
  normalizeSourceHandleId,
  normalizeTargetHandleId,
} from '../utils/edgeHandles';

interface ContextMenuState {
  menuType: 'none' | 'node' | 'edge' | 'canvas' | 'sticky' | 'global' | 'selection' | 'group' | 'collapsed-group';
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
  
  // Clipboard
  clipboard: ClipboardData | null;
  
  // Auto-save
  lastSaved: number;
  isDirty: boolean;
  
  // UI preferences
  showNodeTypes: boolean;
  
  // Dragging/resizing state for history tracking
  wasDragging: boolean;
  wasResizing: boolean;
  pendingEdgeLabelEditId: string | null;
  // When set to a node ID, that node's inline label editor should activate immediately.
  // Set by context menu rename action; cleared by the node component after activating.
  pendingInlineEditNodeId: string | null;
  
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
  onConnect: (connection: Connection) => string | null;
  setPendingEdgeLabelEditId: (edgeId: string | null) => void;
  setPendingInlineEditNodeId: (nodeId: string | null) => void;
  clearPendingInlineEditNodeId: () => void;
  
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

  // Derived group boundary refit
  refitGroups: () => void;
  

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
  importFromJSON: (json: WorkflowJSON | LegacyWorkflowJSON) => void;
  importWorkflow: (workflow: LegacyWorkflowJSON) => void;
  exportWorkflow: () => LegacyWorkflowJSON;
  resetWorkflow: () => void;
  
  // Helper functions
  getNodeByLabel: (label: string) => AppNode | undefined;
  getNodeLabelById: (id: string) => string;


  // C4 hierarchical collapse/expand
  collapseC4Node: (nodeId: string) => void;
  expandC4Node: (nodeId: string) => void;
  expandAll: () => void;
  reduceAll: () => void;
  attachNodeToParent: (nodeId: string, parentId: string) => void;
  
  // Utility
  markDirty: () => void;
  markClean: () => void;
  
  // Model sync — re-derive nodes/edges from model store
  rederiveFromModel: () => void;
  syncPositionsToModel: () => void;
  
  // UI preference actions
  setShowNodeTypes: (show: boolean) => void;
  toggleShowNodeTypes: () => void;

  // View navigation history (transient — never persisted/exported)
  /**
   * Ordered list of visited viewIds. Max 50 entries.
   * Reset on importFromJSON/resetWorkflow, seeded with activeViewId.
   * Never written to WorkflowJSON.
   */
  navHistory: string[];
  /**
   * Current position in navHistory. -1 when empty.
   * navHistory[navHistoryCursor] is the view the user is currently on.
   */
  navHistoryCursor: number;
  /**
   * Navigate to a view, recording it in history and clearing forward entries.
   * Skips if already at the requested view. Caps history at 50.
   * Calls setActiveView + rederiveFromModel internally.
   */
  navigateTo: (viewId: string) => void;
  /**
   * Go back one step in history (cursor--). No-op if at start.
   * Does NOT add a new history entry.
   */
  navBack: () => void;
  /**
   * Go forward one step in history (cursor++). No-op if at end.
   * Does NOT add a new history entry.
   */
  navForward: () => void;
  /**
   * Record a history entry without calling setActiveView or rederiveFromModel.
   * Used by undo/redo which manage those separately.
   */
  recordNavEntry: (viewId: string) => void;
  /**
   * Navigate to the structural parent view (ViewDefinition.parentViewId).
   * No-op if current view has no parent. Adds to nav history.
   */
  goToParentView: () => void;
}

const initialViewport: Viewport = { x: 0, y: 0, zoom: 1 };

// ============================================================================
// Model Conversion Helpers
// ============================================================================

/** Convert a ReactFlow AppNode to a ModelNode. */
function appNodeToModelNode(node: AppNode): ModelNode {
  const modelData = { ...node.data };
  delete modelData.width;
  delete modelData.height;

  const modelNode: ModelNode = {
    id: node.id,
    type: node.type as WorkflowNodeType,
    data: modelData,
  };
  if (node.parentId) {
    modelNode.parentId = node.parentId;
  }
  // Top-level C4 hierarchy parent and slugId
  if (typeof node.c4ParentId === 'string') {
    modelNode.c4ParentId = node.c4ParentId;
  }
  if (typeof node.slugId === 'string') {
    modelNode.slugId = node.slugId;
  }
  return modelNode;
}

/** Convert a ReactFlow sticky-note node to legacy StickyNote shape. */
function appNodeToStickyNote(node: AppNode): StickyNote {
  const text = typeof node.data?.text === 'string' ? node.data.text : '';
  const color = typeof node.data?.color === 'string' ? node.data.color : undefined;
  const width =
    typeof node.data?.width === 'number'
      ? node.data.width
      : typeof node.style?.width === 'number'
        ? node.style.width
        : undefined;
  const height =
    typeof node.data?.height === 'number'
      ? node.data.height
      : typeof node.style?.height === 'number'
        ? node.style.height
        : undefined;

  return {
    id: node.id,
    position: { x: node.position.x, y: node.position.y },
    text,
    ...(typeof color === 'string' ? { color } : {}),
    ...(typeof width === 'number' ? { width } : {}),
    ...(typeof height === 'number' ? { height } : {}),
  };
}

/** Convert a ReactFlow AppEdge to a ModelEdge. */
export function appEdgeToModelEdge(edge: AppEdge): ModelEdge {
  return {
    id: edge.id,
    source: { nodeId: edge.source, handle: edge.sourceHandle || undefined },
    dest: { nodeId: edge.target, handle: edge.targetHandle || undefined },
    name: (edge.data?.label as string) || (edge.label as string) || '',
  };
}

/**
 * Resolve the model layout position for a ReactFlow node.
 * For collapsed groups, keep the expanded/original position in model layout.
 */
function getNodeLayoutPosition(node: AppNode): WorkflowLayoutEntry {
  const originalPosition = node.data?.originalPosition as WorkflowPosition | undefined;
  const isCollapsedGroup =
    node.type === 'collapsed-group' &&
    node.data?.originalPosition &&
    originalPosition;

  const layoutEntry: WorkflowLayoutEntry = isCollapsedGroup
    ? { x: originalPosition.x, y: originalPosition.y }
    : { x: node.position.x, y: node.position.y };

  if (!isCollapsedGroup) {
    if (node.type === 'sticky-note') {
      const stickyWidth = typeof node.data?.width === 'number' ? node.data.width : undefined;
      const stickyHeight = typeof node.data?.height === 'number' ? node.data.height : undefined;
      if (typeof stickyWidth === 'number') {
        layoutEntry.width = stickyWidth;
      }
      if (typeof stickyHeight === 'number') {
        layoutEntry.height = stickyHeight;
      }
    } else {
      const styleWidth = typeof node.style?.width === 'number' ? node.style.width : undefined;
      const styleHeight = typeof node.style?.height === 'number' ? node.style.height : undefined;
      const dataWidth = typeof node.data?.width === 'number' ? node.data.width : undefined;
      const dataHeight = typeof node.data?.height === 'number' ? node.data.height : undefined;
      const width = styleWidth ?? dataWidth;
      const height = styleHeight ?? dataHeight;
      if (typeof width === 'number') {
        layoutEntry.width = width;
      }
      if (typeof height === 'number') {
        layoutEntry.height = height;
      }
    }
  }

  return layoutEntry;
}

/** Sync ALL current node positions (including dimensions in layout) to modelStore. */
/**
 * Recursively compute the absolute canvas position of a node.
 * Nodes whose visual parentId comes from the c4 hierarchy (c4ParentId === parentId) have
 * relative ReactFlow positions; all others (top-level, user-group children) store absolute.
 */
function computeAbsolutePos(
  node: AppNode,
  nodesById: Map<string, AppNode>,
  visited = new Set<string>(),
): { x: number; y: number } {
  // c4-derived parenting: position is relative → recurse to parent for absolute
  if (node.parentId && node.c4ParentId && node.parentId === node.c4ParentId) {
    if (visited.has(node.id)) return node.position; // cycle guard
    visited.add(node.id);
    const parent = nodesById.get(node.parentId);
    if (parent) {
      const parentAbs = computeAbsolutePos(parent, nodesById, visited);
      return { x: node.position.x + parentAbs.x, y: node.position.y + parentAbs.y };
    }
  }
  // Top-level or user-group child: position is already in the right form
  return node.position;
}

function syncAllPositionsToModelStore(nodes: AppNode[]): void {
  const ms = useModelStore.getState();
  const nodesById = new Map(nodes.map((n) => [n.id, n]));
  const positions: Record<string, WorkflowLayoutEntry> = {};
  for (const node of nodes) {
    const layoutEntry = getNodeLayoutPosition(node);
    const absPos = computeAbsolutePos(node, nodesById);
    positions[node.id] = { ...layoutEntry, x: absPos.x, y: absPos.y };
  }
  ms.updateNodePositions(positions);
}


// ============================================================================
// Derived group boundaries — groups are purely derived envelopes of children
// ============================================================================

/**
 * Refit all groups so their position/size is derived from children's absolute positions.
 * Processes bottom-up (deepest groups first) so parent groups account for child group bounds.
 * Children's absolute positions are preserved; only group pos/size and children's relative
 * offsets change.
 */
function refitGroupsFromChildren(nodes: AppNode[]): AppNode[] {
  // Build mutable lookup — updated as we process each group so nested groups see fresh data
  const byId = new Map(nodes.map((n) => [n.id, { ...n }]));
  const childrenByParent = new Map<string, string[]>();
  const groupIds = new Set<string>();

  for (const node of nodes) {
    if (node.type === 'group') groupIds.add(node.id);
    if (node.parentId && node.type !== 'sticky-note') {
      const siblings = childrenByParent.get(node.parentId) ?? [];
      siblings.push(node.id);
      childrenByParent.set(node.parentId, siblings);
    }
  }

  // Only process groups that have children
  const groupsToProcess = [...groupIds].filter((gId) => childrenByParent.has(gId));
  if (groupsToProcess.length === 0) return nodes;

  // Compute nesting depth for bottom-up ordering
  const depthOf = (id: string, visited = new Set<string>()): number => {
    const node = byId.get(id);
    if (!node?.parentId || visited.has(id)) return 0;
    visited.add(id);
    return 1 + depthOf(node.parentId, visited);
  };
  groupsToProcess.sort((a, b) => depthOf(b) - depthOf(a)); // deepest first

  // Helper: walk parent chain to compute absolute position — always reads from byId (mutable)
  const getAbsolutePos = (nodeId: string, visited = new Set<string>()): { x: number; y: number } => {
    const node = byId.get(nodeId);
    if (!node) return { x: 0, y: 0 };
    if (!node.parentId || visited.has(nodeId)) return { x: node.position.x, y: node.position.y };
    visited.add(nodeId);
    const parentAbs = getAbsolutePos(node.parentId, visited);
    return { x: node.position.x + parentAbs.x, y: node.position.y + parentAbs.y };
  };

  for (const groupId of groupsToProcess) {
    const groupNode = byId.get(groupId);
    if (!groupNode) continue;

    const childIds = childrenByParent.get(groupId);
    if (!childIds || childIds.length === 0) continue;

    // Compute absolute positions and dimensions for all children
    const childBounds = childIds.map((cId) => {
      const child = byId.get(cId)!;
      const abs = getAbsolutePos(cId);
      const { width, height } = getNodeDimensions(child);
      return { id: cId, absX: abs.x, absY: abs.y, width, height };
    });

    const minX = Math.min(...childBounds.map((c) => c.absX));
    const minY = Math.min(...childBounds.map((c) => c.absY));
    const maxX = Math.max(...childBounds.map((c) => c.absX + c.width));
    const maxY = Math.max(...childBounds.map((c) => c.absY + c.height));

    // Compute each edge independently so padding is symmetric after grid alignment
    const left   = Math.floor((minX - GROUP_PADDING) / GRID_SIZE) * GRID_SIZE;
    const right  = Math.ceil((maxX + GROUP_PADDING) / GRID_SIZE) * GRID_SIZE;
    const top    = Math.floor((minY - GROUP_PADDING - GROUP_TOP_CLEARANCE) / GRID_SIZE) * GRID_SIZE;
    const bottom = Math.ceil((maxY + GROUP_PADDING) / GRID_SIZE) * GRID_SIZE;
    // groupAbsX/Y = the group's absolute canvas position (derived from children)
    const groupAbsX = left;
    const groupAbsY = top;
    const newWidth  = Math.max(right - left, 150);
    const newHeight = Math.max(bottom - top, 100);

    // Compute group position relative to its own parent (if nested)
    let groupRelX = groupAbsX;
    let groupRelY = groupAbsY;
    if (groupNode.parentId) {
      const parentAbs = getAbsolutePos(groupNode.parentId);
      groupRelX = groupAbsX - parentAbs.x;
      groupRelY = groupAbsY - parentAbs.y;
    }

    // Update the group in our mutable map
    byId.set(groupId, {
      ...groupNode,
      position: { x: groupRelX, y: groupRelY },
      style: { ...groupNode.style, width: newWidth, height: newHeight },
    });

    // Rewrite each child's relative position so its absolute position is preserved.
    // Child relative = childAbsolute - groupAbsolute
    for (const cb of childBounds) {
      const child = byId.get(cb.id);
      if (!child) continue;
      byId.set(cb.id, {
        ...child,
        position: { x: cb.absX - groupAbsX, y: cb.absY - groupAbsY },
      });
    }
  }

  // Rebuild the array preserving original order
  return nodes.map((n) => byId.get(n.id) ?? n);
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
  
  // Dragging/resizing state for history tracking
  wasDragging: false,
  wasResizing: false,
  pendingEdgeLabelEditId: null,
  pendingInlineEditNodeId: null,
  
  // Context menu state
  contextMenu: {
    menuType: 'none',
    position: { x: 0, y: 0 },
    id: undefined,
  },
  
  hiddenNodes: {},
  hiddenEdges: {},
  
  clipboard: null,
  
  lastSaved: Date.now(),
  isDirty: false,
  
  // UI preferences
  showNodeTypes: true,

  // View navigation history (transient — never persisted)
  navHistory: [],
  navHistoryCursor: -1,
  
  // Actions
  setNodes: (nodes) => set({ nodes, isDirty: true }),
  setEdges: (edges) => set({ edges, isDirty: true }),
  setViewport: (viewport) => set({ viewport }),
  addNode: (node) => {
    if (node.type === 'sticky-note') {
      const stickyNote = appNodeToStickyNote(node);
      set((state) => ({
        nodes: [...state.nodes, node],
        stickyNotes: [...state.stickyNotes.filter((n) => n.id !== stickyNote.id), stickyNote],
        isDirty: true,
      }));
      useModelStore.getState().addModelStickyNote(
        {
          id: stickyNote.id,
          text: stickyNote.text,
          ...(typeof stickyNote.color === 'string' ? { color: stickyNote.color } : {}),
        },
        getNodeLayoutPosition(node)
      );
      return;
    }

    // Sync to model store first, then re-derive so scope-group nesting is immediate
    const ms = useModelStore.getState();
    ms.addModelNode(appNodeToModelNode(node), node.position);

    // Walk the new node's c4ParentId chain upward and pre-populate layout entries for
    // any ancestor that is NOT the view's own scopeNodeId (already visible via passthrough)
    // and does NOT yet have a layout entry. This makes alien nodes (from a different C4
    // hierarchy) automatically bring their ancestor scope groups into the view on drop.
    // Example: dropping Component B (c4Parent=Container B) into Container A's component view
    // will auto-add Container B and System B as concentric scope-group boxes.
    const activeView = ms.views[ms.activeViewId];
    if (activeView && node.c4ParentId) {
      const ANCESTOR_MARGIN = 60;
      const layoutAdditions: Record<string, WorkflowLayoutEntry> = {};
      // Use estimated sizes for position math only (not written to layout)
      let curX = node.position.x;
      let curY = node.position.y;
      let curW = 200;
      let curH = 100;
      let ancestorId: string | null = node.c4ParentId;

      while (ancestorId && ms.nodes[ancestorId] && ancestorId !== activeView.scopeNodeId) {
        if (!activeView.layout[ancestorId] && !layoutAdditions[ancestorId]) {
          // Position only — scope group size comes from rendering defaults (700x450)
          const ax = curX - ANCESTOR_MARGIN;
          const ay = curY - ANCESTOR_MARGIN;
          layoutAdditions[ancestorId] = { x: ax, y: ay };
          curX = ax;
          curY = ay;
          curW = curW + ANCESTOR_MARGIN * 2;
          curH = curH + ANCESTOR_MARGIN * 2;
        } else {
          const existing = activeView.layout[ancestorId] ?? layoutAdditions[ancestorId];
          if (existing) {
            curX = existing.x;
            curY = existing.y;
            curW = (existing.width as number | undefined) ?? curW;
            curH = (existing.height as number | undefined) ?? curH;
          }
        }
        ancestorId = ms.nodes[ancestorId]?.c4ParentId ?? null;
      }

      if (Object.keys(layoutAdditions).length > 0) {
        ms.updateNodePositions(layoutAdditions);
      }
    }

    get().rederiveFromModel();
  },
removeNode: (id) => {
  const state = get();
  const nodeToRemove = state.nodes.find((n) => n.id === id);
  if (!nodeToRemove) return;

  // Guard: the scope group is the same model object as the parent node.
  // Deleting it must only remove the layout entry — NOT the model node.
  const msState = useModelStore.getState();
  const activeView = msState.views[msState.activeViewId];
  if (activeView?.scopeNodeId === id) {
    msState.removeNodeFromLayout(id);
    set({ nodes: state.nodes.filter((n) => n.id !== id), isDirty: true });
    return;
  }

  if (nodeToRemove.type === 'sticky-note') {
    set({
      nodes: state.nodes.filter((n) => n.id !== id),
      stickyNotes: state.stickyNotes.filter((n) => n.id !== id),
      isDirty: true,
    });
    useModelStore.getState().removeModelStickyNote(id);
    return;
  }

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

    // If removing a group node (expanded or collapsed), reparent its children to root
    if (nodeToRemove.type === 'group' || nodeToRemove.type === 'collapsed-group' || (nodeToRemove.type === 'custom' && nodeToRemove.data?.originalType === 'group')) {
      // Find all direct child nodes
      const childNodes = state.nodes.filter((n) => n.parentId === id);
      
      if (childNodes.length > 0) {
        // Update direct child nodes to remove their parent reference and convert to absolute positions
        const updatedNodes = state.nodes.map((node) => {
          if (node.parentId === id) {
            const absolutePos = getAbsolutePosition(node);
            return {
              ...node,
              parentId: undefined,
              position: absolutePos,
              extent: undefined
            };
          }
          return node;
        }).filter((n) => n.id !== id);
        
        set({ nodes: updatedNodes, isDirty: true });
        
        // Sync to model: reparent children and remove node
        const ms = useModelStore.getState();
        childNodes.forEach((child) => {
          const absolutePos = getAbsolutePosition(child);
          ms.setNodeParent(child.id, undefined);
          ms.updateNodePosition(child.id, absolutePos);
        });
        ms.removeModelNode(id);
        return;
      }
    }
    
    // For non-group nodes or groups with no children
    set({ nodes: state.nodes.filter((n) => n.id !== id), isDirty: true });
    useModelStore.getState().removeModelNode(id);
    // If the removed node was inside a group, refit bounds
    if (nodeToRemove.parentId) {
      get().refitGroups();
    }
  },
  updateNode: (id, updates) => {
    set((state) => {
      const nextNodes = state.nodes.map((n) => (n.id === id ? { ...n, ...updates } : n));
      const updatedNode = nextNodes.find((n) => n.id === id);
      let nextStickyNotes = state.stickyNotes;

      if (updatedNode?.type === 'sticky-note') {
        const stickyNote = appNodeToStickyNote(updatedNode);
        const alreadyTracked = state.stickyNotes.some((note) => note.id === id);
        nextStickyNotes = alreadyTracked
          ? state.stickyNotes.map((note) => (note.id === id ? stickyNote : note))
          : [...state.stickyNotes, stickyNote];
      }

      return {
        nodes: nextNodes,
        stickyNotes: nextStickyNotes,
        isDirty: true,
      };
    });
    // Sync relevant updates to model
    const node = get().nodes.find((n) => n.id === id);
    if (node) {
      const ms = useModelStore.getState();
      if (node.type === 'sticky-note') {
        ms.updateModelStickyNote(id, {
          text: typeof node.data?.text === 'string' ? node.data.text : '',
          ...(typeof node.data?.color === 'string' ? { color: node.data.color } : {}),
        });
        ms.updateNodePosition(id, getNodeLayoutPosition(node));
        return;
      }
      // Push data and style changes
      if (updates.data) {
        const sanitizedData = { ...updates.data };
        delete sanitizedData.width;
        delete sanitizedData.height;
        if (Object.keys(sanitizedData).length > 0) {
          ms.updateModelNodeData(id, sanitizedData);
        }
      }
      if (node.type === 'group' && updates.style) {
        ms.updateGroupStyle(id, updates.style as Record<string, unknown>);
      }
      if ('parentId' in updates) {
        ms.setNodeParent(id, updates.parentId as string | undefined);
      }
      const hasDimensionUpdate =
        !!updates.style ||
        (typeof updates.data?.width === 'number') ||
        (typeof updates.data?.height === 'number');
      if (updates.position || hasDimensionUpdate) {
        ms.updateNodePosition(id, getNodeLayoutPosition(node));
      }
    }
  },
  addEdge: (edge) => {
    const state = get();
    // ⚠️ CRITICAL: Prevent duplicate edges (same source→target combination)
    const isDuplicate = state.edges.some(e => e.source === edge.source && e.target === edge.target);
    if (isDuplicate) {
      console.warn(`⚠️ Skipping duplicate edge: ${edge.source} → ${edge.target}`);
      return;
    }
    set({ edges: [...state.edges, edge], isDirty: true });
    // Sync to model store
    useModelStore.getState().addModelEdge(appEdgeToModelEdge(edge));
  },
  removeEdge: (id) => {
    set((state) => ({ edges: state.edges.filter((e) => e.id !== id), isDirty: true }));
    useModelStore.getState().removeModelEdge(id);
  },
  forceRemoveEdge: (id) => {
    set((state) => ({ edges: state.edges.filter((e) => e.id !== id), isDirty: true }));
    useModelStore.getState().removeModelEdge(id);
  },
  setSelectedNodes: (ids) => set({ selectedNodes: ids }),
  setSelectedEdges: (ids) => set({ selectedEdges: ids }),
  setSelectedStickyNotes: (ids) => set({ selectedStickyNotes: ids }),

  // ReactFlow change handlers - single source of truth
  onNodesChange: (changes: NodeChange[]) => {
    const state = get();

    // Apply changes using ReactFlow's applyNodeChanges
    let nextNodes = applyNodeChanges(changes, state.nodes) as AppNode[];

    // Restore positions for nodes that only had dimension changes (not position changes).
    // applyNodeChanges can subtly adjust positions for parented nodes during measurement,
    // causing cumulative drift on each rederive cycle.
    const positionChangeIds = new Set(
      changes.filter((c) => c.type === 'position').map((c) => (c as { id: string }).id)
    );
    const dimensionOnlyIds = new Set(
      changes.filter((c) => c.type === 'dimensions').map((c) => (c as { id: string }).id)
    );
    for (const id of dimensionOnlyIds) {
      if (positionChangeIds.has(id)) continue; // had an explicit position change — keep it
      const original = state.nodes.find((n) => n.id === id);
      const updated = nextNodes.find((n) => n.id === id);
      if (original && updated && (original.position.x !== updated.position.x || original.position.y !== updated.position.y)) {
        nextNodes = nextNodes.map((n) => n.id === id ? { ...n, position: original.position } : n);
      }
    }

    // Track dragging state for history
    const positionChanges = changes.filter((change): change is NodeChange & { 
      type: 'position'; 
      id: string; 
      position?: { x: number; y: number }; 
      dragging?: boolean 
    } => change.type === 'position');
    
    const draggingChanges = positionChanges.filter(change => change.dragging === true);
    const droppedChanges = positionChanges.filter(change => change.dragging === false);

    const dimensionChanges = changes.filter(
      (
        change
      ): change is NodeChange & {
        type: 'dimensions';
        id: string;
        resizing?: boolean;
      } => change.type === 'dimensions'
    );
    
    // Refit group boundaries from children positions during drag.
    if (draggingChanges.length > 0) {
      nextNodes = refitGroupsFromChildren(nextNodes);
      set({ nodes: nextNodes, isDirty: true, wasDragging: true });
      // Sync positions + boundary changes to model store
      syncAllPositionsToModelStore(nextNodes);
      return;
    }
    
    // Handle drop: refit group boundaries + save history.
    if (droppedChanges.length > 0 && state.wasDragging) {
      nextNodes = refitGroupsFromChildren(nextNodes);
      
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
      
      set({ nodes: nextNodes, isDirty: true, wasDragging: false });
      // Sync positions + boundary changes to model store
      syncAllPositionsToModelStore(nextNodes);
      // EXCEPTION: Store-managed history for drag-end (see History Convention above)
      // Saves history only once on drop (dragging: true → false transition)
      get().saveToHistory();
      return;
    }
    
    if (positionChanges.length > 0) {
      // Handle collapsed-group position updates even when ReactFlow emits
      // only a terminal position event (no dragging=true phase).
      for (const change of positionChanges) {
        if (!change.position) continue;

        const nodeIndex = nextNodes.findIndex((node) => node.id === change.id);
        if (nodeIndex === -1) continue;

        const node = nextNodes[nodeIndex];
        const oldNode = state.nodes.find((existingNode) => existingNode.id === node.id);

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
                y: currentOriginalPos.y + deltaY,
              },
            },
          };
        }
      }

      set({ nodes: nextNodes, isDirty: true, wasDragging: false });
      syncAllPositionsToModelStore(nextNodes);
      // Only save history for terminal position events that follow a real user drag.
      // ReactFlow can emit dragging:false position changes without a preceding dragging:true
      // (e.g. after palette drop). We must not treat those as undo-able actions.
      if (state.wasDragging) {
        get().saveToHistory();
      }
      return;
    }

    // Handle node dimension changes.
    if (dimensionChanges.length > 0) {
      const isResizing = dimensionChanges.some((change) => change.resizing === true);

      if (isResizing || state.wasResizing) {
        // Actual user resize — refit groups and sync to model
        const resizedNodeIds = new Set(dimensionChanges.map((change) => change.id));
        const resizedNodes = nextNodes.filter((node) => resizedNodeIds.has(node.id));
        const boundaryCandidates = resizedNodes.filter((node) => !!node.parentId);
        if (boundaryCandidates.length > 0) {
          nextNodes = refitGroupsFromChildren(nextNodes);
        }
        set({ nodes: nextNodes, isDirty: true, wasDragging: false });
        syncAllPositionsToModelStore(nextNodes);
        if (isResizing) {
          set({ wasResizing: true });
        } else {
          set({ wasResizing: false });
          get().saveToHistory();
        }
      } else {
        // Passive React Flow measurement — apply dimensions but do NOT refit or sync.
        // This prevents group position jumps and layout corruption on rederive.
        set({ nodes: nextNodes });
      }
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
    const normalizedSourceHandle = normalizeSourceHandleId(connection.sourceHandle) || connection.sourceHandle;
    const normalizedTargetHandle = normalizeTargetHandleId(connection.targetHandle) || connection.targetHandle;
    const resolvedEdgeType =
      (connection as Connection & { type?: string }).type === 'TB'
        ? 'TB'
        : (connection as Connection & { type?: string }).type === 'LR'
          ? 'LR'
          : inferEdgeTypeFromHandleIds(normalizedSourceHandle, normalizedTargetHandle);
    
    const newEdge: Edge = {
      ...connection,
      sourceHandle: normalizedSourceHandle,
      targetHandle: normalizedTargetHandle,
      id: `edge-${Date.now()}`,
      type: (connection as Connection & { type?: string }).type || 'default',
      animated: false,
      style: { stroke: '#d4d4d8', strokeWidth: 2 },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: '#d4d4d8',
      },
      data: { edgeType: resolvedEdgeType },
    };
    
    const nextEdges = rfAddEdge(newEdge, state.edges);
    const wasAdded = nextEdges.length > state.edges.length;
    if (wasAdded) {
      set({
        edges: nextEdges,
        isDirty: true,
        pendingEdgeLabelEditId: newEdge.id,
      });
      // Sync to model store
      useModelStore.getState().addModelEdge(appEdgeToModelEdge(newEdge as AppEdge));
      // EXCEPTION: Store-managed history for edge connection (see History Convention above)
      get().saveToHistory();
      return newEdge.id;
    } else {
      // Duplicate/invalid connection — update pending edit state only if not already set
      set({
        edges: nextEdges,
        pendingEdgeLabelEditId: wasAdded ? newEdge.id : state.pendingEdgeLabelEditId,
      });
      return null;
    }
  },
  setPendingEdgeLabelEditId: (edgeId: string | null) => set({ pendingEdgeLabelEditId: edgeId }),
  setPendingInlineEditNodeId: (nodeId: string | null) => set({ pendingInlineEditNodeId: nodeId }),
  clearPendingInlineEditNodeId: () => set({ pendingInlineEditNodeId: null }),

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
      data: { edgeType: 'TB' },
    };

    addNode(newNode);
    addEdge(newEdge);
  },

  // Refit all group bounds from children positions
  refitGroups: () => {
    const state = get();
    const refitted = refitGroupsFromChildren(state.nodes);
    set({ nodes: refitted, isDirty: true });
    syncAllPositionsToModelStore(refitted);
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
    // Supports both the new 'collapsed-group' node type and the legacy isCollapsed flag.
    const MAX_PASSES = 50;
    for (let i = 0; i < MAX_PASSES; i++) {
      const { nodes } = get();
      const collapsedGroup = nodes.find(
        (n) => n.type === 'collapsed-group' || n?.data?.isCollapsed === true
      );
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

  // View navigation actions (transient — never persisted/exported)
  // ─────────────────────────────────────────────────────────────────────────
  // NAV_HISTORY_MAX: hard cap on history length. When exceeded, the oldest
  // entry is dropped from the front so the array never exceeds 50 entries.
  // ─────────────────────────────────────────────────────────────────────────

  navigateTo: (viewId: string) => {
    const { navHistory, navHistoryCursor } = get();
    // Truncate forward entries (browser-like: new navigate clears forward)
    const truncated = navHistory.slice(0, navHistoryCursor + 1);
    // Skip if already at this view (no-op / avoid duplicate)
    if (truncated[truncated.length - 1] === viewId) return;
    // Enforce 50-entry cap (drop oldest from front)
    const capped = truncated.length >= 50 ? truncated.slice(1) : truncated;
    const newHistory = [...capped, viewId];
    const newCursor = newHistory.length - 1;
    useModelStore.getState().setActiveView(viewId);
    set({ navHistory: newHistory, navHistoryCursor: newCursor });
    get().rederiveFromModel();
  },

  navBack: () => {
    const { navHistory, navHistoryCursor } = get();
    if (navHistoryCursor <= 0) return;
    const newCursor = navHistoryCursor - 1;
    useModelStore.getState().setActiveView(navHistory[newCursor]);
    set({ navHistoryCursor: newCursor });
    get().rederiveFromModel();
  },

  navForward: () => {
    const { navHistory, navHistoryCursor } = get();
    if (navHistoryCursor >= navHistory.length - 1) return;
    const newCursor = navHistoryCursor + 1;
    useModelStore.getState().setActiveView(navHistory[newCursor]);
    set({ navHistoryCursor: newCursor });
    get().rederiveFromModel();
  },

  recordNavEntry: (viewId: string) => {
    const { navHistory, navHistoryCursor } = get();
    // Same truncate + cap logic as navigateTo but no setActiveView / rederive
    const truncated = navHistory.slice(0, navHistoryCursor + 1);
    if (truncated[truncated.length - 1] === viewId) return; // skip duplicate
    const capped = truncated.length >= 50 ? truncated.slice(1) : truncated;
    const newHistory = [...capped, viewId];
    set({ navHistory: newHistory, navHistoryCursor: newHistory.length - 1 });
  },

  goToParentView: () => {
    const ms = useModelStore.getState();
    const parentViewId = ms.views[ms.activeViewId]?.parentViewId;
    if (!parentViewId || !ms.views[parentViewId]) return;
    get().navigateTo(parentViewId);
  },
  
  // Import/export methods
  exportToJSON: (): WorkflowJSON => {
    const state = get();
    const modelStore = useModelStore.getState();
    
    // Step 1: Sync current ReactFlow positions back to model view
    const layoutUpdates: Record<string, WorkflowLayoutEntry> = {};
    for (const node of state.nodes) {
      layoutUpdates[node.id] = getNodeLayoutPosition(node);
    }
    for (const sticky of state.stickyNotes || []) {
      if (sticky.position) {
        const entry: WorkflowLayoutEntry = {
          x: sticky.position.x,
          y: sticky.position.y,
        };
        if (typeof sticky.width === 'number') {
          entry.width = sticky.width;
        }
        if (typeof sticky.height === 'number') {
          entry.height = sticky.height;
        }
        layoutUpdates[sticky.id] = entry;
      }
    }
    modelStore.updateNodePositions(layoutUpdates);
    
    // Step 2: Sync viewport
    modelStore.updateViewCanvas({
      zoom: state.viewport?.zoom ?? 1,
      pan: { x: state.viewport?.x ?? 0, y: state.viewport?.y ?? 0 },
    });
    
    // Step 3: Export from modelStore
    return modelStore.exportData();
  },
  
  importFromJSON: (json: WorkflowJSON | LegacyWorkflowJSON) => {
    const version = detectVersion(json);
    const data = version === 2 ? (json as WorkflowJSON) : migrateV1ToV2(json as LegacyWorkflowJSON);
    
    // Import into modelStore (source of truth)
    useModelStore.getState().importData(data);

    // Hydrate from model+view derivation.
    const activeView = data.views[data.activeViewId];
    if (activeView) {
      set({
        viewport: {
          x: activeView.meta.canvas.pan.x,
          y: activeView.meta.canvas.pan.y,
          zoom: activeView.meta.canvas.zoom,
        },
        hiddenNodes: {},
        hiddenEdges: {},
        selectedNodes: [],
        selectedEdges: [],
        selectedStickyNotes: [],
        isDirty: true,
        // Seed nav history with the active view so both arrows start greyed
        // (cursor at 0 = start of history, no forward entries either)
        navHistory: [data.activeViewId],
        navHistoryCursor: 0,
      });
    }
    get().rederiveFromModel();

    // Clear history and seed the first entry from the freshly imported state.
    // This gives the user a stable base to undo back to within the session.
    useModelStore.getState().clearHistory();
    get().saveToHistory();
  },
  
  // Utility
  markDirty: () => set(() => ({
    isDirty: true
  })),
  
  markClean: () => set(() => ({
    isDirty: false,
    lastSaved: Date.now()
  })),

  // ========================================================================
  // Model Sync Actions
  // ========================================================================

  /**
   * Re-derive nodes/edges from modelStore into workflowStore.
   * Call after any modelStore mutation that changes the graph structure
   * or view state (collapse/expand, import, etc.).
   */
  rederiveFromModel: () => {
    const ms = useModelStore.getState();
    const view = ms.views[ms.activeViewId];
    if (!view) return;

    // Preserve current selection so side panel doesn't close during model mutations.
    const prev = get();
    const selectedNodeIds = new Set(prev.nodes.filter(n => n.selected).map(n => n.id));
    const selectedEdgeIds = new Set(prev.edges.filter(e => e.selected).map(e => e.id));

    const rawNodes = deriveReactFlowNodes(ms.nodes, {}, view, ms.viewConfig);
    const rawEdges = deriveReactFlowEdges(ms.nodes, ms.edges, view, ms.viewConfig);


    const nodes = selectedNodeIds.size > 0
      ? rawNodes.map(n => selectedNodeIds.has(n.id) ? { ...n, selected: true } : n)
      : rawNodes;
    const edges = selectedEdgeIds.size > 0
      ? rawEdges.map(e => selectedEdgeIds.has(e.id) ? { ...e, selected: true } : e)
      : rawEdges;

    // Rebuild sticky notes from active view payload.
    const stickyNotes: StickyNote[] = Object.entries(view.stickyNotes ?? {}).map(([id, note]) => {
      const layoutEntry = view.layout[id] ?? { x: 0, y: 0 };
      return {
        id,
        text: note.text,
        color: note.color,
        position: { x: layoutEntry.x, y: layoutEntry.y },
        ...(typeof layoutEntry.width === 'number' ? { width: layoutEntry.width } : {}),
        ...(typeof layoutEntry.height === 'number' ? { height: layoutEntry.height } : {}),
      };
    });
    set({ nodes, edges, stickyNotes, isDirty: true });
  },

  /**
   * Sync current node positions and group styles from workflowStore
   * into modelStore. Call after boundary expansion/shrink or any
   * operation that modifies node positions outside of modelStore.
   */
  syncPositionsToModel: () => {
    syncAllPositionsToModelStore(get().nodes);
  },
}));

// Expose store on window for debugging (development only)
if (typeof window !== 'undefined' && process.env.NODE_ENV === 'development') {
  (window as any).useWorkflowStore = useWorkflowStore;
  (window as any).__workflowStore = useWorkflowStore.getState;
}
