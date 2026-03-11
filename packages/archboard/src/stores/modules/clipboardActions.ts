import type { Node, Edge } from '@xyflow/react';
import { MarkerType } from '@xyflow/react';
import type { StickyNote, ClipboardData, ConnectionsMap } from '../../types/workflow';
import { useModelStore } from '../modelStore';
import {
  inferEdgeTypeFromHandleIds,
  normalizeSourceHandleId,
  normalizeTargetHandleId,
  toConnectionMapHandleId,
} from '../../utils/edgeHandles';

// Define local interfaces for clipboard operations
// Store state interface needed for clipboard operations
interface ClipboardState {
  nodes: Node[];
  edges: Edge[];
  stickyNotes: StickyNote[];
  selectedNodes: string[];
  selectedEdges: string[];
  selectedStickyNotes: string[];
  clipboard: ClipboardData | null;
  isDirty: boolean;
}

function buildEdgeSignature(edge: Pick<Edge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>): string {
  return `${edge.source}|${edge.target}|${edge.sourceHandle || ''}|${edge.targetHandle || ''}`;
}

function createUniqueId(prefix: string, existingIds: Set<string>): string {
  let counter = 0;
  let candidate = `${prefix}_${Date.now()}`;
  while (existingIds.has(candidate)) {
    counter += 1;
    candidate = `${prefix}_${Date.now()}_${counter}`;
  }
  existingIds.add(candidate);
  return candidate;
}

function normalizeEdgeLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 60);
}

// Helper function for connection format conversion - ALWAYS uses node IDs
const edgesToConnectionsMap = (edges: Edge[], nodes: Node[]): ConnectionsMap => {
  const connectionsMap: ConnectionsMap = {};
  const seenConnections = new Set<string>();
  const nodeIdSet = new Set(nodes.map(n => n.id));
  
  edges.forEach(edge => {
    // Validate edge references exist
    if (!nodeIdSet.has(edge.source) || !nodeIdSet.has(edge.target)) return;
    
    // ALWAYS use node IDs - never labels
    const sourceId = edge.source;
    const targetId = edge.target;
    const connectionKey = `${sourceId}|${targetId}`;
    if (seenConnections.has(connectionKey)) return;
    seenConnections.add(connectionKey);
    
    if (!connectionsMap[sourceId]) {
      connectionsMap[sourceId] = [];
    }

    connectionsMap[sourceId].push({
      'dest-node': targetId,
      index: connectionsMap[sourceId].length,
      sourceHandle: toConnectionMapHandleId(edge.sourceHandle),
      targetHandle: toConnectionMapHandleId(edge.targetHandle),
      label: normalizeEdgeLabel(edge.data?.label),
    });
  });

  return connectionsMap;
};

// Helper function to find the highest parent group and calculate its absolute position
const getHighestParentPosition = (nodeId: string, state: ClipboardState): { x: number; y: number } => {
  const findNodeInState = (id: string) => state.nodes.find(n => n.id === id);
  
  // Start with the current node and traverse up to find the highest parent
  let highestParent = findNodeInState(nodeId);
  
  if (!highestParent) return { x: 0, y: 0 };
  
  // Find the highest parent (root group)
  while (highestParent && highestParent.parentId) {
    const parent = findNodeInState(highestParent.parentId);
    if (parent) {
      highestParent = parent;
    } else {
      break;
    }
  }
  
  // Calculate absolute position of the highest parent
  const calculateAbsolutePosition = (node: Node): { x: number; y: number } => {
    if (!node.parentId) {
      return { x: node.position.x, y: node.position.y };
    }
    
    const parent = findNodeInState(node.parentId);
    if (!parent) {
      return { x: node.position.x, y: node.position.y };
    }
    
    const parentAbsolute = calculateAbsolutePosition(parent);
    return {
      x: parentAbsolute.x + node.position.x,
      y: parentAbsolute.y + node.position.y
    };
  };
  
  return calculateAbsolutePosition(highestParent);
};

// Helper function for duplicate operations
const getHighestParentPositionForNode = (node: Node, state: ClipboardState): { x: number; y: number } => {
  // Find the highest parent (root group)
  let highestParent = node;
  while (highestParent && highestParent.parentId) {
    const parent = state.nodes.find(n => n.id === highestParent.parentId);
    if (parent) {
      highestParent = parent;
    } else {
      break;
    }
  }
  
  // Calculate absolute position of the highest parent
  const calculateAbsolutePosition = (targetNode: Node): { x: number; y: number } => {
    if (!targetNode.parentId) {
      return { x: targetNode.position.x, y: targetNode.position.y };
    }
    
    const parent = state.nodes.find(n => n.id === targetNode.parentId);
    if (!parent) {
      return { x: targetNode.position.x, y: targetNode.position.y };
    }
    
    const parentAbsolute = calculateAbsolutePosition(parent);
    return {
      x: parentAbsolute.x + targetNode.position.x,
      y: parentAbsolute.y + targetNode.position.y
    };
  };
  
  return calculateAbsolutePosition(highestParent);
};

// Export clipboard actions as functions that work with Zustand's set/get pattern
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unused-vars */

export const createClipboardActions = (set: any, get: any) => ({
  // Copy selected items to clipboard
  copy: () => set((state: ClipboardState) => {
    const selectedNodes = state.nodes.filter(node => 
      state.selectedNodes.includes(node.id)
    );
    const selectedEdges = state.edges.filter(edge =>
      state.selectedNodes.includes(edge.source) && 
      state.selectedNodes.includes(edge.target)
    );
    const selectedStickyNotes = state.stickyNotes.filter(note =>
      state.selectedStickyNotes.includes(note.id)
    );
    
    // Convert nodes to workflow format
    const workflowNodes = selectedNodes.map(node => ({
      id: node.id,
      type: node.type || 'default',
      position: node.position,
      data: { ...node.data, label: (node.data?.label as string) || '' }
    }));
    
    // Convert edges to new connections map format
    const connectionsMap = edgesToConnectionsMap(selectedEdges, selectedNodes);
    
    return {
      clipboard: {
        nodes: workflowNodes,
        connections: connectionsMap,
        stickyNotes: selectedStickyNotes.map(note => ({
          id: note.id,
          position: note.position,
          text: note.text,
          color: note.color,
          width: note.width,
          height: note.height
        }))
      }
    };
  }),
  
  // Cut selected items (copy then delete)
  cut: () => {
    get().copy();
    get().delete();
  },
  
  // Paste clipboard contents
  paste: (position?: { x: number; y: number }) => {
    const state: ClipboardState = get();
    if (!state.clipboard) return;
    
    const offset = position || { x: 75, y: 75 };
    const idMap = new Map<string, string>();
    const newNodes: Node[] = [];
    const newEdges: Edge[] = [];
    const newStickyNotes: StickyNote[] = [];

    // Create new nodes with new IDs and potentially new labels
    const existingNodeIds = new Set(state.nodes.map((node) => node.id));
    const existingEdgeIds = new Set(state.edges.map((edge) => edge.id));
    const existingStickyIds = new Set(state.stickyNotes.map((note) => note.id));
    const existingEdgeSignatures = new Set(state.edges.map((edge) => buildEdgeSignature(edge)));

    state.clipboard.nodes.forEach((node, index) => {
      const newId = createUniqueId(`${node.id}_copy_${index}`, existingNodeIds);
      const baseLabel = node.data?.label as string;
      
      // Generate unique label for the new node (with space to match creation format)
      let uniqueLabel = baseLabel;
      let counter = 2;
      while (state.nodes.some(existingNode => existingNode.data?.label === uniqueLabel) ||
             newNodes.some(newNode => newNode.data?.label === uniqueLabel)) {
        uniqueLabel = `${baseLabel} ${counter}`;
        counter++;
      }
      
      idMap.set(node.id, newId);
      
      // Find the corresponding original node in the current state to get its parent hierarchy
      const originalNode = state.nodes.find(n => n.data?.label === baseLabel);
      let basePosition = { x: 0, y: 0 };
      
      if (originalNode) {
        // Get the position of the highest parent group
        basePosition = getHighestParentPosition(originalNode.id, state);
      } else {
        // Fallback to the node's position if we can't find the original
        basePosition = { x: node.position.x, y: node.position.y };
      }
      
      const newNode: Node = {
        id: newId,
        type: node.type,
        position: {
          x: Math.round(basePosition.x + offset.x),
          y: Math.round(basePosition.y + offset.y)
        },
        data: { ...node.data, label: uniqueLabel },
        // Remove parent relationship - paste at top level
        parentId: undefined,
        extent: undefined
      };
      
      newNodes.push(newNode);
    });
    
    // Create new edges with updated node references (using ID-based connections map)
    Object.entries(state.clipboard.connections).forEach(([sourceId, connections]) => {
      if (!Array.isArray(connections)) return;

      // Use idMap to find the new ID for the source node
      const newSourceId = idMap.get(sourceId);
      const newSourceNode = newSourceId ? newNodes.find(n => n.id === newSourceId) : undefined;
      
      if (!newSourceNode) return;

      connections.forEach((connection) => {
        const newTargetId = idMap.get(connection['dest-node']);
        const newTargetNode = newTargetId ? newNodes.find(n => n.id === newTargetId) : undefined;
        const label = normalizeEdgeLabel(connection.label);

        if (!newTargetNode) return;

        const edgeType =
          connection.type || inferEdgeTypeFromHandleIds(connection.sourceHandle, connection.targetHandle);
        const fallbackSource = edgeType === 'TB' ? 'bottom' : 'right';
        const fallbackTarget = edgeType === 'TB' ? 'top' : 'left';

        const newEdge: Edge = {
          id: createUniqueId('edge_copy', existingEdgeIds),
          source: newSourceNode.id,
          target: newTargetNode.id,
          sourceHandle: normalizeSourceHandleId(connection.sourceHandle) || fallbackSource,
          targetHandle: normalizeTargetHandleId(connection.targetHandle) || fallbackTarget,
          type: 'default',
          animated: false,
          style: { stroke: '#b1b1b7', strokeWidth: 2 },
          markerEnd: { type: MarkerType.Arrow, color: '#b1b1b7' },
          data: {
            edgeType,
            ...(label ? { label } : {}),
          }
        };
        const signature = buildEdgeSignature(newEdge);
        if (!existingEdgeSignatures.has(signature)) {
          existingEdgeSignatures.add(signature);
          newEdges.push(newEdge);
        }
      });
    });

    // Create new sticky notes with new IDs
    state.clipboard.stickyNotes.forEach((note, index) => {
      const newStickyNote: StickyNote = {
        id: createUniqueId(`sticky_${index}`, existingStickyIds),
        position: {
          x: Math.round(note.position.x + offset.x),
          y: Math.round(note.position.y + offset.y)
        },
        text: note.text,
        color: note.color,
        width: note.width,
        height: note.height
      };
      
      newStickyNotes.push(newStickyNote);
    });
    
    const actions = get();
    newNodes.forEach((node) => actions.addNode(node));
    newEdges.forEach((edge) => actions.addEdge(edge));
    newStickyNotes.forEach((note) => actions.addStickyNote(note));
    set({
      selectedNodes: newNodes.map((node) => node.id),
      selectedEdges: [],
      selectedStickyNotes: newStickyNotes.map((note) => note.id),
      isDirty: true,
    });
  },

  // Duplicate selected items
  duplicate: () => {
    const state: ClipboardState = get();
    const offset = { x: 10, y: 10 };
    const idMap = new Map<string, string>();
    const labelMap = new Map<string, string>();
    const newNodes: Node[] = [];
    const newEdges: Edge[] = [];
    const newStickyNotes: StickyNote[] = [];
    const existingNodeIds = new Set(state.nodes.map((node) => node.id));
    const existingEdgeIds = new Set(state.edges.map((edge) => edge.id));
    const existingStickyIds = new Set(state.stickyNotes.map((note) => note.id));
    const existingEdgeSignatures = new Set(state.edges.map((edge) => buildEdgeSignature(edge)));
    
    // Duplicate selected nodes
    const selectedNodes = state.nodes.filter(node => 
      state.selectedNodes.includes(node.id)
    );
    
    selectedNodes.forEach((node, index) => {
      const newId = createUniqueId(`${node.id}_dup_${index}`, existingNodeIds);
      const baseLabel = node.data?.label as string;
      
      // Generate unique label for the duplicated node (with space to match creation format)
      let uniqueLabel = baseLabel;
      let counter = 2;
      while (state.nodes.some(existingNode => existingNode.data?.label === uniqueLabel) ||
             newNodes.some(newNode => newNode.data?.label === uniqueLabel)) {
        uniqueLabel = `${baseLabel} ${counter}`;
        counter++;
      }
      
      idMap.set(node.id, newId);
      labelMap.set(baseLabel, uniqueLabel);
      
      // Get the position of the highest parent group
      const basePosition = getHighestParentPositionForNode(node, state);
      
      const newNode: Node = {
        id: newId,
        type: node.type,
        position: {
          x: Math.round(basePosition.x + offset.x),
          y: Math.round(basePosition.y + offset.y)
        },
        data: { ...node.data, label: uniqueLabel },
        // Remove parent relationship - duplicate at top level
        parentId: undefined,
        extent: undefined
      };
      
      newNodes.push(newNode);
    });

    // Duplicate edges between selected nodes
    const selectedEdges = state.edges.filter(edge =>
      state.selectedNodes.includes(edge.source) && 
      state.selectedNodes.includes(edge.target)
    );
    
    selectedEdges.forEach((edge, index) => {
      const sourceNode = state.nodes.find(n => n.id === edge.source);
      const targetNode = state.nodes.find(n => n.id === edge.target);
      
      const newSourceLabel = labelMap.get(sourceNode?.data?.label as string);
      const newTargetLabel = labelMap.get(targetNode?.data?.label as string);
      
      const newSourceNode = newNodes.find(n => n.data?.label === newSourceLabel);
      const newTargetNode = newNodes.find(n => n.data?.label === newTargetLabel);
      
      if (newSourceNode && newTargetNode) {
        const newEdge: Edge = {
          id: createUniqueId(`edge_dup_${index}`, existingEdgeIds),
          source: newSourceNode.id,
          target: newTargetNode.id,
          sourceHandle: edge.sourceHandle,
          targetHandle: edge.targetHandle,
          type: edge.type,
          animated: edge.animated,
          style: edge.style ? { ...edge.style } : undefined,
          markerEnd: typeof edge.markerEnd === 'object' && edge.markerEnd !== null ? { ...edge.markerEnd } : edge.markerEnd,
          data: edge.data ? { ...edge.data, label: normalizeEdgeLabel(edge.data.label) } : undefined,
        };
        
        const signature = buildEdgeSignature(newEdge);
        if (!existingEdgeSignatures.has(signature)) {
          existingEdgeSignatures.add(signature);
          newEdges.push(newEdge);
        }
      }
    });

    // Duplicate selected sticky notes
    const selectedStickyNotes = state.stickyNotes.filter(note =>
      state.selectedStickyNotes.includes(note.id)
    );
    
    selectedStickyNotes.forEach((note, index) => {
      const newStickyNote: StickyNote = {
        id: createUniqueId(`sticky_dup_${index}`, existingStickyIds),
        position: {
          x: Math.round(note.position.x + offset.x),
          y: Math.round(note.position.y + offset.y)
        },
        text: note.text,
        color: note.color,
        width: note.width,
        height: note.height
      };
      
      newStickyNotes.push(newStickyNote);
    });

    // Update selection to the new duplicated items
    const newSelectedNodes = newNodes.map(node => node.id);
    const newSelectedStickyNotes = newStickyNotes.map(note => note.id);
    
    const actions = get();
    newNodes.forEach((node) => actions.addNode(node));
    newEdges.forEach((edge) => actions.addEdge(edge));
    newStickyNotes.forEach((note) => actions.addStickyNote(note));
    set({
      selectedNodes: newSelectedNodes,
      selectedEdges: [],
      selectedStickyNotes: newSelectedStickyNotes,
      isDirty: true,
    });
  },
  
  // Delete selected items
  delete: () => {
    const state: ClipboardState = get();
    // Remove selected nodes and their edges
    const remainingNodes = state.nodes.filter(node => 
      !state.selectedNodes.includes(node.id)
    );
    
    // Filter edges but keep tunnel edges even if they're selected
    const remainingEdges = state.edges.filter(edge => {
      // Always keep tunnel edges regardless of selection
      if (edge.data?.isTunneled) {
        return true;
      }
      
      // For non-tunnel edges, apply normal deletion logic
      return !state.selectedNodes.includes(edge.source) && 
             !state.selectedNodes.includes(edge.target) &&
             !state.selectedEdges.includes(edge.id);
    });

    // Remove selected sticky notes
    const remainingStickyNotes = state.stickyNotes.filter((note: StickyNote) =>
      !state.selectedStickyNotes.includes(note.id)
    );

    const remainingNodeIds = new Set(remainingNodes.map((node) => node.id));
    const removedEdgeIds = state.edges
      .filter((edge) => !remainingEdges.some((remainingEdge) => remainingEdge.id === edge.id))
      .map((edge) => edge.id);

    const model = useModelStore.getState();
    removedEdgeIds.forEach((edgeId) => model.removeModelEdge(edgeId));
    state.selectedNodes.forEach((nodeId) => {
      if (!remainingNodeIds.has(nodeId)) {
        // Guard: scope group is the same model object as the parent node —
        // only remove its layout entry, never the model node itself.
        const activeView = model.views[model.activeViewId];
        if (activeView?.scopeNodeId === nodeId) {
          model.removeNodeFromLayout(nodeId);
        } else {
          model.removeModelNode(nodeId);
        }
      }
    });
    state.selectedStickyNotes.forEach((stickyId) => model.removeModelStickyNote(stickyId));
    
    set({
      nodes: remainingNodes,
      edges: remainingEdges,
      stickyNotes: remainingStickyNotes,
      selectedNodes: [],
      selectedEdges: [],
      selectedStickyNotes: [],
      isDirty: true
    });
  }
});
