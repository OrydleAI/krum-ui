import type {
  ConnectionsMap,
  ConnectionEntry,
  StickyNote,
  WorkflowConnection,
  LegacyWorkflowJSON,
  WorkflowNode,
  WorkflowPosition,
  WorkflowJSON,
  WorkflowViewConfig,
  ViewDefinition,
  ViewMembership,
  ViewKind,
  ModelNode,
  ModelEdge,
  ModelStickyNote,
  WorkflowLayoutEntry,
} from "../types/workflow";
import { inferEdgeTypeFromHandleIds } from "./edgeHandles";

const DEFAULT_ZOOM = 1;
const DEFAULT_PAN: WorkflowPosition = { x: 0, y: 0 };
const EDGE_LABEL_MAX_LENGTH = 60;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return fallback;
}

function normalizeEdgeLabel(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.slice(0, EDGE_LABEL_MAX_LENGTH);
}

function normalizePosition(value: unknown, fallback: WorkflowPosition = DEFAULT_PAN): WorkflowPosition {
  if (!isObject(value)) {
    return { ...fallback };
  }

  return {
    x: toNumber(value.x, fallback.x),
    y: toNumber(value.y, fallback.y),
  };
}

function normalizeWorkflowNode(value: unknown): WorkflowNode | null {
  if (!isObject(value) || typeof value.id !== "string" || value.id.length === 0) {
    return null;
  }

  const data = isObject(value.data) ? { ...value.data } : {};
  if (typeof data.label !== "string") {
    data.label = value.id;
  }

  const node: WorkflowNode = {
    id: value.id,
    type: typeof value.type === "string" && value.type.length > 0 ? value.type : "default",
    position: normalizePosition(value.position),
    data,
  };

  if (value.parentId === null || typeof value.parentId === "string") {
    node.parentId = value.parentId;
  }
  if (typeof value.collapsed === "boolean") {
    node.collapsed = value.collapsed;
  }
  if (typeof value.visible === "boolean") {
    node.visible = value.visible;
  }
  if ("style" in value) {
    (node as Record<string, unknown>).style = value.style;
  }

  return node;
}

function normalizeConnectionEntry(
  entry: unknown,
  index: number,
  fallbackHandles?: { sourceHandle: string; targetHandle: string }
): ConnectionEntry | null {
  if (!isObject(entry)) {
    return null;
  }

  const dest = typeof entry["dest-node"] === "string" ? entry["dest-node"] : undefined;
  if (!dest || dest.length === 0) {
    return null;
  }

  const legacyTypeFallback =
    entry.type === "TB"
      ? { sourceHandle: "bottom", targetHandle: "top" }
      : entry.type === "LR"
        ? { sourceHandle: "right", targetHandle: "left" }
        : undefined;
  const resolvedFallback = fallbackHandles ?? legacyTypeFallback;

  const normalized: ConnectionEntry = {
    "dest-node": dest,
    index:
      typeof entry.index === "number" && Number.isFinite(entry.index) && entry.index >= 0
        ? entry.index
        : index,
  };

  const sourceHandle =
    typeof entry.sourceHandle === "string" && entry.sourceHandle.length > 0
      ? entry.sourceHandle
      : resolvedFallback?.sourceHandle;
  if (sourceHandle) {
    normalized.sourceHandle = sourceHandle;
  }
  const targetHandle =
    typeof entry.targetHandle === "string" && entry.targetHandle.length > 0
      ? entry.targetHandle
      : resolvedFallback?.targetHandle;
  if (targetHandle) {
    normalized.targetHandle = targetHandle;
  }
  const label = normalizeEdgeLabel(entry.label);
  if (label) {
    normalized.label = label;
  }

  return normalized;
}

function normalizeConnectionsMap(value: unknown): ConnectionsMap {
  if (!isObject(value)) {
    return {};
  }

  const normalized: ConnectionsMap = {};

  for (const [source, rawBucket] of Object.entries(value)) {
    const entries: ConnectionEntry[] = [];
    let nextIndex = 0;

    // New format: sourceId -> ConnectionEntry[]
    if (Array.isArray(rawBucket)) {
      rawBucket.forEach((entry, index) => {
        const normalizedEntry = normalizeConnectionEntry(entry, index);
        if (normalizedEntry) {
          entries.push(normalizedEntry);
        }
      });
    } else if (isObject(rawBucket)) {
      // Legacy format: sourceId -> { LR?: ConnectionEntry[]; TB?: ConnectionEntry[] }
      if (Array.isArray(rawBucket.LR)) {
        rawBucket.LR.forEach((entry, index) => {
          const normalizedEntry = normalizeConnectionEntry(entry, nextIndex + index, {
            sourceHandle: "right",
            targetHandle: "left",
          });
          if (normalizedEntry) {
            entries.push(normalizedEntry);
          }
        });
        nextIndex = entries.length;
      }

      if (Array.isArray(rawBucket.TB)) {
        rawBucket.TB.forEach((entry, index) => {
          const normalizedEntry = normalizeConnectionEntry(entry, nextIndex + index, {
            sourceHandle: "bottom",
            targetHandle: "top",
          });
          if (normalizedEntry) {
            entries.push(normalizedEntry);
          }
        });
      }
    }

    if (entries.length > 0) {
      normalized[source] = entries;
    }
  }

  return normalized;
}

function normalizeLegacyEdges(value: unknown): WorkflowConnection[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const normalized: WorkflowConnection[] = [];

  value.forEach((rawEdge, index) => {
    if (!isObject(rawEdge)) {
      return;
    }

    if (typeof rawEdge.source !== "string" || typeof rawEdge.target !== "string") {
      return;
    }

    let edgeType: "LR" | "TB" | null = null;
    if (rawEdge.type === "LR" || rawEdge.type === "TB") {
      edgeType = rawEdge.type;
    }

    if (!edgeType && isObject(rawEdge.data)) {
      const rawEdgeType = rawEdge.data.edgeType;
      if (rawEdgeType === "LR" || rawEdgeType === "TB") {
        edgeType = rawEdgeType;
      }
    }

    if (!edgeType) {
      edgeType = inferEdgeTypeFromHandleIds(
        typeof rawEdge.sourceHandle === "string" ? rawEdge.sourceHandle : undefined,
        typeof rawEdge.targetHandle === "string" ? rawEdge.targetHandle : undefined
      );
    }

    const edge: WorkflowConnection = {
      id: typeof rawEdge.id === "string" ? rawEdge.id : `legacy-edge-${index}`,
      source: rawEdge.source,
      target: rawEdge.target,
      type: edgeType,
    };

    if (typeof rawEdge.sourceHandle === "string") {
      edge.sourceHandle = rawEdge.sourceHandle;
    }
    if (typeof rawEdge.targetHandle === "string") {
      edge.targetHandle = rawEdge.targetHandle;
    }
    const label = normalizeEdgeLabel(rawEdge.label) ?? (isObject(rawEdge.data) ? normalizeEdgeLabel(rawEdge.data.label) : undefined);
    if (label) {
      edge.label = label;
    }

    normalized.push(edge);
  });

  return normalized;
}

function legacyEdgesToConnectionsMap(edges: WorkflowConnection[]): ConnectionsMap {
  const map: ConnectionsMap = {};
  const seen = new Set<string>();

  edges.forEach((edge) => {
    const key = `${edge.source}|${edge.target}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);

    if (!map[edge.source]) {
      map[edge.source] = [];
    }

    const fallbackHandles =
      edge.type === "TB"
        ? { sourceHandle: "bottom", targetHandle: "top" }
        : edge.type === "LR"
          ? { sourceHandle: "right", targetHandle: "left" }
          : undefined;

    map[edge.source].push({
      "dest-node": edge.target,
      index: map[edge.source].length,
      sourceHandle: edge.sourceHandle || fallbackHandles?.sourceHandle,
      targetHandle: edge.targetHandle || fallbackHandles?.targetHandle,
      label: normalizeEdgeLabel(edge.label),
    });
  });

  return map;
}

function normalizeStickyNote(value: unknown): StickyNote | null {
  if (!isObject(value) || typeof value.id !== "string" || value.id.length === 0) {
    return null;
  }

  const note: StickyNote = {
    id: value.id,
    position: normalizePosition(value.position),
    text: typeof value.text === "string" ? value.text : "",
  };

  if (typeof value.color === "string") {
    note.color = value.color;
  }
  if (typeof value.width === "number" && Number.isFinite(value.width)) {
    note.width = value.width;
  }
  if (typeof value.height === "number" && Number.isFinite(value.height)) {
    note.height = value.height;
  }

  return note;
}

function normalizeHiddenNodes(value: unknown): Record<string, WorkflowNode[]> | undefined {
  if (!isObject(value)) {
    return undefined;
  }

  const result: Record<string, WorkflowNode[]> = {};

  Object.entries(value).forEach(([groupId, rawNodes]) => {
    if (!Array.isArray(rawNodes)) {
      return;
    }
    const nodes = rawNodes
      .map(normalizeWorkflowNode)
      .filter((node): node is WorkflowNode => node !== null);
    if (nodes.length > 0) {
      result[groupId] = nodes;
    }
  });

  return Object.keys(result).length > 0 ? result : undefined;
}

function normalizeHiddenEdgeConnection(value: unknown, index: number): WorkflowConnection | null {
  if (!isObject(value)) {
    return null;
  }
  if (typeof value.source !== "string" || typeof value.target !== "string") {
    return null;
  }

  const connection: WorkflowConnection = {
    id: typeof value.id === "string" ? value.id : `hidden-edge-${index}`,
    source: value.source,
    target: value.target,
    type: value.type === "TB" ? "TB" : "LR",
  };

  if (typeof value.sourceHandle === "string") {
    connection.sourceHandle = value.sourceHandle;
  }
  if (typeof value.targetHandle === "string") {
    connection.targetHandle = value.targetHandle;
  }
  const label = normalizeEdgeLabel(value.label);
  if (label) {
    connection.label = label;
  }

  return connection;
}

function normalizeHiddenEdges(value: unknown): Record<string, WorkflowConnection[]> | undefined {
  if (!isObject(value)) {
    return undefined;
  }

  const result: Record<string, WorkflowConnection[]> = {};

  Object.entries(value).forEach(([groupId, rawConnections]) => {
    if (!Array.isArray(rawConnections)) {
      return;
    }
    const connections = rawConnections
      .map((entry, index) => normalizeHiddenEdgeConnection(entry, index))
      .filter((entry): entry is WorkflowConnection => entry !== null);
    if (connections.length > 0) {
      result[groupId] = connections;
    }
  });

  return Object.keys(result).length > 0 ? result : undefined;
}

function normalizeMeta(value: unknown): LegacyWorkflowJSON["meta"] {
  const meta = isObject(value) ? value : {};
  const canvas = isObject(meta.canvas) ? meta.canvas : {};
  const pan = isObject(canvas.pan) ? canvas.pan : {};

  const normalizedMeta: LegacyWorkflowJSON["meta"] = {
    canvas: {
      zoom: toNumber(canvas.zoom, DEFAULT_ZOOM),
      pan: {
        x: toNumber(pan.x, DEFAULT_PAN.x),
        y: toNumber(pan.y, DEFAULT_PAN.y),
      },
    },
  };

  if (typeof meta.lastPrompt === "string") {
    normalizedMeta.lastPrompt = meta.lastPrompt;
  }
  if (typeof meta.lastPromptAt === "string") {
    normalizedMeta.lastPromptAt = meta.lastPromptAt;
  }

  return normalizedMeta;
}

export const EMPTY_WORKFLOW_JSON: LegacyWorkflowJSON = {
  nodes: [],
  connections: {},
  stickyNotes: [],
  meta: {
    canvas: {
      zoom: DEFAULT_ZOOM,
      pan: { ...DEFAULT_PAN },
    },
  },
};

export function normalizeWorkflowJSON(input: unknown): LegacyWorkflowJSON {
  const raw = isObject(input) ? input : {};

  const nodes = Array.isArray(raw.nodes)
    ? raw.nodes
        .map(normalizeWorkflowNode)
        .filter((node): node is WorkflowNode => node !== null)
    : [];

  let connections = normalizeConnectionsMap(raw.connections);
  if (Object.keys(connections).length === 0) {
    const legacyEdges = normalizeLegacyEdges(raw.edges);
    if (legacyEdges.length > 0) {
      connections = legacyEdgesToConnectionsMap(legacyEdges);
    }
  }

  const stickyNotes = Array.isArray(raw.stickyNotes)
    ? raw.stickyNotes
        .map(normalizeStickyNote)
        .filter((note): note is StickyNote => note !== null)
    : [];

  const normalized: LegacyWorkflowJSON = {
    nodes,
    connections,
    stickyNotes,
    meta: normalizeMeta(raw.meta),
  };

  const hiddenNodes = normalizeHiddenNodes(raw.hiddenNodes);
  if (hiddenNodes) {
    normalized.hiddenNodes = hiddenNodes;
  }

  const hiddenEdges = normalizeHiddenEdges(raw.hiddenEdges);
  if (hiddenEdges) {
    normalized.hiddenEdges = hiddenEdges;
  }

  return normalized;
}

// ============================================================================
// V2 WorkflowJSON Normalization
// ============================================================================

const DEFAULT_VIEW_CONFIG: WorkflowViewConfig = {
  defaultMode: 'derived',
  includeContextNeighbors: false,
};

function normalizeViewConfig(value: unknown): WorkflowViewConfig {
  if (!isObject(value)) return { ...DEFAULT_VIEW_CONFIG };
  const mode = value.defaultMode;
  const defaultMode =
    mode === 'manual' || mode === 'derived' || mode === 'mixed' ? mode : DEFAULT_VIEW_CONFIG.defaultMode;
  const includeContextNeighbors =
    typeof value.includeContextNeighbors === 'boolean'
      ? value.includeContextNeighbors
      : DEFAULT_VIEW_CONFIG.includeContextNeighbors;
  return { defaultMode, includeContextNeighbors };
}

function normalizeViewMembership(raw: unknown, legacyNodeIds?: string[], legacyEdgeIds?: string[]): ViewMembership {
  // If existing membership object is present and valid, parse it
  if (isObject(raw)) {
    const mode = raw.mode;
    if (mode === 'manual') {
      const nodeIds = Array.isArray(raw.nodeIds)
        ? (raw.nodeIds as unknown[]).filter((id): id is string => typeof id === 'string')
        : (legacyNodeIds ?? []);
      const edgeIds = Array.isArray(raw.edgeIds)
        ? (raw.edgeIds as unknown[]).filter((id): id is string => typeof id === 'string')
        : (legacyEdgeIds ?? []);
      const membership: ViewMembership = { mode: 'manual', nodeIds };
      if (edgeIds.length > 0) membership.edgeIds = edgeIds;
      return membership;
    }
    if (mode === 'derived') {
      return { mode: 'derived' };
    }
    if (mode === 'mixed') {
      return { mode: 'mixed', manual: {} };
    }
  }
  // Backward-compat: legacy payload had top-level nodeIds/edgeIds on the view
  if (legacyNodeIds !== undefined) {
    const membership: ViewMembership = { mode: 'manual', nodeIds: legacyNodeIds };
    if (legacyEdgeIds && legacyEdgeIds.length > 0) membership.edgeIds = legacyEdgeIds;
    return membership;
  }
  return { mode: 'derived' };
}

function normalizeViewKind(value: unknown): ViewKind {
  if (value === 'context' || value === 'app' || value === 'component') return value;
  return 'context';
}

function normalizeViewLayout(value: unknown): Record<string, WorkflowLayoutEntry> {
  if (!isObject(value)) return {};
  const result: Record<string, WorkflowLayoutEntry> = {};
  for (const [id, pos] of Object.entries(value)) {
    if (isObject(pos)) {
      result[id] = {
        x: toNumber(pos.x, 0),
        y: toNumber(pos.y, 0),
      };
    }
  }
  return result;
}

function normalizeViewDefinition(id: string, raw: unknown): ViewDefinition | null {
  if (!isObject(raw)) return null;

  const legacyNodeIds = Array.isArray(raw.nodeIds)
    ? (raw.nodeIds as unknown[]).filter((n): n is string => typeof n === 'string')
    : undefined;
  const legacyEdgeIds = Array.isArray(raw.edgeIds)
    ? (raw.edgeIds as unknown[]).filter((n): n is string => typeof n === 'string')
    : undefined;

  const kind = normalizeViewKind(raw.kind);
  const parentViewId = typeof raw.parentViewId === 'string' ? raw.parentViewId : null;
  const scopeNodeId = typeof raw.scopeNodeId === 'string' ? raw.scopeNodeId : null;
  const membership = normalizeViewMembership(raw.membership, legacyNodeIds, legacyEdgeIds);
  const layout = normalizeViewLayout(raw.layout);
  const groupState = isObject(raw.groupState) ? (raw.groupState as Record<string, { collapsed: boolean }>) : {};

  const canvasMeta = isObject(raw.meta) && isObject((raw.meta as Record<string, unknown>).canvas)
    ? (raw.meta as Record<string, unknown>).canvas as Record<string, unknown>
    : {};
  const panMeta = isObject(canvasMeta.pan) ? canvasMeta.pan as Record<string, unknown> : {};

  return {
    id,
    name: typeof raw.name === 'string' && raw.name.length > 0 ? raw.name : 'Context View',
    kind,
    parentViewId,
    scopeNodeId,
    membership,
    layout,
    groupState,
    meta: {
      canvas: {
        zoom: toNumber(canvasMeta.zoom, 1),
        pan: {
          x: toNumber(panMeta.x, 0),
          y: toNumber(panMeta.y, 0),
        },
      },
    },
  };
}

function normalizeModelNode(id: string, raw: unknown): ModelNode | null {
  if (!isObject(raw)) return null;
  const data = isObject(raw.data) ? (raw.data as Record<string, unknown>) : {};
  const node: ModelNode = {
    id,
    type: typeof raw.type === 'string' ? (raw.type as ModelNode['type']) : 'workflow',
    data: {
      label: typeof data.label === 'string' ? data.label : id,
      description: typeof data.description === 'string' ? data.description : '',
      c4Type: typeof data.c4Type === 'string' ? (data.c4Type as ModelNode['data']['c4Type']) : 'system',
      // Preserve c4ParentId in data for round-trip through ReactFlow layer
      ...(typeof data.c4ParentId === 'string' ? { c4ParentId: data.c4ParentId } : {}),
    },
    ...(typeof raw.parentId === 'string' || raw.parentId === null ? { parentId: raw.parentId as string | null } : {}),
    // Preserve top-level c4ParentId (used by ancestry resolver)
    ...(typeof raw.c4ParentId === 'string' ? { c4ParentId: raw.c4ParentId } : {}),
  } as ModelNode;
  return node;
}

function normalizeModelEdge(id: string, raw: unknown): ModelEdge | null {
  if (!isObject(raw)) return null;
  if (typeof raw.source !== 'string' || typeof raw.target !== 'string') return null;
  const data = isObject(raw.data) ? (raw.data as Record<string, unknown>) : {};
  const edge: ModelEdge = {
    id,
    source: raw.source,
    target: raw.target,
    type: (raw.type === 'TB' ? 'TB' : 'LR') as 'LR' | 'TB',
  };
  if (typeof raw.sourceHandle === 'string') edge.sourceHandle = raw.sourceHandle;
  if (typeof raw.targetHandle === 'string') edge.targetHandle = raw.targetHandle;
  const label = normalizeEdgeLabel(raw.label) ?? normalizeEdgeLabel(data.label);
  if (label) edge.label = label;
  return edge;
}

function normalizeModelStickyNote(id: string, raw: unknown): ModelStickyNote | null {
  if (!isObject(raw)) return null;
  const note: ModelStickyNote = {
    id,
    text: typeof raw.text === 'string' ? raw.text : '',
  };
  if (typeof raw.color === 'string') note.color = raw.color;
  if (typeof raw.width === 'number' && Number.isFinite(raw.width)) note.width = raw.width;
  if (typeof raw.height === 'number' && Number.isFinite(raw.height)) note.height = raw.height;
  return note;
}

/**
 * Normalize an unknown payload into a valid WorkflowJSON (v2).
 * Handles:
 * - Missing or invalid `config` → default WorkflowViewConfig
 * - Missing or invalid `nodeToChildView` → {}
 * - Per-view: missing `kind`, `parentViewId`, `membership` (backward-compat from top-level nodeIds/edgeIds)
 */
export function normalizeWorkflowV2JSON(input: unknown): WorkflowJSON {
  const raw = isObject(input) ? input : {};

  const config = normalizeViewConfig(raw.config);

  const nodeToChildView: Record<string, string> = {};
  if (isObject(raw.nodeToChildView)) {
    for (const [k, v] of Object.entries(raw.nodeToChildView)) {
      if (typeof v === 'string') nodeToChildView[k] = v;
    }
  }

  const nodes: Record<string, ModelNode> = {};
  if (isObject(raw.nodes)) {
    for (const [id, rawNode] of Object.entries(raw.nodes)) {
      const node = normalizeModelNode(id, rawNode);
      if (node) nodes[id] = node;
    }
  }

  const edges: Record<string, ModelEdge> = {};
  if (isObject(raw.edges)) {
    for (const [id, rawEdge] of Object.entries(raw.edges)) {
      const edge = normalizeModelEdge(id, rawEdge);
      if (edge) edges[id] = edge;
    }
  }

  const stickyNotes: Record<string, ModelStickyNote> = {};
  if (isObject(raw.stickyNotes)) {
    for (const [id, rawNote] of Object.entries(raw.stickyNotes)) {
      const note = normalizeModelStickyNote(id, rawNote);
      if (note) stickyNotes[id] = note;
    }
  }

  const views: Record<string, ViewDefinition> = {};
  if (isObject(raw.views)) {
    for (const [id, rawView] of Object.entries(raw.views)) {
      const view = normalizeViewDefinition(id, rawView);
      if (view) views[id] = view;
    }
  }

  // Ensure there is at least one view
  const viewIds = Object.keys(views);
  let activeViewId = typeof raw.activeViewId === 'string' ? raw.activeViewId : '';
  if (!activeViewId || !views[activeViewId]) {
    activeViewId = viewIds[0] ?? 'view-default';
    if (!views[activeViewId]) {
      views[activeViewId] = {
        id: activeViewId,
        name: 'Context View',
        kind: 'context',
        parentViewId: null,
        scopeNodeId: null,
        membership: { mode: 'derived' },
        layout: {},
        groupState: {},
        meta: {
          canvas: { zoom: 1, pan: { x: 0, y: 0 } },
        },
      };
    }
  }

  // Ancestry repair pass: for scoped views (app/component), any node that
  // appears in that view's layout but has no c4ParentId must be assigned
  // c4ParentId = scopeNodeId so the derived resolver ancestry chain works.
  // This repairs legacy exports created before c4ParentId was introduced,
  // and the earlier broken fix that incorrectly used parentId instead.
  for (const view of Object.values(views)) {
    if (view.scopeNodeId && (view.kind === 'app' || view.kind === 'component')) {
      for (const nodeId of Object.keys(view.layout)) {
        const node = nodes[nodeId];
        if (node && !node.c4ParentId) {
          node.c4ParentId = view.scopeNodeId;
          // Also set in data so it round-trips through the ReactFlow layer
          if (!node.data.c4ParentId) {
            node.data.c4ParentId = view.scopeNodeId;
          }
        }
      }
    }
  }

  return {
    version: 2,
    config,
    nodeToChildView,
    nodes,
    edges,
    stickyNotes,
    views,
    activeViewId,
  };
}
