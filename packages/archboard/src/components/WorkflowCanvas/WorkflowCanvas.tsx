"use client";

import React, { 
  useCallback, 
  useRef, 
  useImperativeHandle, 
  forwardRef, 
  useEffect,
  useState,
  useMemo,
} from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  ReactFlowProvider,
  BackgroundVariant,
  ConnectionMode,
  MarkerType,
  SelectionMode,
  NodeToolbar,
  Panel,
  Position,
} from '@xyflow/react';
import { ArrowLeft, ArrowRight, Download, Expand, Minimize2, Workflow } from 'lucide-react';
import type { Edge, Node, ReactFlowInstance, Viewport } from '@xyflow/react';
import { useWorkflowStore, appEdgeToModelEdge } from '../../stores/workflowStore';
import { useModelStore } from '../../stores/modelStore';
import { useSmartAutosave } from '../../utils/smartAutosave';
import { autoLayoutNodes, getHierarchicalLayout } from '../../utils/layout';
import { getC4Layout } from '../../utils/c4Layout';
import { EdgeContextProvider } from './EdgeContext';
import { edgeTypes } from './edgeTypes';
import WorkflowConnectionLine from './WorkflowConnectionLine';
import NodePalette from './NodePalette';
import ContextMenu from '../ContextMenu/ContextMenu';
import { RenameDialog } from './RenameDialog';
import { GroupDeleteDialog } from './GroupDeleteDialog';
import { NodeDeleteDialog } from './NodeDeleteDialog';
import ColorPicker from './ColorPicker';
import { nodeTypes } from './nodeTypes';
import type { WorkflowCanvasRef, WorkflowJSON, NodeType, AppNode, AppEdge, WorkflowNodeType, WorkflowLayoutEntry } from '../../types/workflow';
import { snapToGrid, GRID_SIZE } from '../../utils/grid';
import { debugLog } from '../../utils/debugLog';
import { mapLegacyTypeToCanonicalType } from '../../utils/nodeRegistry';
import { inferEdgeTypeFromHandleIds } from '../../utils/edgeHandles';
import { useConnectionValidation } from '../../hooks/useConnectionValidation';
import { useDialogState } from '../../hooks/useDialogState';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { useContextMenuActions } from '../../hooks/useContextMenuActions';
import { getAbsolutePosition } from '../../stores/modules/groupActions/utils';
import { getAllowedNodeTypesForView } from '../../stores/viewDerived';
import {
  // Helper functions
  alignConnectionToDragStart,
  type ConnectStartHandle,
  getSnappedCanvasPosition,
} from './helpers';
import { SidePanel, NodeSidePanel, GroupSidePanel, EdgeSidePanel, ConnectionsTab } from '../SidePanel';
import { renderHeaderIcon } from '../../utils/nodeIcons';
import {
  AUTOSAVE_DEBOUNCE_MS,
  SNAPSHOT_INTERVAL_MS,
  ERROR_MESSAGE_DURATION_MS,
  FIT_VIEW_PADDING,
  SELECTION_CLEAR_DELAY_MS,
  IMPERATIVE_FIT_VIEW_PADDING,
  FIT_VIEW_MIN_ZOOM,
  FIT_VIEW_MAX_ZOOM,
  GROUP_PADDING,
  GROUP_TOP_CLEARANCE,
} from '../../constants/canvas';

// WorkflowNode and StickyNoteNode are now imported via nodeTypes.ts

export interface WorkflowCanvasProps {
  projectId?: string;
  onSave?: (workflow: WorkflowJSON) => Promise<void>;
  enableAutoSave?: boolean;
  className?: string;
  /** Called when a node/group/edge side panel is opened */
  onPanelOpen?: () => void;
  /** Called when the side panel is closed */
  onPanelClose?: () => void;
}

// nodeTypes is imported from ./nodeTypes.ts

const defaultEdgeOptions = {
  style: { stroke: '#d4d4d8', strokeWidth: 2 },
  markerEnd: { type: MarkerType.ArrowClosed, color: '#d4d4d8' },
  zIndex: 150, // Above groups (z-index 100), below regular nodes (z-index 2000)
};

// Palette button styles - extracted to avoid creating new objects on each render
const PALETTE_BUTTON_STYLES = {
  backgroundColor: 'var(--dashboard-surface-elevated)',
  borderColor: 'var(--dashboard-border-subtle)',
  color: 'var(--dashboard-text)',
  boxShadow: 'var(--dashboard-shadow-soft)',
  borderRadius: 0,
} as const;

const PALETTE_BUTTON_HOVER_STYLES = {
  backgroundColor: 'var(--dashboard-surface)',
  borderColor: 'var(--dashboard-border-strong)',
  transform: 'translateY(-1px)',
  boxShadow: 'var(--dashboard-shadow-strong)',
  borderRadius: 0,
} as const;

function inferEdgeTypeFromHandles(sourceHandle?: string | null, targetHandle?: string | null): 'LR' | 'TB' {
  return inferEdgeTypeFromHandleIds(sourceHandle, targetHandle);
}

const WorkflowCanvasComponent = forwardRef<WorkflowCanvasRef, WorkflowCanvasProps>(
  ({ 
    projectId,
    onSave, 
    enableAutoSave = true, 
    className,
    onPanelOpen,
    onPanelClose,
  }, ref) => {
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const reactFlowInstance = useRef<ReactFlowInstance<AppNode, AppEdge> | null>(null);
  const archboardScopeRef = useRef<HTMLDivElement>(null);
  const connectStartRef = useRef<ConnectStartHandle>({ nodeId: null, handleId: null });
  const isDeletingRef = useRef(false); // Track deletion state
    
    // Use Zustand store as single source of truth for ReactFlow state
    const nodes = useWorkflowStore((s) => s.nodes);
    const edges = useWorkflowStore((s) => s.edges);
    const onNodesChange = useWorkflowStore((s) => s.onNodesChange);
    const onEdgesChange = useWorkflowStore((s) => s.onEdgesChange);
    const onConnect = useWorkflowStore((s) => s.onConnect);
    const activeViewId = useModelStore((s) => s.activeViewId);

    const renderNodes = useMemo(() => {
      return nodes.map((node): AppNode => {
        if (node.type === 'sticky-note') {
          return node;
        }

        // Group nodes are containers — keep their z-index pinned at 100 so they
        // always sit below edges (150) and regular nodes (2000), even when selected.
        // React Flow's elevateNodesOnSelect adds 1000, so selected groups reach
        // z-index 1100 — still safely below regular nodes.
        if (node.type === 'group') {
          return { ...node, zIndex: 100 } as AppNode;
        }

        // Collapsed group cards must render with their own component — pass through
        // without overwriting type, and keep them above group containers.
        if (node.type === 'collapsed-group') {
          return { ...node, zIndex: 200 } as AppNode;
        }

        const data = node.data as Record<string, unknown>;
        const rawType =
          (data?.c4Type as string) ||
          (data?.registryType as string) ||
          (data?.c4Level as string) ||
          node.type;

        const c4Type = mapLegacyTypeToCanonicalType(rawType);

        return {
          ...node,
          zIndex: 1200,
          type: 'workflow' as WorkflowNodeType,
          data: {
            ...node.data,
            c4Type,
          },
        } as AppNode;
      });
    }, [nodes]);
    
    // Other store actions
    const {
      setNodes: setStoreNodes,
      setEdges: setStoreEdges,
      addNode,
      updateNode,
      removeNode,
      addEdge: addStoreEdge,
      forceRemoveEdge,
      saveToHistory,
      exportToJSON,
      importFromJSON,
      isDirty,
      markClean,
      openMenu,
      closeMenu,
      setViewport: setStoreViewport,
      setSelectedStickyNotes,
      setSelectedNodes,
      setSelectedEdges,
      expandAll,
      reduceAll,
      attachNodeToGroup,
      pendingEdgeLabelEditId,
      setPendingEdgeLabelEditId,
    } = useWorkflowStore();

    // Current view kind for C4-aware layout
    const viewKind = useModelStore((s) => s.views[s.activeViewId]?.kind ?? 'context');

    // Navigation history
    const navHistory = useWorkflowStore((s) => s.navHistory);
    const navHistoryCursor = useWorkflowStore((s) => s.navHistoryCursor);
    const navBack = useWorkflowStore((s) => s.navBack);
    const navForward = useWorkflowStore((s) => s.navForward);
    const rederiveFromModel = useWorkflowStore((s) => s.rederiveFromModel);
    // Targeted selectors for tooltip names — return primitives so position updates don't trigger re-renders
    const prevViewName = useModelStore((s) => {
      const prevId = navHistoryCursor > 0 ? navHistory[navHistoryCursor - 1] : null;
      return prevId ? (s.views[prevId]?.name ?? 'Previous view') : undefined;
    });
    const nextViewName = useModelStore((s) => {
      const nextId = navHistoryCursor < navHistory.length - 1 ? navHistory[navHistoryCursor + 1] : null;
      return nextId ? (s.views[nextId]?.name ?? 'Next view') : undefined;
    });

    // Active view kind for palette filtering
    const activeViewKind = useModelStore((s) => {
      const view = s.views[s.activeViewId];
      return view?.kind ?? 'context';
    });

    // Scope node for the active view (non-null when in app/component views)
    const activeScopeNodeId = useModelStore((s) => {
      const view = s.views[s.activeViewId];
      return view?.scopeNodeId ?? null;
    });

    // Palette state
    const [isPaletteOpen, setIsPaletteOpen] = useState(false);
    const [mounted, setMounted] = useState(false);
    const [isMounted, setIsMounted] = useState(false);
    // True once ReactFlow fires onInit — used to guard the palette Plus button
    const [isCanvasReady, setIsCanvasReady] = useState(false);
    // Interactivity toggle — mirrors the ReactFlow built-in lock button state
    const [isInteractive, setIsInteractive] = useState(true);

    // Error message state
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    // Side panel state
    const [panelItemId, setPanelItemId] = useState<string | null>(null);
    const [panelItemType, setPanelItemType] = useState<'node' | 'group' | 'edge' | null>(null);
    // When true the SidePanel skips its CSS slide transition (used for context-switch closes)
    const [panelInstantClose, setPanelInstantClose] = useState(false);
    // Keeps the last non-null item so slide-out animation still shows content while closing
    const panelContentRef = useRef<{ id: string; type: 'node' | 'group' | 'edge' } | null>(null);
    // True while the connections tab has active edge highlights via selected:true.
    // Used in handleSelectionChange to avoid closing a node panel when highlighted edges deselect.
    const edgesHighlightedByConnectionsTabRef = useRef(false);

    const openPanel = useCallback((id: string, type: 'node' | 'group' | 'edge') => {
      panelContentRef.current = { id, type };
      setPanelInstantClose(false); // always animate open
      setPanelItemId(id);
      setPanelItemType(type);
      onPanelOpen?.();
    }, [onPanelOpen]);

    const closePanel = useCallback((opts?: { skipRFDeselect?: boolean }) => {
      // Keep panelContentRef intact so the slide-out animation renders the last content
      setPanelItemId(null);
      setPanelItemType(null);
      // Clear any edge highlights/selections that were set by the connections tab
      edgesHighlightedByConnectionsTabRef.current = false;
      // Deselect everything on the canvas so the visual selection ring is removed
      // when switching contexts (e.g. chat panel opens, palette opens, manual close).
      // skipRFDeselect=true is used when called from handleSelectionChange to prevent
      // a feedback loop where closing the panel immediately deselects the newly-selected node.
      if (!opts?.skipRFDeselect) {
        reactFlowInstance.current?.setNodes((nds) => nds.map((n) => ({ ...n, selected: false })));
        reactFlowInstance.current?.setEdges((eds) =>
          eds.map((e) => ({ ...e, selected: false, data: { ...e.data, highlighted: false } }))
        );
      }
      onPanelClose?.();
    }, [onPanelClose]);

    /** Closes the panel immediately with no slide animation. Use when a context-switch
     *  (e.g. chat panel opening) happens simultaneously with a canvas resize, so the two
     *  competing movements don't create a broken animation. */
    const closePanelInstant = useCallback(() => {
      setPanelInstantClose(true);
      setPanelItemId(null);
      setPanelItemType(null);
      edgesHighlightedByConnectionsTabRef.current = false;
      reactFlowInstance.current?.setNodes((nds) => nds.map((n) => ({ ...n, selected: false })));
      reactFlowInstance.current?.setEdges((eds) =>
        eds.map((e) => ({ ...e, selected: false, data: { ...e.data, highlighted: false } }))
      );
      onPanelClose?.();
    }, [onPanelClose]);

    // Dialog state (rename, group delete, node delete, color picker)
    const {
      showRenameDialog,
      renameValue,
      renamingNodeId,
      openRenameDialog,
      closeRenameDialog,
      setRenameValue,
      showGroupDeleteDialog,
      groupToDelete,
      openGroupDeleteDialog,
      closeGroupDeleteDialog,
      showNodeDeleteDialog,
      nodeDeleteInfo,
      openNodeDeleteDialog,
      closeNodeDeleteDialog,
      showColorPicker,
      colorPickerNodeIds,
      colorPickerCurrentColor,
      colorPickerPosition,
      openColorPicker,
      closeColorPicker,
    } = useDialogState();

    // Node attachment state
    const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
    const [potentialAttachGroup, setPotentialAttachGroup] = useState<string | null>(null);
    // Stores the final drag-stop position keyed by node ID.
    // Read by the Attach button to sync the node's current position to the store
    // before calling attachNodeToGroup (which reads from the Zustand snapshot).
    const lastDragStopPositionRef = useRef<Record<string, { x: number; y: number }>>({});

    // Context menu node addition state
    const [contextMenuAddPosition, setContextMenuAddPosition] = useState<{ x: number; y: number } | null>(null);
    const [autoConnectSourceNodeId, setAutoConnectSourceNodeId] = useState<string | null>(null);
    // When set, a newly created node from the palette will be auto-attached to this group
    const [contextMenuTargetGroupId, setContextMenuTargetGroupId] = useState<string | null>(null);

    // Layout mode constant - using C4 hierarchical layout
    const LAYOUT_MODE = 'c4' as const;

    // Stable ref to nodes - drag handlers read this at call-time,
    // so hit-detection always sees the current node list without
    // needing to be re-created on every render.
    const nodesRef = useRef(nodes);
    nodesRef.current = nodes;

    // Handle drag start for attachment tracking
    const handleNodeDragStart = useCallback((_: React.MouseEvent, node: Node) => {
      debugLog('DRAG', 'Node drag started', node.id);
    }, []);

    // Handle drag stop - check for node attachment to groups
    const handleNodeDragStop = useCallback((_: React.MouseEvent, node: Node) => {
      // Sticky notes are pure annotations — they never attach to groups
      if (node.type === 'sticky-note') {
        setDraggedNodeId(null);
        setPotentialAttachGroup(null);
        return;
      }

      // Node already has a parent - skip attachment detection entirely
      if (node.parentId) {
        setDraggedNodeId(null);
        setPotentialAttachGroup(null);
        return;
      }

      // Scope groups' visual parentId is managed by C4 derivation (c4ParentId chain),
      // not by manual drag-attachment. Attaching them to a group would be overridden
      // on the next rederive, causing the "weird-then-normal" visual glitch.
      if ((node.data as Record<string, unknown>)?.isScopeGroup === true) {
        setDraggedNodeId(null);
        setPotentialAttachGroup(null);
        return;
      }

      // Read current nodes from ref - always up to date, no stale closure
      const currentNodes = nodesRef.current;

      const nodeWidth = node.width ?? 150;
      const nodeHeight = node.height ?? 50;
      const centerX = node.position.x + nodeWidth / 2;
      const centerY = node.position.y + nodeHeight / 2;

      // Find a top-level group that contains the dropped node's center
      let matchedGroupId: string | null = null;

      for (const n of currentNodes) {
        if (n.type !== 'group' || n.id === node.id || n.parentId) continue;

        const width = typeof n.style?.width === 'number' ? n.style.width : 300;
        const height = typeof n.style?.height === 'number' ? n.style.height : 200;

        if (
          centerX >= n.position.x &&
          centerX <= n.position.x + width &&
          centerY >= n.position.y &&
          centerY <= n.position.y + height
        ) {
          matchedGroupId = n.id;
          break; // First match wins - same as .find() but exits early without building a result object
        }
      }

      if (matchedGroupId) {
        lastDragStopPositionRef.current[node.id] = { x: node.position.x, y: node.position.y };
        setDraggedNodeId(node.id);
        setPotentialAttachGroup(matchedGroupId);
      } else {
        setDraggedNodeId(null);
        setPotentialAttachGroup(null);
      }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Smart autosave with debouncing and local-first approach
    const autosave = useSmartAutosave(exportToJSON, isDirty, {
      projectId: projectId || 'default',
      onSave: async (workflow) => {
        if (onSave) {
          await onSave(workflow);
          markClean();
        }
      },
      debounceMs: AUTOSAVE_DEBOUNCE_MS,
      snapshotIntervalMs: SNAPSHOT_INTERVAL_MS,
      enabled: enableAutoSave && !!projectId && !!onSave,
    });
    // Manage palette mount state
    useEffect(() => {
      if (isPaletteOpen) {
        setMounted(true);
      }
    }, [isPaletteOpen]);

    // Close palette when canvas is locked
    useEffect(() => {
      if (!isInteractive && isPaletteOpen) {
        setIsPaletteOpen(false);
        setContextMenuAddPosition(null);
        setAutoConnectSourceNodeId(null);
        setContextMenuTargetGroupId(null);
      }
    }, [isInteractive, isPaletteOpen]);

    // Side panel is always available once the component mounts
    useEffect(() => {
      setIsMounted(true);
    }, []);

    // Handle transition end to unmount when closing
    const handlePaletteTransitionEnd = useCallback(() => {
      if (!isPaletteOpen) {
        setMounted(false);
      }
    }, [isPaletteOpen]);

    const handleDownloadWorkflowJson = useCallback(() => {
      const workflow = exportToJSON();
      const json = JSON.stringify(workflow, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filenamePrefix = projectId ? `arch-workflow-${projectId}` : 'arch-workflow';

      anchor.href = url;
      anchor.download = `${filenamePrefix}-${timestamp}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    }, [exportToJSON, projectId]);
    // Use connection validation hook
    const { validateConnection } = useConnectionValidation();

    const showErrorMessage = useCallback((message: string) => {
      setErrorMessage(message);
      setTimeout(() => setErrorMessage(null), ERROR_MESSAGE_DURATION_MS);
    }, []);

    // Set/clear data-connecting attribute on the archboard scope div so CSS can
    // reveal the MagneticHandle CirclePlus icon on all handles while dragging.
    const handleConnectStart = useCallback((_: unknown, params?: { nodeId?: string | null; handleId?: string | null }) => {
      archboardScopeRef.current?.setAttribute('data-connecting', 'true');
      connectStartRef.current = {
        nodeId: params?.nodeId ?? null,
        handleId: params?.handleId ?? null,
      };
    }, []);

    const handleConnectEnd = useCallback(() => {
      archboardScopeRef.current?.removeAttribute('data-connecting');
      connectStartRef.current = { nodeId: null, handleId: null };
    }, []);

    // Handle connections between nodes - wraps store's onConnect with validation
    const handleConnect = useCallback(
      (params: Parameters<typeof onConnect>[0]) => {
        const directionAwareParams = alignConnectionToDragStart(params, connectStartRef.current);
        const validation = validateConnection(directionAwareParams);
        
        if (!validation.isValid) {
          showErrorMessage(validation.errorMessage || 'Invalid connection');
          return;
        }

        // Call store's onConnect - it handles edge creation and history
        // Pass validated edge type along with connection
        const newEdgeId = onConnect({
          ...directionAwareParams,
          type: validation.edgeType,
        } as typeof directionAwareParams & { type?: string });

        // Open side panel on the new edge
        if (newEdgeId) {
          openPanel(newEdgeId, 'edge');
        }
      },
      [onConnect, validateConnection, showErrorMessage, openPanel]
    );

    // Handle drag over for node palette
    const onDragOver = useCallback((event: React.DragEvent) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    }, []);

    // Handle drop from node palette
    const onDrop = useCallback(
      (event: React.DragEvent) => {
        event.preventDefault();

        const nodeTypeData = event.dataTransfer.getData('application/reactflow');
        if (!nodeTypeData) return;

        const nodeType: NodeType = JSON.parse(nodeTypeData);
        const reactFlowBounds = reactFlowWrapper.current?.getBoundingClientRect();
        
        if (!reactFlowBounds || !reactFlowInstance.current) return;

        const position = reactFlowInstance.current.screenToFlowPosition({
          x: event.clientX - reactFlowBounds.left,
          y: event.clientY - reactFlowBounds.top,
        });

        // Snap position to grid
        let snappedPosition = snapToGrid(position);

        // Auto-inside: when this child view has a scope group, clamp drop position
        // so new nodes land inside the scope group bounds instead of outside it.
        {
          const ms = useModelStore.getState();
          const av = ms.views[ms.activeViewId];
          const scopeEntry = av?.scopeNodeId ? av.layout[av.scopeNodeId] : null;
          if (scopeEntry && nodeType.type !== 'group') {
            const minX = scopeEntry.x + GROUP_PADDING;
            const minY = scopeEntry.y + GROUP_PADDING + GROUP_TOP_CLEARANCE;
            snappedPosition = {
              x: Math.max(snappedPosition.x, minX),
              y: Math.max(snappedPosition.y, minY),
            };
          }
        }

        // Group palette item: drop an empty group at the cursor position
        if (nodeType.type === 'group') {
          const groupCount = nodes.filter(n => n.type === 'group').length + 1;
          const groupNode: AppNode = {
            id: `group_${Date.now()}`,
            type: 'group',
            position: snappedPosition,
            data: {
              label: `Group ${groupCount}`,
            },
            style: { width: 480, height: 240 },
          } as AppNode;
          // addNode syncs to model (addModelNode internally) and re-derives immediately.
          // Groups are purely visual — they never inherit c4ParentId or C4 hierarchy.
          addNode(groupNode);
          useModelStore.getState().updateGroupStyle(groupNode.id, { width: 480, height: 240 });
          saveToHistory();
          setIsPaletteOpen(false);
          setAutoConnectSourceNodeId(null);
          return;
        }

        const canonicalType =
          (nodeType.data?.c4Type as string) ||
          mapLegacyTypeToCanonicalType(nodeType.type);

        const newNodeId = `${canonicalType}-${Date.now()}`;
        const nodeCounter = nodes.filter(n => n.data?.c4Type === canonicalType).length + 1;
        const newNode: AppNode = {
          id: newNodeId,
          type: 'workflow',
          position: snappedPosition,
          data: {
            ...nodeType.data,
            label: `${nodeType.label} ${nodeCounter}`,  // Unique: "Container 1", "Container 2", etc
            icon: nodeType.icon,
            c4Type: canonicalType as 'system' | 'person' | 'container' | 'component' | 'store',
            scope: 'internal' as const,
          },
          // In scoped views (app/component), record the C4 semantic parent so the
          // ancestry resolver (hasAncestor) can find this node. This is separate
          // from `parentId` which is reserved for visual ReactFlow group nesting.
          // Upper-level types (e.g. system/person added from an app view) do NOT get
          // c4ParentId — they are context actors, not children of the scope node.
          ...(activeScopeNodeId && getAllowedNodeTypesForView(activeViewKind).includes(canonicalType)
            ? { c4ParentId: activeScopeNodeId }
            : {}),
        };

        addNode(newNode);

        // Persist upper-level nodes into the view's addNodeIds override so they survive
        // re-derivation. Primary types (container/store in app view, component in component
        // view) are already included by buildDerivedBaseNodeSet; upper-level types are not,
        // so we pin them explicitly — same mechanism as handleExistingNodeAdd.
        if (!getAllowedNodeTypesForView(activeViewKind).includes(canonicalType)) {
          const ms = useModelStore.getState();
          const existing = ms.views[ms.activeViewId]?.membership?.overrides?.addNodeIds ?? [];
          ms.setDerivedOverrides(ms.activeViewId, { addNodeIds: [...existing, newNodeId] });
        }

        // If there's an auto-connect source node, create an edge
        if (autoConnectSourceNodeId) {
          const sourceNode = nodes.find(n => n.id === autoConnectSourceNodeId);
          if (sourceNode) {
            const newEdge: Edge = {
              id: `edge-${Date.now()}`,
              source: autoConnectSourceNodeId,
              target: newNodeId,
              sourceHandle: 'bottom',  // Always specify handles
              targetHandle: 'top',
              type: 'default',
              data: { edgeType: 'TB' },
            };
            
            addStoreEdge(newEdge);
          }
        }

        saveToHistory();
        
        // Open side panel for the newly created node
        openPanel(newNodeId, 'node');
        
        // If this was triggered from a group context menu, attach the new node inside the group
        if (contextMenuTargetGroupId) {
          attachNodeToGroup(newNodeId, contextMenuTargetGroupId);
          setContextMenuTargetGroupId(null);
        }

        // Close the palette and clear auto-connect state after successfully adding a node
        setIsPaletteOpen(false);
        setAutoConnectSourceNodeId(null);
      },
      [addNode, activeScopeNodeId, activeViewKind, autoConnectSourceNodeId, addStoreEdge, saveToHistory, openPanel, setIsPaletteOpen, nodes, contextMenuTargetGroupId, attachNodeToGroup, setContextMenuTargetGroupId]
    );

    // Handle node palette drag start
    const onNodeDragStart = useCallback((event: React.DragEvent, nodeType: NodeType) => {
      event.dataTransfer.setData('application/reactflow', JSON.stringify(nodeType));
      event.dataTransfer.effectAllowed = 'move';
    }, []);

    // Handle edge operations
    const handleEdgeDelete = useCallback((edgeId: string) => {
      // Check if this is a tunnel edge (connected to a collapsed group)
      const edge = edges.find(e => e.id === edgeId);
      if (edge?.data?.isTunneled) {
        // Prevent deletion of tunnel edges
        debugLog('EDGE', 'Preventing deletion of tunnel edge', edgeId);
        return;
      }
      
      // Use forceRemoveEdge for explicit deletion (bypasses tunnel protection check)
      forceRemoveEdge(edgeId);
      saveToHistory();
    }, [edges, forceRemoveEdge, saveToHistory]);

    const handleEdgeLabelUpdate = useCallback((edgeIdOrModelId: string, nextLabel: string) => {
      let modelEdgeId = edgeIdOrModelId;
      const targetEdge = edges.find(e => e.id === edgeIdOrModelId);
      if (targetEdge?.data?.isProxy) {
        modelEdgeId = targetEdge.data.originalEdgeId as string;
      }
      const trimmed = nextLabel.trim();
      const normalized = trimmed ? trimmed.slice(0, 60) : undefined;
      let didUpdate = false;

      setStoreEdges(
        edges.map((edge) => {
          if (edge.id !== edgeIdOrModelId && edge.id !== modelEdgeId && !(edge.data?.isProxy && edge.data?.originalEdgeId === modelEdgeId)) {
            return edge;
          }
          const nextData = { ...(edge.data || {}) } as Record<string, unknown>;
          const prevLabel = typeof nextData.label === 'string' ? nextData.label : undefined;
          if (prevLabel === normalized) return edge;

          if (normalized) {
            nextData.label = normalized;
          } else {
            delete nextData.label;
          }
          didUpdate = true;
          return { ...edge, data: nextData };
        })
      );

      if (didUpdate) {
        useModelStore.getState().updateModelEdge(modelEdgeId, { name: normalized });
        useWorkflowStore.getState().markDirty();
        saveToHistory();
      }
    }, [edges, saveToHistory, setStoreEdges]);

    const handleConsumePendingEdgeLabelEdit = useCallback((edgeId: string) => {
      if (pendingEdgeLabelEditId === edgeId) {
        setPendingEdgeLabelEditId(null);
      }
    }, [pendingEdgeLabelEditId, setPendingEdgeLabelEditId]);

    // Handle node addition from context menu
    const handleNodeAdditionFromContextMenu = useCallback((nodeType: NodeType) => {
      if (!contextMenuAddPosition || !reactFlowInstance.current) return;

      // Convert screen coordinates to canvas coordinates
      const canvasPosition = reactFlowInstance.current.screenToFlowPosition(contextMenuAddPosition);
      const snappedPosition = snapToGrid(canvasPosition);
      
      // Group palette item via context menu: drop an empty group at the context menu position
      if (nodeType.type === 'group') {
        const groupCount = nodes.filter(n => n.type === 'group').length + 1;
        const groupNode: AppNode = {
          id: `group_${Date.now()}`,
          type: 'group',
          position: snappedPosition,
          data: {
            label: `Group ${groupCount}`,
          },
          ...(activeScopeNodeId ? { c4ParentId: activeScopeNodeId } : {}),
          style: { width: 480, height: 240 },
        } as AppNode;
        addNode(groupNode);
        const ms = useModelStore.getState();
        ms.addModelNode({ id: groupNode.id, type: 'group', data: { ...groupNode.data } }, snappedPosition);
        ms.updateGroupStyle(groupNode.id, { width: 480, height: 240 });
        saveToHistory();
        setContextMenuAddPosition(null);
        setAutoConnectSourceNodeId(null);
        setIsPaletteOpen(false);
        return;
      }

      const canonicalType =
        (nodeType.data?.c4Type as string) ||
        mapLegacyTypeToCanonicalType(nodeType.type);

      const newNodeId = `${canonicalType}-${Date.now()}`;
      const nodeCounter = nodes.filter(n => n.data?.c4Type === canonicalType).length + 1;
      const newNode: AppNode = {
        id: newNodeId,
        type: 'workflow',
        position: snappedPosition,
        data: {
          ...nodeType.data,
          label: `${nodeType.label} ${nodeCounter}`,  // Unique: "Container 1", "Container 2", etc
          icon: nodeType.icon,
          c4Type: canonicalType as "system" | "person" | "container" | "component" | "store",
          scope: 'internal' as const,
        },
        // In scoped views (app/component), record the C4 semantic parent so the
        // ancestry resolver (hasAncestor) can find this node. This is separate
        // from `parentId` which is reserved for visual ReactFlow group nesting.
        // Upper-level types do NOT get c4ParentId — they are context actors, not children.
        ...(activeScopeNodeId && getAllowedNodeTypesForView(activeViewKind).includes(canonicalType)
          ? { c4ParentId: activeScopeNodeId }
          : {}),
      };

      addNode(newNode);

      // Persist upper-level nodes into addNodeIds so they survive re-derivation
      if (!getAllowedNodeTypesForView(activeViewKind).includes(canonicalType)) {
        const ms = useModelStore.getState();
        const existing = ms.views[ms.activeViewId]?.membership?.overrides?.addNodeIds ?? [];
        ms.setDerivedOverrides(ms.activeViewId, { addNodeIds: [...existing, newNodeId] });
      }

      // If there's an auto-connect source node, create an edge
      if (autoConnectSourceNodeId) {
        const sourceNode = nodes.find(n => n.id === autoConnectSourceNodeId);
        if (sourceNode) {
          const newEdge: Edge = {
            id: `edge-${Date.now()}`,
            source: autoConnectSourceNodeId,
            target: newNodeId,
            type: 'default',
            data: { edgeType: inferEdgeTypeFromHandles(undefined, undefined) },
          };
          
          addStoreEdge(newEdge);
        }
      }

      saveToHistory();
      
      // Open side panel for the newly created node
      openPanel(newNodeId, 'node');

      // If this was triggered from a group context menu, attach the new node inside the group
      if (contextMenuTargetGroupId) {
        attachNodeToGroup(newNodeId, contextMenuTargetGroupId);
        setContextMenuTargetGroupId(null);
      }

      // Clear context menu position, auto-connect state, and close palette
      setContextMenuAddPosition(null);
      setAutoConnectSourceNodeId(null);
      setIsPaletteOpen(false);
    }, [contextMenuAddPosition, activeScopeNodeId, activeViewKind, autoConnectSourceNodeId, addNode, addStoreEdge, saveToHistory, openPanel, setContextMenuAddPosition, setAutoConnectSourceNodeId, setIsPaletteOpen, nodes, contextMenuTargetGroupId, attachNodeToGroup, setContextMenuTargetGroupId]);

    // Existing-node add: show a model node that's currently hidden in this view
    const handleExistingNodeAdd = useCallback((nodeId: string) => {
      const ms = useModelStore.getState();
      const view = ms.views[ms.activeViewId];
      const overrides = view?.membership?.overrides ?? {};

      // Walk the c4 ancestor chain FIRST to collect ancestor IDs before updating overrides.
      const ancestorIds: string[] = [];
      const layoutAdditions: Record<string, WorkflowLayoutEntry> = {};

      if (view) {
        const ANCESTOR_MARGIN = 60;

        // Ensure the node itself has a layout entry (position only — size from component defaults).
        if (!view.layout[nodeId]) {
          layoutAdditions[nodeId] = { x: 100, y: 100 };
        }

        // Use estimated sizes for position math only (not written to layout)
        let curX = (view.layout[nodeId]?.x ?? 100);
        let curY = (view.layout[nodeId]?.y ?? 100);
        let curW = (view.layout[nodeId]?.width as number | undefined) ?? 200;
        let curH = (view.layout[nodeId]?.height as number | undefined) ?? 100;
        let ancestorId: string | null = ms.nodes[nodeId]?.c4ParentId ?? null;

        while (ancestorId && ms.nodes[ancestorId] && ancestorId !== view.scopeNodeId) {
          ancestorIds.push(ancestorId);
          if (!view.layout[ancestorId] && !layoutAdditions[ancestorId]) {
            // Position only — scope group size comes from rendering defaults (700x450)
            const ax = curX - ANCESTOR_MARGIN;
            const ay = curY - ANCESTOR_MARGIN;
            layoutAdditions[ancestorId] = { x: ax, y: ay };
            curX = ax;
            curY = ay;
            curW = curW + ANCESTOR_MARGIN * 2;
            curH = curH + ANCESTOR_MARGIN * 2;
          } else {
            const existing = view.layout[ancestorId] ?? layoutAdditions[ancestorId];
            if (existing) {
              curX = existing.x;
              curY = existing.y;
              curW = (existing.width as number | undefined) ?? curW;
              curH = (existing.height as number | undefined) ?? curH;
            }
          }
          ancestorId = ms.nodes[ancestorId]?.c4ParentId ?? null;
        }
      }

      // Build final overrides in a SINGLE call — strip nodeId + ancestors from removeNodeIds
      const stripSet = new Set([nodeId, ...ancestorIds]);
      const nextAddNodeIds = Array.from(new Set([...(overrides.addNodeIds ?? []), nodeId]));
      const nextRemoveNodeIds = (overrides.removeNodeIds ?? []).filter(
        (id: string) => !stripSet.has(id)
      );

      ms.setDerivedOverrides(ms.activeViewId, {
        addNodeIds: nextAddNodeIds,
        removeNodeIds: nextRemoveNodeIds,
      });

      // Write layout entries for node + ancestors
      if (Object.keys(layoutAdditions).length > 0) {
        ms.updateNodePositions(layoutAdditions);
      }

      rederiveFromModel();
    }, [rederiveFromModel]);

    // Existing-node select: node is already on canvas — deselect all others and select it
    const handleExistingNodeSelect = useCallback((nodeId: string) => {
      reactFlowInstance.current?.setNodes((nds) =>
        nds.map((n) => ({ ...n, selected: n.id === nodeId }))
      );
    }, []);

    // Connection item click: select the edge on the canvas and open its side panel
    const handleSelectEdgeFromConnections = useCallback((edgeId: string) => {
      reactFlowInstance.current?.setNodes((nds) => nds.map((n) => ({ ...n, selected: false })));
      reactFlowInstance.current?.setEdges((eds) => eds.map((e) => ({ ...e, selected: e.id === edgeId, data: { ...e.data, highlighted: false } })));
      openPanel(edgeId, 'edge');
    }, [openPanel]);

    // Highlight (glow) a set of edges when the connections tab is open for a node/group
    const handleHighlightEdgesForNode = useCallback((edgeIds: string[]) => {
      const idSet = new Set(edgeIds);
      // Keep the panel's own node/group selected so it stays visually highlighted;
      // deselect all others so only the relevant edges stand out.
      const panelId = panelContentRef.current?.id ?? null;
      edgesHighlightedByConnectionsTabRef.current = true;
      reactFlowInstance.current?.setNodes((nds) =>
        nds.map((n) => ({ ...n, selected: n.id === panelId }))
      );
      reactFlowInstance.current?.setEdges((eds) =>
        eds.map((e) => ({ ...e, selected: idSet.has(e.id) }))
      );
    }, []);

    // Clear all edge highlights (called when connections tab unmounts or panel closes)
    const handleClearEdgeHighlights = useCallback(() => {
      // Clear edges immediately, but delay clearing the flag so that the onSelectionChange
      // fired by setEdges(selected:false) still sees the flag as true and doesn't close the panel.
      reactFlowInstance.current?.setEdges((eds) =>
        eds.map((e) => ({ ...e, selected: false, data: { ...e.data, highlighted: false } }))
      );
      // Clear the flag after the selection-change event has been processed.
      setTimeout(() => {
        edgesHighlightedByConnectionsTabRef.current = false;
      }, 0);
    }, []);

    // Sender/Receiver click in EdgeSidePanel: select the node and open its side panel
    const handleSelectNodeFromEdgePanel = useCallback((nodeId: string) => {
      reactFlowInstance.current?.setEdges((eds) => eds.map((e) => ({ ...e, selected: false, data: { ...e.data, highlighted: false } })));
      reactFlowInstance.current?.setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === nodeId })));
      // handleSelectionChange will fire and call openPanel automatically
    }, []);

    // Auto-layout functionality — C4-aware tiered layout with smart edge handles
    const autoLayout = useCallback(() => {
      if (nodes.length === 0) return;

      // Read viewLayout at call-time to avoid reactive dependency on the layout
      // object (which changes on every position update and would cause infinite loops)
      const modelState = useModelStore.getState();
      const currentViewLayout = modelState.views[modelState.activeViewId]?.layout ?? {};

      const { nodes: layoutedNodes, edges: layoutedEdges } = getC4Layout(
        nodes,
        edges,
        viewKind,
        activeScopeNodeId,
        currentViewLayout,
        { rankSep: 150, nodeSep: 100 },
      );

      setStoreNodes(layoutedNodes as AppNode[]);
      setStoreEdges(layoutedEdges as AppEdge[]);
      saveToHistory();
    }, [nodes, edges, viewKind, activeScopeNodeId, setStoreNodes, setStoreEdges, saveToHistory]);

    const { isMultiSelectMode: _isMultiSelectMode, handleDelete } = useKeyboardShortcuts({
      refs: {
        reactFlowInstance,
        reactFlowWrapper,
        isDeletingRef,
      },
      state: {
        nodes,
        edges,
      },
      actions: {
        addNode,
        saveToHistory,
        exportWorkflow: exportToJSON,
        markClean,
        onSave,
        autoLayout,
      },
      ui: {
        setIsPaletteOpen,
        closePanel,
      },
      config: {
        selectionClearDelayMs: SELECTION_CLEAR_DELAY_MS,
        fitViewPadding: FIT_VIEW_PADDING,
      },
      openGroupDeleteDialog,
      openNodeDeleteDialog,
    });

    // Imperative API
    useImperativeHandle(ref, () => ({
      resetZoom: () => {
        reactFlowInstance.current?.fitView({ 
          padding: IMPERATIVE_FIT_VIEW_PADDING,
          minZoom: FIT_VIEW_MIN_ZOOM,
          maxZoom: FIT_VIEW_MAX_ZOOM 
        });
      },
      fitToView: () => {
        reactFlowInstance.current?.fitView({ 
          padding: IMPERATIVE_FIT_VIEW_PADDING,
          minZoom: FIT_VIEW_MIN_ZOOM,
          maxZoom: FIT_VIEW_MAX_ZOOM 
        });
      },
      importWorkflow: (workflow: WorkflowJSON) => {
        importFromJSON(workflow);
        
        // Apply viewport AFTER import - the store now has the correct viewport
        // Use requestAnimationFrame to ensure React has processed the state update
        requestAnimationFrame(() => {
          if (reactFlowInstance.current) {
            const viewport = useWorkflowStore.getState().viewport;
            if (viewport) {
              reactFlowInstance.current.setViewport(viewport);
            }
          }
        });
      },
      exportWorkflow: () => {
        return exportToJSON();
      },
      forceSaveNow: autosave?.forceSaveNow,
      closePanel,
      closePanelInstant,
      autoLayout,
    }), [importFromJSON, exportToJSON, autosave, closePanel, closePanelInstant, autoLayout]);

    // Auto fit-view on view load / change
    useEffect(() => {
      // Small timeout ensures nodes have been computed and rendered in React Flow's DOM
      const timerId = setTimeout(() => {
        if (isCanvasReady && reactFlowInstance.current) {
          reactFlowInstance.current.fitView({
            padding: IMPERATIVE_FIT_VIEW_PADDING,
            minZoom: FIT_VIEW_MIN_ZOOM,
            maxZoom: FIT_VIEW_MAX_ZOOM,
            duration: 400, // Smooth transition
          });
        }
      }, 50);
      
      return () => clearTimeout(timerId);
    }, [activeViewId, isCanvasReady]);

    const onInit = useCallback((instance: ReactFlowInstance<AppNode, AppEdge>) => {
      reactFlowInstance.current = instance;
      setIsCanvasReady(true);
      // Viewport is applied in importWorkflow after data loads
      // Don't apply here as store may not have correct data yet
    }, []);

    // Track viewport changes (pan/zoom) and save to store with debouncing
    // onMove signature: (event: MouseEvent | TouchEvent | null, viewport: Viewport) => void
    const viewportTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    
    const handleViewportChange = useCallback((_event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
      // Only save if viewport is valid
      if (viewport && typeof viewport.x === 'number' && typeof viewport.y === 'number' && typeof viewport.zoom === 'number') {
        // Debounce viewport updates to avoid excessive store updates during pan/zoom
        if (viewportTimeoutRef.current) {
          clearTimeout(viewportTimeoutRef.current);
        }
        
        viewportTimeoutRef.current = setTimeout(() => {
          setStoreViewport(viewport);
        }, 100); // 100ms debounce
      }
    }, [setStoreViewport]);

    // Handle pane click to clear selections
    const handlePaneClick = useCallback(() => {
      // Clear sticky note selections when clicking on empty canvas
      setSelectedStickyNotes([]);
      
      // Clear ReactFlow node and edge selections via store
      setStoreNodes(nodes.map(node => ({ ...node, selected: false })));
      setStoreEdges(edges.map(edge => ({ ...edge, selected: false })));
      
      // Clear attachment state when clicking on empty canvas
      setDraggedNodeId(null);
      setPotentialAttachGroup(null);
      
      // Close the side panel when clicking on empty canvas
      closePanel();
      
      closeMenu();
    }, [nodes, edges, setStoreNodes, setStoreEdges, setSelectedStickyNotes, closePanel, closeMenu]);

    // Handle pane double-click to open node palette
    const handlePaneDoubleClick = useCallback((event: React.MouseEvent) => {
      const snappedPosition = getSnappedCanvasPosition(
        event.clientX,
        event.clientY,
        reactFlowInstance.current
      );
      if (!snappedPosition) return;
      
      setContextMenuAddPosition(snappedPosition);
      setAutoConnectSourceNodeId(null); // Clear auto-connect when opening from pane
      setIsPaletteOpen(true);
    }, []);

    // Handle canvas click to close palette and context menu
    const handleCanvasClick = useCallback(() => {
      if (isPaletteOpen) {
        setIsPaletteOpen(false);
        setContextMenuAddPosition(null); // Clear context menu position when closing palette
        setAutoConnectSourceNodeId(null); // Clear auto-connect state when closing palette
        setContextMenuTargetGroupId(null); // Clear group attach target when closing palette
      }
      closeMenu(); // Close context menu on any canvas click
    }, [isPaletteOpen, closeMenu, setContextMenuTargetGroupId]);

    // Handle palette toggle
    const togglePalette = useCallback(() => {
      setIsPaletteOpen(prev => {
        // If closing the palette, clear context menu position and auto-connect state
        if (prev) {
          setContextMenuAddPosition(null);
          setAutoConnectSourceNodeId(null);
          setContextMenuTargetGroupId(null); // Clear group attach target when closing palette
        }
        return !prev;
      });
    }, [setContextMenuTargetGroupId]);

    // edgeTypes is now imported from ./edgeTypes.ts
    // Handlers are passed via EdgeContextProvider for stable references

    // Context menu actions hook
    const {
      handleContextMenuAction,
      handlePaneContextMenu,
      handleNodeContextMenu,
      handleEdgeContextMenu,
    } = useContextMenuActions({
      refs: {
        reactFlowInstance,
        isDeletingRef,
      },
      ui: {
        setIsPaletteOpen,
        setContextMenuAddPosition,
        setAutoConnectSourceNodeId,
        setContextMenuTargetGroupId,
        handleEdgeDelete,
      },
      actions: {
        addNode,
        updateNode,
        saveToHistory,
        autoLayout,
        closeMenu,
      },
      dialogs: {
        openGroupDeleteDialog,
        openNodeDeleteDialog,
        openColorPicker,
      },
      state: {
        nodes,
        edges,
      },
      config: {
        selectionClearDelayMs: SELECTION_CLEAR_DELAY_MS,
      },
    });

    // Handle double-click on nodes - open node palette
    const handleNodeDoubleClick = useCallback((event: React.MouseEvent, node: Node) => {
      event.stopPropagation(); // Prevent pane double-click from also firing
      
      // Convert screen coordinates to canvas coordinates
      const snappedPosition = getSnappedCanvasPosition(
        event.clientX,
        event.clientY,
        reactFlowInstance.current
      );
      if (!snappedPosition) return;
      
      setContextMenuAddPosition(snappedPosition);
      // Set auto-connect source when double-clicking a node
      setAutoConnectSourceNodeId(node.id);
      setIsPaletteOpen(true);
    }, []);

    // Rename handlers
    const handleRenameSubmit = useCallback(() => {
      if (renamingNodeId && renameValue.trim()) {
        const newLabel = renameValue.trim();
        const nodeToRename = nodes.find(n => n.id === renamingNodeId);
        updateNode(renamingNodeId, {
          data: {
            ...nodeToRename?.data,
            label: newLabel
          }
        });
        saveToHistory();
      }
      closeRenameDialog();
    }, [renamingNodeId, renameValue, nodes, updateNode, saveToHistory, closeRenameDialog]);

    const handleRenameCancel = useCallback(() => {
      closeRenameDialog();
    }, [closeRenameDialog]);

    // Group deletion handlers
    const handleGroupDeleteFromView = useCallback(() => {
      if (groupToDelete) {
        const ms = useModelStore.getState();
        ms.hideNodesFromActiveView([groupToDelete.id]);
        rederiveFromModel();
        saveToHistory();
        closeGroupDeleteDialog();
      }
    }, [groupToDelete, rederiveFromModel, saveToHistory, closeGroupDeleteDialog]);

    const handleGroupDeleteFromModel = useCallback(() => {
      if (groupToDelete) {
        removeNode(groupToDelete.id);
        saveToHistory();
        closeGroupDeleteDialog();
      }
    }, [groupToDelete, removeNode, saveToHistory, closeGroupDeleteDialog]);

    const handleGroupDeleteCancel = useCallback(() => {
      closeGroupDeleteDialog();
    }, [closeGroupDeleteDialog]);

    // Node deletion handlers (for nodes that exist in multiple views)
    const handleNodeDeleteFromDiagram = useCallback(() => {
      if (!nodeDeleteInfo) return;
      const ms = useModelStore.getState();
      ms.hideNodesFromActiveView(nodeDeleteInfo.nodeIds);
      rederiveFromModel();
      saveToHistory();
      closeNodeDeleteDialog();
    }, [nodeDeleteInfo, rederiveFromModel, saveToHistory, closeNodeDeleteDialog]);

    const handleNodeDeleteFromModel = useCallback(() => {
      if (!nodeDeleteInfo) return;
      // Use the existing store.delete() path which removes selected nodes from the model.
      // The nodes should still be selected at this point (dialog opened without deselecting).
      useWorkflowStore.getState().delete();
      saveToHistory();
      closeNodeDeleteDialog();
    }, [nodeDeleteInfo, saveToHistory, closeNodeDeleteDialog]);

    const handleNodeDeleteCancel = useCallback(() => {
      closeNodeDeleteDialog();
    }, [closeNodeDeleteDialog]);

    // Color picker handler
    const handleColorSelect = useCallback((color: string) => {
      // Update all selected sticky note nodes with the new color
      colorPickerNodeIds.forEach(nodeId => {
        const node = nodes.find(n => n.id === nodeId);
        if (node) {
          updateNode(nodeId, {
            data: {
              ...node.data,
              color
            }
          });
        }
      });
      
      saveToHistory();
      closeColorPicker();
    }, [colorPickerNodeIds, updateNode, saveToHistory, closeColorPicker]);

    // Escape key handler for closing context menu and color picker
    useEffect(() => {
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          closeMenu();
          closeColorPicker();
        }
      };

      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }, [closeMenu, closeColorPicker]);

    // Handle context menu on React Flow selection box
    useEffect(() => {
      const handleSelectionContextMenu = (event: MouseEvent) => {
        // Check if the click is on the selection box or its children
        const target = event.target as HTMLElement;
        const isOnSelectionBox = target?.closest('.react-flow__selection') ||
                                 target?.closest('.react-flow__nodesselection-rect') ||
                                 target?.closest('.react-flow__selection-box') ||
                                 target?.classList.contains('react-flow__selection') ||
                                 target?.classList.contains('react-flow__nodesselection-rect') ||
                                 target?.classList.contains('react-flow__selection-box');
        
        if (isOnSelectionBox) {
          event.preventDefault();
          event.stopPropagation();
          // Check current selection from store
          const currentNodes = useWorkflowStore.getState().nodes;
          const currentEdges = useWorkflowStore.getState().edges;
          const hasNodeSelection = currentNodes.some(node => node.selected);
          const hasEdgeSelection = currentEdges.some(edge => edge.selected);
          const hasSelection = hasNodeSelection || hasEdgeSelection;
          const menuType = hasSelection ? 'selection' : 'global';
          openMenu(menuType, { x: event.clientX, y: event.clientY });
          return;
        }

        // Also check if we're right-clicking on the pane but there's a selection
        // This handles the case where the selection box might not be directly clicked
        if (reactFlowWrapper.current && reactFlowWrapper.current.contains(target)) {
          const currentNodes = useWorkflowStore.getState().nodes;
          const currentEdges = useWorkflowStore.getState().edges;
          const hasNodeSelection = currentNodes.some(node => node.selected);
          const hasEdgeSelection = currentEdges.some(edge => edge.selected);
          const hasSelection = hasNodeSelection || hasEdgeSelection;
          
          // If there's a selection and we're clicking on the pane (not on a node/edge),
          // show the selection menu
          if (hasSelection && !target.closest('.react-flow__node') && !target.closest('.react-flow__edge')) {
            // Check if we're within the selection bounds (approximate check)
            const selectionBox = document.querySelector('.react-flow__selection, .react-flow__nodesselection-rect, .react-flow__selection-box');
            if (selectionBox) {
              const rect = selectionBox.getBoundingClientRect();
              if (event.clientX >= rect.left && event.clientX <= rect.right &&
                  event.clientY >= rect.top && event.clientY <= rect.bottom) {
                event.preventDefault();
                event.stopPropagation();
                openMenu('selection', { x: event.clientX, y: event.clientY });
              }
            }
          }
        }
      };

      // Use capture phase to catch the event before React Flow handles it
      document.addEventListener('contextmenu', handleSelectionContextMenu, true);
      return () => {
        document.removeEventListener('contextmenu', handleSelectionContextMenu, true);
      };
    }, [openMenu, reactFlowWrapper]);

    // Fired by ReactFlow when any node is clicked.
    // For group nodes we enforce border-only selectability: 4px inset on all sides,
    // plus an extra 10px zone at the very top (label strip).
    // If the click lands in the interior we immediately deselect the group.
    const handleNodeClick = useCallback((
      event: React.MouseEvent,
      node: Node,
    ) => {
      const isGroup = node.type === 'group' ||
        (node.data as { originalType?: string })?.originalType === 'group';

      // Only apply border-zone logic to expanded groups.
      // Collapsed groups are now type 'collapsed-group' — they are not 'group', so !isGroup catches them.
      const isCollapsed = node.type === 'collapsed-group';
      if (!isGroup || isCollapsed) return;

      // Find the node's DOM wrapper and compute click offset within it.
      const dom = document.querySelector<HTMLElement>(
        `.archboard-scope .react-flow__node[data-id="${node.id}"]`,
      );
      if (!dom) return;

      const rect = dom.getBoundingClientRect();
      const x = event.clientX - rect.left;  // offset from left edge
      const y = event.clientY - rect.top;   // offset from top edge
      const w = rect.width;
      const h = rect.height;

      const BORDER = 4;   // px either side of each border line
      const TOP_EXTRA = 10; // px additional hit zone at the top

      const inBorderZone =
        x <= BORDER ||           // left border
        x >= w - BORDER ||       // right border
        y <= TOP_EXTRA ||        // top strip (10px)
        y >= h - BORDER;         // bottom border

      if (!inBorderZone) {
        // Interior click — strip selection immediately via the RF change pipe.
        onNodesChange([{ type: 'select', id: node.id, selected: false }]);
      }
    }, [onNodesChange]);

    // Handle selection changes to manage interaction between nodes and sticky notes
    const handleSelectionChange = useCallback(({ nodes: rfSelectedNodes, edges: rfSelectedEdges }: { nodes: Node[]; edges: Edge[] }) => {
      // Don't process selection changes during deletion
      if (isDeletingRef.current) {
        return;
      }

      // Use the params passed by React Flow directly — they are authoritative and up-to-date.
      // Reading from useWorkflowStore.getState() here can be stale when setNodes/setEdges
      // are called directly on the RF instance (e.g. handleHighlightEdgesForNode), because
      // those bypasses onNodesChange and the store may not have flushed yet.
      const selectedNodes = rfSelectedNodes;
      const selectedEdges = rfSelectedEdges;

      const selectedNodeIds = selectedNodes.map(node => node.id);
      const selectedEdgeIds = selectedEdges.map(edge => edge.id);
      
      // Update the store with selected nodes
      setSelectedNodes(selectedNodeIds);
      setSelectedEdges(selectedEdgeIds);

      // Full node list still needed for group-membership checks below.
      // The store read here is only used for spatial calculations, not for selection state.
      const currentNodes = useWorkflowStore.getState().nodes;

      // --- Side panel open/close logic ---
      // When the connections tab is actively highlighting edges (ref=true), the entire
      // panel open/close logic must be skipped. The connections tab sets selected:true on
      // edges AND keeps the panel node selected, which produces a "mixed" selection
      // (1 node + N edges). Without this early-out that would fall through to the
      // mixed-selection closePanel() branch and close the node panel — breaking the tab.
      if (!edgesHighlightedByConnectionsTabRef.current) {
        if (selectedNodes.length === 1 && selectedEdges.length === 0) {
          const selectedNode = selectedNodes[0];
          // Sticky notes have their own inline editing — no side panel.
          if (selectedNode.type === 'sticky-note') {
            // do nothing — leave panel in its current state
          } else {
            const itemType = selectedNode.type === 'group' ? 'group' : 'node';
            openPanel(selectedNode.id, itemType);
          }
        } else if (selectedEdges.length >= 1 && selectedNodes.length === 0) {
          if (selectedEdges.length === 1) {
            openPanel(selectedEdges[0].id, 'edge');
          } else {
            // Multiple edges selected by user — close panel
            closePanel({ skipRFDeselect: true });
          }
        } else if (selectedNodes.length === 0 && selectedEdges.length === 0) {
          // Nothing selected — close the panel
          closePanel({ skipRFDeselect: true });
        } else {
          // Mixed selection (nodes + edges, or multiple nodes) — close panel
          closePanel({ skipRFDeselect: true });
        }
      }
      // else: connections tab is managing edge selection — leave panel state untouched
      
      if (selectedNodes.length === 1) {
        const selectedNode = selectedNodes[0];
        
        // Only show attach toolbar for non-group, non-sticky-note, unparented nodes physically
        // inside a group. Group-type nodes must NEVER be manually re-attached via this toolbar —
        // doing so would make a group the parent of another group that is already its own ancestor,
        // creating a parentId cycle (A.parentId=B, B.parentId=A) and infinite recursion.
        // Sticky notes are pure annotations — they must never be attached to groups.
        if (!selectedNode.parentId && selectedNode.type !== 'group' && selectedNode.type !== 'sticky-note') {
          // Check if this node is positioned inside any group (excluding itself)
          const groupNodes = currentNodes.filter(n => n.type === 'group' && n.id !== selectedNode.id);
          let attachableGroup: string | null = null;
          
          for (const group of groupNodes) {
            const groupWidth = (group.style?.width as number) || 300;
            const groupHeight = (group.style?.height as number) || 200;
            
            // Check if the selected node center is within the group bounds
            const nodeWidth = selectedNode.width || 150;
            const nodeHeight = selectedNode.height || 50;
            const nodeCenterX = selectedNode.position.x + nodeWidth / 2;
            const nodeCenterY = selectedNode.position.y + nodeHeight / 2;

            // CRITICAL: group.position may be RELATIVE if the group is nested.
            // Always compare in absolute canvas coordinates.
            const groupAbsPos = getAbsolutePosition(group, currentNodes);
            
            if (nodeCenterX >= groupAbsPos.x &&
                nodeCenterX <= groupAbsPos.x + groupWidth &&
                nodeCenterY >= groupAbsPos.y &&
                nodeCenterY <= groupAbsPos.y + groupHeight) {
              attachableGroup = group.id;
              break;
            }
          }
          
          if (attachableGroup) {
            debugLog('ATTACH', 'Selected node is inside group, showing attach toolbar', {
              nodeId: selectedNode.id,
              groupId: attachableGroup
            });
            setDraggedNodeId(selectedNode.id);
            setPotentialAttachGroup(attachableGroup);
          } else {
            // Clear attachment state if node is not in any group
            setDraggedNodeId(null);
            setPotentialAttachGroup(null);
          }
        } else {
          // Clear attachment state for nodes that already have a parent
          setDraggedNodeId(null);
          setPotentialAttachGroup(null);
        }
      } else {
        // Clear attachment state when multiple nodes are selected or none
        setDraggedNodeId(null);
        setPotentialAttachGroup(null);
      }
    }, [setSelectedNodes, setSelectedEdges, openPanel, closePanel]); // Only depend on stable store actions, not nodes/edges

    return (
      <EdgeContextProvider 
        onDeleteEdge={handleEdgeDelete} 
        onUpdateEdgeLabel={handleEdgeLabelUpdate}
        pendingEdgeLabelEditId={pendingEdgeLabelEditId}
        onConsumePendingEdgeLabelEdit={handleConsumePendingEdgeLabelEdit}
      >
      <div 
        ref={archboardScopeRef}
        className={`archboard-scope flex w-full h-full min-h-0 font-sans relative ${className || ''}`}
        data-interactive={isInteractive ? 'true' : 'false'}
      >
        <div 
          className="flex-1 relative overflow-hidden" 
          ref={reactFlowWrapper} 
          onClick={handleCanvasClick}
        >
          {/* Plus button for opening palette - hidden when palette is open, canvas not ready, or canvas is locked */}
          {isInteractive && !isPaletteOpen && isCanvasReady && (
            <button
              className="absolute left-4 top-1/2 -translate-y-1/2 z-[1000] w-8 h-8 border rounded-none flex items-center justify-center transition-all duration-200 shadow-md focus:outline-none focus:shadow-[0_0_0_2px_rgba(59,130,246,0.5)]"
              style={{ ...PALETTE_BUTTON_STYLES, cursor: 'pointer' }}
              onMouseEnter={(e) => { Object.assign(e.currentTarget.style, PALETTE_BUTTON_HOVER_STYLES); }}
              onMouseLeave={(e) => { Object.assign(e.currentTarget.style, { ...PALETTE_BUTTON_STYLES, cursor: 'pointer' }); }}
              onClick={(e) => {
                e.stopPropagation();
                togglePalette();
              }}
              title="Open node palette"
              aria-label="Open node palette"
            >
              <svg 
                width="16" 
                height="16" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="currentColor" 
                strokeWidth="2"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          )}

          <ReactFlow
            nodes={LAYOUT_MODE === 'c4' 
              ? renderNodes.filter(n => {
                  const data = n.data as { visible?: boolean };
                  return data.visible !== false;
                })
              : renderNodes
            }
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onSelectionChange={handleSelectionChange}
            onConnect={handleConnect}
            onConnectStart={handleConnectStart}
            onConnectEnd={handleConnectEnd}
            connectionMode={ConnectionMode.Loose}
            connectionLineComponent={WorkflowConnectionLine}
            connectionRadius={20}
            onInit={onInit}
            onDrop={onDrop}
            onDragOver={onDragOver}
            onNodeDragStart={handleNodeDragStart}
            onNodeDragStop={handleNodeDragStop}
            onMove={handleViewportChange} // Track viewport changes for pan/zoom
            onMoveStart={() => closeMenu()} // Close context menu when viewport starts moving
            onMoveEnd={() => closeMenu()} // Close context menu when viewport move ends
            onPaneClick={handlePaneClick} // Clear selections when clicking empty canvas
            onPaneContextMenu={isInteractive ? handlePaneContextMenu : undefined}
            onNodeContextMenu={isInteractive ? handleNodeContextMenu : undefined}
            onEdgeContextMenu={isInteractive ? handleEdgeContextMenu : undefined}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            defaultEdgeOptions={defaultEdgeOptions}
            snapToGrid={true}
            snapGrid={[GRID_SIZE, GRID_SIZE]}
            panOnDrag={[1]} // Enable only middle mouse button (1) for panning
            selectionOnDrag={true}
            panOnScroll={true}
            zoomOnScroll={true}
            panActivationKeyCode="Space"
            multiSelectionKeyCode={['Meta', 'Control']} // Allow multi-selection with Cmd/Ctrl
            deleteKeyCode={null} // We handle deletion manually
            selectNodesOnDrag={true}
            selectionKeyCode={null} // Allow box selection without holding a key
            selectionMode={SelectionMode.Partial}
            nodesConnectable={isInteractive}
            nodesDraggable={isInteractive}
            elementsSelectable={true}
            autoPanOnNodeDrag={false} // Prevent auto-pan which might interfere with selection
            className="w-full h-full bg-gray-900"
          >
            <Controls onInteractiveChange={setIsInteractive} fitViewOptions={{ padding: IMPERATIVE_FIT_VIEW_PADDING, minZoom: FIT_VIEW_MIN_ZOOM, maxZoom: FIT_VIEW_MAX_ZOOM }}>
              <button
                onClick={autoLayout}
                className="react-flow__controls-button"
                title="Auto-layout selected nodes"
                aria-label="Auto-layout selected nodes"
              >
                <Workflow className="h-3.5 w-3.5" />
              </button>
            </Controls>
            {/* Back / Forward navigation buttons — always visible */}
            {(() => {
              const canNavBack = navHistoryCursor > 0;
              const canNavForward = navHistoryCursor < navHistory.length - 1;
              return (
                <Panel
                  position="top-left"
                  style={{ zIndex: 1005, pointerEvents: 'auto', marginLeft: 12, marginTop: 12 }}
                >
                  <div className="flex gap-1">
                    <button
                      onClick={(e) => { e.stopPropagation(); if (canNavBack) navBack(); }}
                      disabled={!canNavBack}
                      className={`react-flow__controls-button flex items-center justify-center transition-opacity${canNavBack ? '' : ' opacity-30 cursor-not-allowed'}`}
                      title={canNavBack ? `Back to: ${prevViewName}` : 'No previous view'}
                      aria-label="Navigate back"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); if (canNavForward) navForward(); }}
                      disabled={!canNavForward}
                      className={`react-flow__controls-button flex items-center justify-center transition-opacity${canNavForward ? '' : ' opacity-30 cursor-not-allowed'}`}
                      title={canNavForward ? `Forward to: ${nextViewName}` : 'No next view'}
                      aria-label="Navigate forward"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </Panel>
              );
            })()}
            <Panel
              position="bottom-right"
              style={{ zIndex: 1005, pointerEvents: 'auto', marginRight: 30, marginBottom: 30 }}
            >
              <div className="flex">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDownloadWorkflowJson();
                  }}
                  className="react-flow__controls-button"
                  title="Download workflow JSON"
                  aria-label="Download workflow JSON"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>
            </Panel>
            <Background 
              variant={BackgroundVariant.Dots} 
              gap={GRID_SIZE} 
              size={1}
            />
            
            {/* NodeToolbar for attachment when node is dropped over group */}
            {potentialAttachGroup && draggedNodeId && (
              <NodeToolbar
                nodeId={draggedNodeId}
                isVisible={true}
                position={Position.Top}
              >
                <button
                  onClick={() => {
                    debugLog('ATTACH', 'Attaching node to group', { nodeId: draggedNodeId, groupId: potentialAttachGroup });
                    // Sync the final drag position to the store before attaching,
                    // because attachNodeToGroup reads from the Zustand snapshot which
                    // may still hold the pre-drag position.
                    const finalPos = lastDragStopPositionRef.current[draggedNodeId];
                    if (finalPos) {
                      updateNode(draggedNodeId, { position: finalPos });
                    }
                    attachNodeToGroup(draggedNodeId, potentialAttachGroup);
                    saveToHistory();
                    setDraggedNodeId(null);
                    setPotentialAttachGroup(null);
                  }}
                  className="bg-blue-600 hover:bg-blue-700 text-white w-8 h-8 rounded flex items-center justify-center transition-colors duration-200 shadow-lg"
                  title="Attach to group"
                >
                  v
                </button>
              </NodeToolbar>
            )}
          </ReactFlow>
        </div>
        
        {/* Left-side collapsible palette — absolute inside archboard-scope so it respects canvas bounds */}
        {/* Outer div: transparent positioning column — establishes vertical bounds only */}
        {isInteractive && mounted && isCanvasReady && (
          <div
            className={`absolute left-4 w-72 z-[40] transition-all duration-300 ease-in-out pointer-events-none ${isPaletteOpen ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0'}`}
            style={{
              top: '20px',
              bottom: '60px',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              background: 'transparent',
            }}
            onTransitionEnd={handlePaletteTransitionEnd}
          >
              {/* Inner div: visual card — auto margins center it; clips from bottom as canvas shrinks */}
              <div
                className="pointer-events-auto"
                style={{
                  marginTop: 'auto',
                  marginBottom: 'auto',
                  flexShrink: 0,
                  backgroundColor: '#161616',
                  border: '1px solid #333333',
                }}
              >
              <NodePalette 
                onNodeDragStart={onNodeDragStart}
                onNodeSelect={handleNodeAdditionFromContextMenu}
                isOpen={isPaletteOpen}
                activeViewKind={activeViewKind}
                onExistingNodeAdd={handleExistingNodeAdd}
                onExistingNodeSelect={handleExistingNodeSelect}
              />
            </div>
          </div>
        )}
        
        {/* Context Menu */}
        <ContextMenu 
          onAction={handleContextMenuAction} 
          selectedNodes={nodes.filter(node => node.selected)} 
        />
        
        {/* Rename Dialog */}
        <RenameDialog
          isOpen={showRenameDialog}
          value={renameValue}
          onChange={setRenameValue}
          onSubmit={handleRenameSubmit}
          onCancel={handleRenameCancel}
        />
        
        {/* Group Delete Dialog */}
        <GroupDeleteDialog
          isOpen={showGroupDeleteDialog}
          isMultiView={groupToDelete?.isMultiView ?? false}
          onDeleteFromView={handleGroupDeleteFromView}
          onDeleteFromModel={handleGroupDeleteFromModel}
          onCancel={handleGroupDeleteCancel}
        />

        {/* Node Delete Dialog */}
        <NodeDeleteDialog
          isOpen={showNodeDeleteDialog}
          nodeCount={nodeDeleteInfo?.nodeIds.length ?? 0}
          totalViewCount={nodeDeleteInfo?.totalViewCount ?? 0}
          connectedEdgesCount={nodeDeleteInfo?.connectedEdgesCount ?? 0}
          associatedChildViewsCount={nodeDeleteInfo?.associatedChildViewsCount ?? 0}
          cascadingNodesCount={nodeDeleteInfo?.cascadingNodesCount ?? 0}
          cascadingEdgesCount={nodeDeleteInfo?.cascadingEdgesCount ?? 0}
          onDeleteFromDiagram={handleNodeDeleteFromDiagram}
          onDeleteFromModel={handleNodeDeleteFromModel}
          onCancel={handleNodeDeleteCancel}
        />
        
        {/* Color Picker */}
        {showColorPicker && (
          <ColorPicker
            currentColor={colorPickerCurrentColor}
            onColorSelect={handleColorSelect}
            onClose={closeColorPicker}
            position={colorPickerPosition}
          />
        )}
        
        {/* Side Panel — slides in from the right when a node/group/edge is selected or created.
            Always mounted when isMounted so CSS slide-out transitions fire correctly.
            panelContentRef holds the last non-null item so content is visible during close. */}
        {isMounted && (() => {
          // Use the live id/type when open; fall back to the ref during the close animation
          const displayId   = panelItemId   ?? panelContentRef.current?.id   ?? null;
          const displayType = panelItemType ?? panelContentRef.current?.type ?? null;
          const isOpen = panelItemId !== null;

          if (!displayId || !displayType) {
            // Nothing to show — render a closed panel placeholder so the element exists in DOM
            return (
              <SidePanel
                isOpen={false}
                instant={panelInstantClose}
                onClose={closePanel}
                headerIcon={null}
                title=""
                showConnectionsTab={false}
                detailsContent={null}
              />
            );
          }

          if (displayType === 'node' || displayType === 'group') {
            const panelNode = nodes.find(n => n.id === displayId);
            const nodeData = panelNode?.data as Record<string, unknown> | undefined;
            const nodeLabel = (nodeData?.label as string) ?? displayId;
            const nodeC4Type = (nodeData?.c4Type as string) ?? (panelNode?.type ?? '');
            const nodeIcon = nodeData?.icon as string | undefined;
            const nodeDescription = (nodeData?.description as string) ?? undefined;
            return (
              <SidePanel
                isOpen={isOpen}
                instant={panelInstantClose}
                onClose={closePanel}
                headerIcon={renderHeaderIcon(nodeIcon, nodeC4Type)}
                title={nodeLabel}
                onTitleChange={(value) => {
                  const nodeToUpdate = nodes.find(n => n.id === displayId);
                  updateNode(displayId, { data: { ...nodeToUpdate?.data, label: value } });
                  useModelStore.getState().updateModelNodeData(displayId, { label: value });
                  useWorkflowStore.getState().markDirty();
                  saveToHistory();
                }}
                description={nodeDescription}
                onDescriptionChange={(value) => {
                  useModelStore.getState().updateModelNodeData(displayId, { description: value });
                  useWorkflowStore.getState().markDirty();
                  saveToHistory();
                }}
                onDelete={() => {
                  handleDelete();
                }}
                showConnectionsTab={true}
                detailsContent={
                  displayType === 'group'
                    ? <GroupSidePanel nodeId={displayId} />
                    : <NodeSidePanel nodeId={displayId} />
                }
                connectionsContent={<ConnectionsTab nodeId={displayId} isGroup={displayType === 'group'} onSelectEdge={handleSelectEdgeFromConnections} onHighlightEdges={handleHighlightEdgesForNode} onClearHighlights={handleClearEdgeHighlights} />}
              />
            );
          }
          if (displayType === 'edge') {
            const panelEdge = edges.find(e => e.id === displayId);
            const isProxy = panelEdge?.data?.isProxy === true;
            const modelEdgeId = isProxy ? (panelEdge?.data?.originalEdgeId as string) : displayId;
            const edgeLabel = (panelEdge?.data?.label as string) ?? 'Connection';
            return (
              <SidePanel
                isOpen={isOpen}
                instant={panelInstantClose}
                onClose={closePanel}
                headerIcon={<span className="text-slate-400 text-xs font-mono">→</span>}
                title={edgeLabel}
                onTitleChange={(value) => handleEdgeLabelUpdate(modelEdgeId, value)}
                showConnectionsTab={false}
                onDelete={() => {
                  closePanel();
                  handleEdgeDelete(modelEdgeId);
                }}
                detailsContent={<EdgeSidePanel edgeId={modelEdgeId} onSelectNode={handleSelectNodeFromEdgePanel} />}
              />
            );
          }
          return null;
        })()}
        
        {/* Error Message */}
        {errorMessage && (
          <div className="fixed top-4 left-1/2 transform -translate-x-1/2 bg-red-500 text-white px-4 py-2 rounded shadow-lg z-[9999]">
            {errorMessage}
          </div>
        )}
      </div>
      </EdgeContextProvider>
    );
  }
);

WorkflowCanvasComponent.displayName = 'WorkflowCanvas';

// Wrap with ReactFlowProvider
const WorkflowCanvas = forwardRef<WorkflowCanvasRef, WorkflowCanvasProps>((props, ref) => (
  <ReactFlowProvider>
    <WorkflowCanvasComponent {...props} ref={ref} />
  </ReactFlowProvider>
));

WorkflowCanvas.displayName = 'WorkflowCanvas';

export default WorkflowCanvas;
