import type {
  ConnectionsMap,
  ConnectionEntry,
  StickyNote,
  WorkflowConnection,
  WorkflowJSON,
  WorkflowNode,
  WorkflowPosition,
} from "../types/workflow";

const DEFAULT_ZOOM = 1;
const DEFAULT_PAN: WorkflowPosition = { x: 0, y: 0 };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return fallback;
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
  defaultType: "LR" | "TB",
  index: number
): ConnectionEntry | null {
  if (!isObject(entry)) {
    return null;
  }

  const dest = typeof entry["dest-node"] === "string" ? entry["dest-node"] : undefined;
  if (!dest || dest.length === 0) {
    return null;
  }

  const edgeType =
    entry.type === "LR" || entry.type === "TB" ? entry.type : defaultType;

  const normalized: ConnectionEntry = {
    "dest-node": dest,
    type: edgeType,
    index:
      typeof entry.index === "number" && Number.isFinite(entry.index) && entry.index >= 0
        ? entry.index
        : index,
  };

  if (typeof entry.sourceHandle === "string" && entry.sourceHandle.length > 0) {
    normalized.sourceHandle = entry.sourceHandle;
  }
  if (typeof entry.targetHandle === "string" && entry.targetHandle.length > 0) {
    normalized.targetHandle = entry.targetHandle;
  }

  return normalized;
}

function normalizeConnectionsMap(value: unknown): ConnectionsMap {
  if (!isObject(value)) {
    return {};
  }

  const normalized: ConnectionsMap = {};

  for (const [source, rawBucket] of Object.entries(value)) {
    if (!isObject(rawBucket)) {
      continue;
    }

    const bucket: ConnectionsMap[string] = {};

    if (Array.isArray(rawBucket.LR)) {
      const lr = rawBucket.LR.map((entry, index) =>
        normalizeConnectionEntry(entry, "LR", index)
      ).filter((entry): entry is ConnectionEntry => entry !== null);
      if (lr.length > 0) {
        bucket.LR = lr;
      }
    }

    if (Array.isArray(rawBucket.TB)) {
      const tb = rawBucket.TB.map((entry, index) =>
        normalizeConnectionEntry(entry, "TB", index)
      ).filter((entry): entry is ConnectionEntry => entry !== null);
      if (tb.length > 0) {
        bucket.TB = tb;
      }
    }

    if (bucket.LR || bucket.TB) {
      normalized[source] = bucket;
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
      const isVertical =
        rawEdge.sourceHandle === "top" ||
        rawEdge.sourceHandle === "bottom" ||
        rawEdge.targetHandle === "top" ||
        rawEdge.targetHandle === "bottom";
      edgeType = isVertical ? "TB" : "LR";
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

    normalized.push(edge);
  });

  return normalized;
}

function legacyEdgesToConnectionsMap(edges: WorkflowConnection[]): ConnectionsMap {
  const map: ConnectionsMap = {};
  const seen = new Set<string>();

  edges.forEach((edge) => {
    const key = `${edge.source}|${edge.target}|${edge.type}|${edge.sourceHandle || ""}|${
      edge.targetHandle || ""
    }`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);

    if (!map[edge.source]) {
      map[edge.source] = {};
    }
    if (!map[edge.source][edge.type]) {
      map[edge.source][edge.type] = [];
    }

    map[edge.source][edge.type]!.push({
      "dest-node": edge.target,
      type: edge.type,
      index: map[edge.source][edge.type]!.length,
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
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

function normalizeMeta(value: unknown): WorkflowJSON["meta"] {
  const meta = isObject(value) ? value : {};
  const canvas = isObject(meta.canvas) ? meta.canvas : {};
  const pan = isObject(canvas.pan) ? canvas.pan : {};

  const normalizedMeta: WorkflowJSON["meta"] = {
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

export const EMPTY_WORKFLOW_JSON: WorkflowJSON = {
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

export function normalizeWorkflowJSON(input: unknown): WorkflowJSON {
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

  const normalized: WorkflowJSON = {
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
