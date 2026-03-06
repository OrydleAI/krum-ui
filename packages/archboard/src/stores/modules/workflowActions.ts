import type { Edge, Viewport } from '@xyflow/react';
import type { AppNode } from '../../types/workflow';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { MarkerType } from '@xyflow/react';
import type { LegacyWorkflowJSON, ConnectionsMap, WorkflowNode, WorkflowConnection } from '../../types/workflow';
import { sanitizeEdges } from '../../utils/edgeValidation';
import {
  inferEdgeTypeFromHandleIds,
  normalizeSourceHandleId,
  normalizeTargetHandleId,
  toConnectionMapHandleId,
} from '../../utils/edgeHandles';
import { useModelStore } from '../modelStore';
import { GRID_SIZE } from '../../utils/grid';
import { normalizeWorkflowJSON } from '../../utils/workflowNormalization';
import {
  DEFAULT_GROUP_HEIGHT,
  DEFAULT_GROUP_WIDTH,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_NODE_WIDTH,
  DEFAULT_STICKY_NOTE_HEIGHT,
  DEFAULT_STICKY_NOTE_WIDTH,
  GROUP_PADDING,
} from '../../constants/canvas';

// ============================================================================
// INVARIANTS (enforced throughout this module):
// 1. Node IDs are the ONLY stable identifiers
// 2. Labels are display-only metadata
// 3. Import logic NEVER guesses or falls back
// 4. If a node cannot be resolved by ID â†’ the edge is dropped
// 5. Graph corruption is worse than missing edges
// ============================================================================

// ----------------------------------------------------------------------------
// Phase 5: Runtime invariant checks (dev-only)
// ----------------------------------------------------------------------------
const isDev = process.env.NODE_ENV === 'development';

const EDGE_STROKE_COLOR = '#b1b1b7';
const EDGE_STROKE_WIDTH = 2;
const DEFAULT_ZOOM = 1;
const DEFAULT_PAN = { x: 0, y: 0 };

function normalizeEdgeLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 60);
}

function assertUniqueNodeIds(nodes: AppNode[]): void {
  if (!isDev) return;
  const seenIds = new Set<string>();
  const duplicates = new Set<string>();

  nodes.forEach((node) => {
    if (seenIds.has(node.id)) {
      duplicates.add(node.id);
    }
    seenIds.add(node.id);
  });

  if (duplicates.size > 0) {
    console.error('ðŸš¨ INVARIANT VIOLATION: Duplicate node IDs detected:', [...duplicates]);
  }
}

function convertToAppNode(node: WorkflowNode): AppNode {
  const reactNode: AppNode = {
    id: node.id,
    type: node.type as any,
    position: node.position,
    data: node.data,
    parentId: node.parentId || undefined,
  };

  if (node.type === 'group' && (node as any).style) {
    reactNode.style = (node as any).style;
  }

  return reactNode;
}

function convertToWorkflowNode(node: AppNode): WorkflowNode {
  const workflowNode: WorkflowNode = {
    id: node.id,
    type: node.type || 'default',
    position: node.position,
    data: { ...node.data, label: (node.data?.label as string) || '' },
    parentId: node.parentId,
  };

  if (node.type === 'group' && node.style) {
    (workflowNode as any).style = node.style;
  }

  return workflowNode;
}

// ----------------------------------------------------------------------------
// Phase 3: Legacy migration helper (one-time conversion from labels to IDs)
// ----------------------------------------------------------------------------
function migrateConnectionsMap(connectionsMap: ConnectionsMap, nodes: AppNode[]): ConnectionsMap {
  const labelToId = new Map<string, string>();
  const nodeIds = new Set<string>();
  
  nodes.forEach(node => {
    nodeIds.add(node.id);
    const label = (node.data?.label as string) || '';
    if (label && !labelToId.has(label)) {
      labelToId.set(label, node.id);
    }
  });
  
  // Check if migration is needed (source or destination references are label-based).
  const needsMigration = Object.entries(connectionsMap).some(([sourceKey, connections]) => {
    if (!nodeIds.has(sourceKey)) {
      return true;
    }
    if (!Array.isArray(connections)) {
      return false;
    }
    return connections.some((connection) => !nodeIds.has(connection['dest-node']));
  });
  
  if (!needsMigration) {
    return connectionsMap;
  }
  
  console.log('ðŸ”„ Migrating legacy label-based ConnectionsMap to ID-based format');
  
  const migratedMap: ConnectionsMap = {};
  let migratedCount = 0;
  let droppedCount = 0;
  
  Object.entries(connectionsMap).forEach(([sourceKey, connections]) => {
    if (!Array.isArray(connections)) {
      return;
    }

    const sourceId = nodeIds.has(sourceKey) ? sourceKey : labelToId.get(sourceKey);
    
    if (!sourceId) {
      droppedCount += connections.length;
      return;
    }
    
    if (!migratedMap[sourceId]) {
      migratedMap[sourceId] = [];
    }

    connections.forEach((connection) => {
      const destKey = connection['dest-node'];
      const destId = nodeIds.has(destKey) ? destKey : labelToId.get(destKey);
      if (!destId) {
        droppedCount++;
        return;
      }

      migratedMap[sourceId].push({
        ...connection,
        'dest-node': destId,
        index: migratedMap[sourceId].length,
      });
      migratedCount++;
    });
  });
  
  console.log(`âœ… Migration complete: ${migratedCount} edges migrated, ${droppedCount} edges dropped`);
  
  return migratedMap;
}

// ----------------------------------------------------------------------------
// Defensive: Sanitize parentId cycles before processing
// If node A's parentId → B and B's parentId → A (or any longer chain that loops
// back to A), this function detects the cycle and clears parentId on the node
// that closes the loop, preventing infinite recursion downstream.
// ----------------------------------------------------------------------------
function sanitizeParentIdCycles(nodes: AppNode[]): AppNode[] {
  const nodeMap = new Map(nodes.map(n => [n.id, n]));

  // Walk the parent chain for a node; return false if a cycle is found
  const hasValidParentChain = (nodeId: string): boolean => {
    const visited = new Set<string>();
    let current: string | undefined = nodeId;
    while (current) {
      if (visited.has(current)) return false; // cycle
      visited.add(current);
      current = nodeMap.get(current)?.parentId;
    }
    return true;
  };

  let cycleCount = 0;
  const sanitized = nodes.map(n => {
    if (!n.parentId) return n;
    if (!hasValidParentChain(n.id)) {
      cycleCount++;
      console.warn(`⚠️ parentId cycle — removing parentId from node "${n.id}"`);
      return { ...n, parentId: undefined };
    }
    return n;
  });

  if (cycleCount > 0) {
    console.error(`🚨 Removed ${cycleCount} parentId cycle(s) from workflow data. The project was saved with corrupt parent references.`);
  }

  return sanitized;
}


const edgesToConnectionsMap = (edges: Edge[], nodes: AppNode[]): ConnectionsMap => {
  const connectionsMap: ConnectionsMap = {};
  const seenConnections = new Set<string>();
  const nodeIdSet = new Set(nodes.map(n => n.id));
  
  assertUniqueNodeIds(nodes);
  
  edges.forEach((edge) => {
    // CRITICAL: Validate edge references exist
    if (!nodeIdSet.has(edge.source) || !nodeIdSet.has(edge.target)) {
      console.error(`ðŸš¨ Dropping invalid edge: source=${edge.source}, target=${edge.target}`);
      return;
    }
    
    // ALWAYS use node IDs - never labels
    const sourceId = edge.source;
    const targetId = edge.target;
    
    const connectionKey = `${sourceId}|${targetId}`;
    if (seenConnections.has(connectionKey)) return;
    seenConnections.add(connectionKey);
    
    if (!connectionsMap[sourceId]) connectionsMap[sourceId] = [];
    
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

// ----------------------------------------------------------------------------
// Phase 1 & 2: Import logic - ID-only lookup, fail fast, no fallbacks
// ----------------------------------------------------------------------------
const connectionsMapToEdges = (connectionsMap: ConnectionsMap, nodes: AppNode[]): Edge[] => {
  const edges: Edge[] = [];
  let edgeCounter = 0;
  const seenEdges = new Set<string>();
  
  // ID-only lookup map (NO label fallback)
  const nodeIdMap = new Map<string, AppNode>();
  nodes.forEach(n => nodeIdMap.set(n.id, n));
  
  assertUniqueNodeIds(nodes);
  
  // ID-only node finder - NO FALLBACK, NO GUESSING
  const findNodeById = (id: string): AppNode | undefined => nodeIdMap.get(id);

  const createEdgeObject = (
    sourceId: string,
    targetId: string,
    sourceHandle?: string,
    targetHandle?: string,
    legacyEdgeType?: 'LR' | 'TB',
    label?: string
  ): Edge => {
    const edgeType = legacyEdgeType || inferEdgeTypeFromHandleIds(sourceHandle, targetHandle);
    return {
      id: `edge_${edgeCounter++}`,
      source: sourceId,
      target: targetId,
      sourceHandle: normalizeSourceHandleId(sourceHandle) || (edgeType === 'LR' ? 'right' : 'bottom'),
      targetHandle: normalizeTargetHandleId(targetHandle) || (edgeType === 'LR' ? 'left' : 'top'),
      type: 'default',
      animated: false,
      style: { stroke: EDGE_STROKE_COLOR, strokeWidth: EDGE_STROKE_WIDTH },
      markerEnd: { type: MarkerType.Arrow, color: EDGE_STROKE_COLOR },
      data: { edgeType, ...(label ? { label } : {}) },
    };
  };

  const processConnections = (
    sourceNode: AppNode,
    connections: ConnectionsMap[string]
  ) => {
    connections?.forEach((connection) => {
      const targetNode = findNodeById(connection['dest-node']);

      if (!targetNode) {
        console.error(`ðŸš¨ Invalid edge reference. Target node not found: ${connection['dest-node']}`);
        return;
      }

      const edgeKey = `${sourceNode.id}|${targetNode.id}`;
      if (seenEdges.has(edgeKey)) return;
      seenEdges.add(edgeKey);

      edges.push(
        createEdgeObject(
          sourceNode.id,
          targetNode.id,
          connection.sourceHandle || undefined,
          connection.targetHandle || undefined,
          connection.type,
          normalizeEdgeLabel(connection.label)
        )
      );
    });
  };
  
  Object.entries(connectionsMap).forEach(([sourceId, connections]) => {
    if (!Array.isArray(connections)) {
      return;
    }

    const sourceNode = findNodeById(sourceId);
    
    // FAIL FAST: If source not found by ID, drop all its edges
    if (!sourceNode) {
      const edgeCount = connections.length;
      console.error(`ðŸš¨ Invalid edge reference. Source node not found: ${sourceId} (dropping ${edgeCount} edges)`);
      return;
    }
    
    processConnections(sourceNode, connections);
  });
  
  return edges;
};

export interface WorkflowActionsInterface {
  // Workflow actions
  importWorkflow: (workflow: LegacyWorkflowJSON) => void;
  exportWorkflow: () => LegacyWorkflowJSON;
  resetWorkflow: () => void;
  
  // Helper functions
  getNodeByLabel: (label: string) => AppNode | undefined;
  getNodeLabelById: (id: string) => string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createWorkflowActions = (set: any, get: any): WorkflowActionsInterface => ({
  // Workflow actions
  importWorkflow: (workflow: LegacyWorkflowJSON) => set(() => {
    const normalizedWorkflow = normalizeWorkflowJSON(workflow);
    console.log('ðŸ“¥ Importing workflow:', {
      nodeCount: normalizedWorkflow.nodes.length,
      connectionKeys: Object.keys(normalizedWorkflow.connections),
      hasMeta: !!normalizedWorkflow.meta,
    });
    
    const rawNodes: AppNode[] = normalizedWorkflow.nodes.map(convertToAppNode);
    // 🛡️ DEFENSIVE: Break any parentId cycles that may have been persisted
    const nodes: AppNode[] = sanitizeParentIdCycles(rawNodes);
    
    // Phase 3: Migrate legacy label-based connections to ID-based
    const migratedConnections = migrateConnectionsMap(normalizedWorkflow.connections, nodes);
    
    // Convert connections map format back to edges (ID-only, no fallbacks)
    const rawEdges: Edge[] = connectionsMapToEdges(migratedConnections, nodes);
    
    // ðŸ”’ DEFENSIVE: Sanitize edges to ensure all handle references are valid
    // This prevents XYFlow from auto-attaching edges to fallback handles during hydration
    const edges = sanitizeEdges(rawEdges, nodes);
    
    const viewport: Viewport = {
      x: normalizedWorkflow.meta.canvas.pan.x ?? DEFAULT_PAN.x,
      y: normalizedWorkflow.meta.canvas.pan.y ?? DEFAULT_PAN.y,
      zoom: normalizedWorkflow.meta.canvas.zoom ?? DEFAULT_ZOOM,
    };

    // Convert hidden nodes back to Node format
    const hiddenNodes: Record<string, AppNode[]> = {};
    if (normalizedWorkflow.hiddenNodes) {
      Object.entries(normalizedWorkflow.hiddenNodes).forEach(([groupId, workflowNodes]) => {
        hiddenNodes[groupId] = workflowNodes.map(convertToAppNode);
      });
    }

    // Convert hidden edges back to Edge format
    const hiddenEdges: Record<string, Edge[]> = {};
    if (normalizedWorkflow.hiddenEdges) {
      Object.entries(normalizedWorkflow.hiddenEdges).forEach(([groupId, workflowConnections]) => {
        const rawHiddenEdges = workflowConnections.map(conn => {
          const label = normalizeEdgeLabel(conn.label);
          return {
          id: `${conn.source}-${conn.target}`,
          source: conn.source,
          target: conn.target,
          sourceHandle: normalizeSourceHandleId(conn.sourceHandle),
          targetHandle: normalizeTargetHandleId(conn.targetHandle),
          type: 'default',
          data: {
            edgeType: conn.type,
            ...(label ? { label } : {}),
          }
        };
        });
        
        // ðŸ”’ DEFENSIVE: Sanitize hidden edges too
        // Use all nodes (visible + hidden) for validation
        const allNodesForGroup = [...nodes, ...(hiddenNodes[groupId] || [])];
        hiddenEdges[groupId] = sanitizeEdges(rawHiddenEdges, allNodesForGroup);
      });
    }
    
    // Recalculate group boundaries to ensure they fit their children
    // Two-pass approach:
    // 1. Bottom-up: Recalculate each group's size based on its children
    // 2. Top-down: Expand parent groups to contain their updated children
    const recalculateGroupBoundaries = (nodes: AppNode[]): AppNode[] => {
      const nodeMap = new Map(nodes.map(n => [n.id, n]));
      
      // Find all groups and calculate their depth in the hierarchy
      const groups = nodes.filter(n => n.type === 'group');
      const groupDepth = new Map<string, number>();

      // inProgress tracks calls currently on the call stack — detects cycles
      // (groupDepth only memoizes *completed* calls, not in-progress ones)
      const inProgress = new Set<string>();

      const calculateNodeDepth = (groupId: string): number => {
        if (groupDepth.has(groupId)) return groupDepth.get(groupId)!;
        if (inProgress.has(groupId)) {
          // Cycle detected — break it by treating this node as a root
          console.warn(`⚠️ parentId cycle detected at group "${groupId}" — breaking cycle`);
          groupDepth.set(groupId, 0);
          return 0;
        }

        inProgress.add(groupId);

        const group = nodeMap.get(groupId);
        if (!group || !group.parentId) {
          inProgress.delete(groupId);
          groupDepth.set(groupId, 0);
          return 0;
        }

        const parentDepth = calculateNodeDepth(group.parentId);
        inProgress.delete(groupId);
        const depth = parentDepth + 1;
        groupDepth.set(groupId, depth);
        return depth;
      };

      groups.forEach(g => calculateNodeDepth(g.id));
      
      // Sort groups by depth (deepest first) to process nested groups bottom-up
      const sortedGroups = [...groups].sort((a, b) => 
        (groupDepth.get(b.id) || 0) - (groupDepth.get(a.id) || 0)
      );
      
      // Process each group and maintain updated dimensions
      let updatedNodes = [...nodes];
      
      for (const group of sortedGroups) {
        const children = updatedNodes.filter(n => n.parentId === group.id);
        if (children.length === 0) continue;

        const calculateChildBounds = (child: AppNode) => {
          let width: number;
          let height: number;

          if (child.type === 'sticky-note') {
            const stickyData = child.data as Record<string, unknown>;
            width = (stickyData?.width as number) || DEFAULT_STICKY_NOTE_WIDTH;
            height = (stickyData?.height as number) || DEFAULT_STICKY_NOTE_HEIGHT;
          } else if (child.type === 'group') {
            const updatedChild = nodeMap.get(child.id);
            width = (updatedChild?.style?.width as number) || (child.style?.width as number) || DEFAULT_GROUP_WIDTH;
            height = (updatedChild?.style?.height as number) || (child.style?.height as number) || DEFAULT_GROUP_HEIGHT;
          } else {
            width = child.width || (child.style?.width as number) || DEFAULT_NODE_WIDTH;
            height = child.height || (child.style?.height as number) || DEFAULT_NODE_HEIGHT;
          }

          return {
            left: child.position.x,
            top: child.position.y,
            right: child.position.x + width,
            bottom: child.position.y + height,
          };
        };

        const childBounds = children.map(calculateChildBounds);

        const minChildX = Math.min(...childBounds.map(b => b.left));
        const minChildY = Math.min(...childBounds.map(b => b.top));
        const maxChildX = Math.max(...childBounds.map(b => b.right));
        const maxChildY = Math.max(...childBounds.map(b => b.bottom));

        const requiredWidth = (maxChildX - minChildX) + (GROUP_PADDING * 2);
        const requiredHeight = (maxChildY - minChildY) + (GROUP_PADDING * 2);

        const snappedWidth = Math.ceil(requiredWidth / GRID_SIZE) * GRID_SIZE;
        const snappedHeight = Math.ceil(requiredHeight / GRID_SIZE) * GRID_SIZE;

        updatedNodes = updatedNodes.map(n => {
          if (n.id !== group.id) return n;

          const currentWidth = typeof n.style?.width === 'number' ? n.style.width : undefined;
          const currentHeight = typeof n.style?.height === 'number' ? n.style.height : undefined;

          const nextWidth = currentWidth === undefined
            ? Math.max(snappedWidth, DEFAULT_GROUP_WIDTH)
            : Math.max(currentWidth, snappedWidth);

          const nextHeight = currentHeight === undefined
            ? Math.max(snappedHeight, DEFAULT_GROUP_HEIGHT)
            : Math.max(currentHeight, snappedHeight);

          if (currentWidth !== undefined && currentHeight !== undefined &&
              nextWidth === currentWidth && nextHeight === currentHeight) {
            return n;
          }

          return {
            ...n,
            style: {
              ...n.style,
              width: nextWidth,
              height: nextHeight,
            },
          };
        });

        const updatedGroup = updatedNodes.find(n => n.id === group.id);
        if (updatedGroup) {
          nodeMap.set(group.id, updatedGroup);
        }
      }

      return updatedNodes;
    };
    
    const recalculatedNodes = recalculateGroupBoundaries(nodes);
    
    return {
      nodes: recalculatedNodes,
      edges,
      viewport,
      stickyNotes: normalizedWorkflow.stickyNotes || [],
      // Restore group state
      hiddenNodes,
      hiddenEdges,
      selectedNodes: [],
      selectedEdges: [],
      isDirty: false
    };
  }),
  
  exportWorkflow: (): LegacyWorkflowJSON => {
    const state = get();
    
    // Debug logging for edge export verification
    console.log('ðŸ“Š Export snapshot:', {
      nodeCount: state.nodes.length,
      edgeCount: state.edges.length,
      hasEdges: state.edges.length > 0,
    });
    
    // Convert hidden nodes to WorkflowNode format
    const hiddenNodesConverted: Record<string, WorkflowNode[]> = {};
    Object.entries(state.hiddenNodes || {}).forEach(([groupId, nodes]) => {
      hiddenNodesConverted[groupId] = (nodes as AppNode[]).map(convertToWorkflowNode);
    });

    // Convert hidden edges to WorkflowConnection format
    const hiddenEdgesConverted: Record<string, WorkflowConnection[]> = {};
    Object.entries(state.hiddenEdges || {}).forEach(([groupId, edges]) => {
      hiddenEdgesConverted[groupId] = (edges as Edge[]).map((edge: Edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: toConnectionMapHandleId(edge.sourceHandle),
        targetHandle: toConnectionMapHandleId(edge.targetHandle),
        type: (edge.data?.edgeType as 'LR' | 'TB') || 'LR',
        label: normalizeEdgeLabel(edge.data?.label),
      }));
    });
    
    const connectionsMap = edgesToConnectionsMap(state.edges, state.nodes);
    
    // âš ï¸ DEBUG: Log edge details before export
    const edgeDetails = state.edges.map((e: Edge) => `${e.source}â†’${e.target}`).join(', ');
    console.log(`ðŸ“Š Export snapshot: {edgeCount: ${state.edges.length}, edges: [${edgeDetails}]}`);
    
    const result: LegacyWorkflowJSON = {
      nodes: state.nodes.map(convertToWorkflowNode),
      connections: connectionsMap,
      stickyNotes: state.stickyNotes,
      // Include group state
      hiddenNodes: Object.keys(hiddenNodesConverted).length > 0 ? hiddenNodesConverted : undefined,
      hiddenEdges: Object.keys(hiddenEdgesConverted).length > 0 ? hiddenEdgesConverted : undefined,
      meta: {
        canvas: {
          zoom: state.viewport?.zoom ?? DEFAULT_ZOOM,
          pan: {
            x: state.viewport?.x ?? DEFAULT_PAN.x,
            y: state.viewport?.y ?? DEFAULT_PAN.y
          }
        }
      }
    };

    // Verify connections were exported
    console.log('ðŸ”— Connection export result:', {
      connectionNodeCount: Object.keys(connectionsMap).length,
      totalConnections: Object.values(connectionsMap).reduce((sum, node) =>
        sum + (Array.isArray(node) ? node.length : 0), 0
      ),
    });
    
    return result;
  },
  
  resetWorkflow: () => {
    useModelStore.getState().resetModel();
    useModelStore.getState().clearHistory();
    set(() => ({
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      stickyNotes: [],
      selectedNodes: [],
      selectedEdges: [],
      // Reset group state
      hiddenNodes: {},
      hiddenEdges: {},
      clipboard: null,
      isDirty: false,
      pendingEdgeLabelEditId: null,
      // Reset transient nav history (no active view after full reset)
      navHistory: [],
      navHistoryCursor: -1,
    }));
  },
  
  // Helper functions
  getNodeByLabel: (label: string) => {
    const state = get();
    return state.nodes.find((node: AppNode) => node.data?.label === label);
  },
  
  getNodeLabelById: (id: string) => {
    const state = get();
    const node = state.nodes.find((node: AppNode) => node.id === id);
    return node?.data?.label as string || id;
  },
});
