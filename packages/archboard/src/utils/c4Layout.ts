import type { Node, Edge } from '@xyflow/react';
import type { ViewKind, WorkflowLayoutEntry } from '../types/workflow';
import { resolveNodeDimensions, getNodeC4Type, getParentId } from './layout';
import type { CanonicalNodeType } from './nodeRegistry';
import {
  GROUP_PADDING,
  GROUP_TOP_CLEARANCE,
  DEFAULT_GROUP_WIDTH,
  DEFAULT_GROUP_HEIGHT,
} from '../constants/canvas';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const COLLAPSED_GROUP_W = 200;
const COLLAPSED_GROUP_H = 80;
const C4_FALLBACK_W = 280;
const C4_FALLBACK_H = 140;
const H_GAP = 40;
const V_GAP = 80;
const STRIP_INSET = 20;
const STRIP_GAP = 20;
const DISCONNECTED_GAP = 120;
const INSIDE_H_GAP = 30;
const INSIDE_V_GAP = 30;
const DEFAULT_SCOPE_W = 700;
const DEFAULT_SCOPE_H = 450;

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

type Zone = 'CENTER' | 'TOP' | 'BOTTOM' | 'LEFT' | 'RIGHT' | 'DISCONNECTED';

interface AbstractNode {
  id: string;
  size: { w: number; h: number };
  c4Type: CanonicalNodeType;
  isGroup: boolean;
  isCollapsed: boolean;
  isScopeGroup: boolean;
  scope: 'external' | 'internal';
  degree: number;
  inDegree: number;
  outDegree: number;
}

interface AbstractEdge {
  id: string;
  source: string;
  target: string;
}

// ---------------------------------------------------------------------------
// Exported types
// ---------------------------------------------------------------------------

export interface C4LayoutOptions {
  rankSep: number;
  nodeSep: number;
}

// ---------------------------------------------------------------------------
// Pass 1: Partition + Abstract Graph
// ---------------------------------------------------------------------------

function getNodeSize(
  node: Node,
  viewLayout?: Record<string, WorkflowLayoutEntry>,
): { w: number; h: number } {
  // Measured dimensions (from React Flow rendering)
  if (typeof node.measured?.width === 'number' && typeof node.measured?.height === 'number') {
    return { w: node.measured.width, h: node.measured.height };
  }

  // Collapsed group — fixed small size
  if (node.type === 'collapsed-group') {
    return { w: COLLAPSED_GROUP_W, h: COLLAPSED_GROUP_H };
  }

  // Group — check viewLayout, then style, then defaults
  if (node.type === 'group') {
    const layoutEntry = viewLayout?.[node.id];
    if (layoutEntry?.width && layoutEntry?.height) {
      return { w: layoutEntry.width, h: layoutEntry.height };
    }
    const sw = typeof node.style?.width === 'number' ? node.style.width : null;
    const sh = typeof node.style?.height === 'number' ? node.style.height : null;
    if (sw !== null && sh !== null) {
      return { w: sw, h: sh };
    }
    return { w: DEFAULT_GROUP_WIDTH, h: DEFAULT_GROUP_HEIGHT };
  }

  // Regular node — use registry
  const dims = resolveNodeDimensions(node, C4_FALLBACK_W, C4_FALLBACK_H);
  return { w: dims.width, h: dims.height };
}

function partitionNodes(
  nodes: Node[],
  scopeNodeId: string | null,
): {
  excluded: Node[];
  scopeGroup: Node | null;
  topLevel: Node[];
  insideNodes: Node[];
} {
  const allNodeMap = new Map(nodes.map(n => [n.id, n]));
  const excluded: Node[] = [];
  let scopeGroup: Node | null = null;
  const topLevel: Node[] = [];
  const insideNodes: Node[] = [];

  for (const node of nodes) {
    // Sticky notes are never moved
    if (node.type === 'sticky-note') {
      excluded.push(node);
      continue;
    }

    // Scope group itself
    if (scopeNodeId && node.id === scopeNodeId) {
      scopeGroup = node;
      continue;
    }

    const parentId = getParentId(node);

    // Inside nodes: children of the scope group
    if (scopeNodeId && parentId === scopeNodeId) {
      insideNodes.push(node);
      continue;
    }

    // Children of non-scope groups — excluded (lockGroupChildrenPositions handles them)
    if (parentId) {
      const parent = allNodeMap.get(parentId);
      if (parent?.type === 'group') {
        excluded.push(node);
        continue;
      }
    }

    topLevel.push(node);
  }

  return { excluded, scopeGroup, topLevel, insideNodes };
}

function buildAbstractGraph(
  nodes: Node[],
  edges: Edge[],
  viewLayout?: Record<string, WorkflowLayoutEntry>,
): { nodeMap: Map<string, AbstractNode>; abstractEdges: AbstractEdge[] } {
  const nodeMap = new Map<string, AbstractNode>();
  const nodeIdSet = new Set(nodes.map(n => n.id));

  for (const node of nodes) {
    const size = getNodeSize(node, viewLayout);
    const c4Type = getNodeC4Type(node);
    const data = node.data as { scope?: string; isCollapsed?: boolean } | undefined;
    const scope = (data?.scope === 'external' ? 'external' : 'internal') as 'external' | 'internal';

    nodeMap.set(node.id, {
      id: node.id,
      size,
      c4Type,
      isGroup: node.type === 'group',
      isCollapsed: node.type === 'collapsed-group' || data?.isCollapsed === true,
      isScopeGroup: false, // set later if needed
      scope,
      degree: 0,
      inDegree: 0,
      outDegree: 0,
    });
  }

  const abstractEdges: AbstractEdge[] = [];
  for (const edge of edges) {
    if (nodeIdSet.has(edge.source) && nodeIdSet.has(edge.target)) {
      abstractEdges.push({ id: edge.id, source: edge.source, target: edge.target });
      const src = nodeMap.get(edge.source);
      const tgt = nodeMap.get(edge.target);
      if (src) {
        src.degree++;
        src.outDegree++;
      }
      if (tgt) {
        tgt.degree++;
        tgt.inDegree++;
      }
    }
  }

  return { nodeMap, abstractEdges };
}

// ---------------------------------------------------------------------------
// Pass 2: Focal Detection
// ---------------------------------------------------------------------------

function detectFocalNode(
  topLevel: AbstractNode[],
  viewKind: ViewKind,
): string | null {
  // Candidates: non-person, non-external
  const candidates = topLevel.filter(n => n.c4Type !== 'person' && n.scope !== 'external');
  if (candidates.length === 0) return null;

  const typeBonus: Record<ViewKind, CanonicalNodeType> = {
    context: 'system',
    app: 'container',
    component: 'component',
  };
  const bonusType = typeBonus[viewKind];

  const scored = candidates.map(n => ({
    id: n.id,
    score: n.degree * 3 + (n.c4Type === bonusType ? 4 : 0),
    outDegree: n.outDegree,
  }));

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.outDegree !== a.outDegree) return b.outDegree - a.outDegree;
    return a.id.localeCompare(b.id);
  });

  return scored[0].id;
}

// ---------------------------------------------------------------------------
// Pass 3: Zone Assignment
// ---------------------------------------------------------------------------

function assignZonesContext(
  topLevel: AbstractNode[],
  focalId: string | null,
  abstractEdges: AbstractEdge[],
): Map<string, Zone> {
  const zoneMap = new Map<string, Zone>();

  if (!focalId) {
    // No focal — all disconnected
    for (const n of topLevel) {
      zoneMap.set(n.id, 'DISCONNECTED');
    }
    return zoneMap;
  }

  zoneMap.set(focalId, 'CENTER');

  // Build edge lookup for focal connections
  const focalEdges = abstractEdges.filter(e => e.source === focalId || e.target === focalId);

  for (const n of topLevel) {
    if (n.id === focalId) continue;

    const edgesToFocal = focalEdges.filter(e => e.source === n.id || e.target === n.id);
    if (edgesToFocal.length === 0) {
      zoneMap.set(n.id, 'DISCONNECTED');
      continue;
    }

    // outRatio = edges where node is source / total edges to focal
    const outCount = edgesToFocal.filter(e => e.source === n.id).length;
    const outRatio = outCount / edgesToFocal.length;

    if (n.c4Type === 'person') {
      zoneMap.set(n.id, outRatio > 0.5 ? 'TOP' : 'LEFT');
    } else if (n.scope === 'external') {
      if (outRatio > 0.65) {
        zoneMap.set(n.id, 'LEFT');
      } else if (outRatio < 0.35) {
        zoneMap.set(n.id, 'RIGHT');
      } else {
        zoneMap.set(n.id, 'BOTTOM');
      }
    } else {
      // Internal non-person
      zoneMap.set(n.id, 'BOTTOM');
    }
  }

  const nodeMap = new Map(topLevel.map(n => [n.id, n]));
  balanceLeftRight(zoneMap, nodeMap);

  return zoneMap;
}

function assignZonesScoped(
  outsideNodes: AbstractNode[],
  insideNodeIds: Set<string>,
  abstractEdges: AbstractEdge[],
): Map<string, Zone> {
  const zoneMap = new Map<string, Zone>();

  for (const n of outsideNodes) {
    // Count connections to inside nodes
    const insideEdges = abstractEdges.filter(
      e => (e.source === n.id && insideNodeIds.has(e.target)) ||
           (e.target === n.id && insideNodeIds.has(e.source)),
    );

    if (insideEdges.length === 0) {
      zoneMap.set(n.id, 'DISCONNECTED');
      continue;
    }

    const outCount = insideEdges.filter(e => e.source === n.id).length;
    const outRatio = outCount / insideEdges.length;

    if (n.c4Type === 'person') {
      zoneMap.set(n.id, 'TOP');
    } else if (n.scope === 'external') {
      if (outRatio > 0.65) {
        zoneMap.set(n.id, 'LEFT');
      } else if (outRatio < 0.35) {
        zoneMap.set(n.id, 'RIGHT');
      } else {
        zoneMap.set(n.id, 'BOTTOM');
      }
    } else {
      zoneMap.set(n.id, 'BOTTOM');
    }
  }

  const nodeMap = new Map(outsideNodes.map(n => [n.id, n]));
  balanceLeftRight(zoneMap, nodeMap);

  return zoneMap;
}

function balanceLeftRight(
  zoneMap: Map<string, Zone>,
  nodeMap: Map<string, AbstractNode>,
): void {
  const leftIds: string[] = [];
  const rightIds: string[] = [];

  for (const [id, zone] of zoneMap) {
    if (zone === 'LEFT') leftIds.push(id);
    if (zone === 'RIGHT') rightIds.push(id);
  }

  while (Math.abs(leftIds.length - rightIds.length) > 1) {
    const fromHeavier = leftIds.length > rightIds.length ? leftIds : rightIds;
    const toLighter = leftIds.length > rightIds.length ? rightIds : leftIds;
    const targetZone: Zone = leftIds.length > rightIds.length ? 'RIGHT' : 'LEFT';

    // Find lowest-degree node in heavier side
    let minDeg = Infinity;
    let minIdx = 0;
    for (let i = 0; i < fromHeavier.length; i++) {
      const n = nodeMap.get(fromHeavier[i]);
      if (n && n.degree < minDeg) {
        minDeg = n.degree;
        minIdx = i;
      }
    }

    const movedId = fromHeavier.splice(minIdx, 1)[0];
    toLighter.push(movedId);
    zoneMap.set(movedId, targetZone);
  }
}

// ---------------------------------------------------------------------------
// Pass 4: Context View Geometry
// ---------------------------------------------------------------------------

function placeInRow(
  nodeIds: string[],
  nodeMap: Map<string, AbstractNode>,
  centerX: number,
  y: number,
  gap: number,
  maxPerRow?: number,
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  if (nodeIds.length === 0) return positions;

  // Sort by degree descending
  const sorted = [...nodeIds].sort((a, b) => {
    const na = nodeMap.get(a)!;
    const nb = nodeMap.get(b)!;
    return nb.degree - na.degree;
  });

  const perRow = maxPerRow ?? sorted.length;
  const rows: string[][] = [];
  for (let i = 0; i < sorted.length; i += perRow) {
    rows.push(sorted.slice(i, i + perRow));
  }

  let currentY = y;
  for (const row of rows) {
    const totalW = row.reduce((sum, id) => sum + nodeMap.get(id)!.size.w, 0);
    const totalGaps = (row.length - 1) * gap;
    let x = centerX - (totalW + totalGaps) / 2;

    for (const id of row) {
      const size = nodeMap.get(id)!.size;
      positions.set(id, { x: Math.round(x), y: Math.round(currentY) });
      x += size.w + gap;
    }

    const maxH = Math.max(...row.map(id => nodeMap.get(id)!.size.h));
    currentY += maxH + gap / 2;
  }

  return positions;
}

function placeInColumn(
  nodeIds: string[],
  nodeMap: Map<string, AbstractNode>,
  x: number,
  centerY: number,
  gap: number,
  maxPerCol?: number,
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  if (nodeIds.length === 0) return positions;

  const sorted = [...nodeIds].sort((a, b) => {
    const na = nodeMap.get(a)!;
    const nb = nodeMap.get(b)!;
    return nb.degree - na.degree;
  });

  const perCol = maxPerCol ?? sorted.length;
  const cols: string[][] = [];
  for (let i = 0; i < sorted.length; i += perCol) {
    cols.push(sorted.slice(i, i + perCol));
  }

  let currentX = x;
  for (const col of cols) {
    const totalH = col.reduce((sum, id) => sum + nodeMap.get(id)!.size.h, 0);
    const totalGaps = (col.length - 1) * gap;
    let y = centerY - (totalH + totalGaps) / 2;

    for (const id of col) {
      const size = nodeMap.get(id)!.size;
      positions.set(id, { x: Math.round(currentX), y: Math.round(y) });
      y += size.h + gap;
    }

    const maxW = Math.max(...col.map(id => nodeMap.get(id)!.size.w));
    currentX += maxW + gap / 2;
  }

  return positions;
}

function placeContextView(
  zoneMap: Map<string, Zone>,
  nodeMap: Map<string, AbstractNode>,
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();

  // Collect IDs per zone
  const zones: Record<Zone, string[]> = {
    CENTER: [], TOP: [], BOTTOM: [], LEFT: [], RIGHT: [], DISCONNECTED: [],
  };
  for (const [id, zone] of zoneMap) {
    zones[zone].push(id);
  }

  // No focal — fallback to centered grid
  if (zones.CENTER.length === 0) {
    const allIds = [...zoneMap.keys()];
    const cols = Math.max(1, Math.ceil(Math.sqrt(allIds.length)));
    let x = 0;
    let y = 0;
    let colIdx = 0;
    let maxH = 0;

    for (const id of allIds) {
      const size = nodeMap.get(id)!.size;
      positions.set(id, { x: Math.round(x), y: Math.round(y) });
      x += size.w + H_GAP;
      maxH = Math.max(maxH, size.h);
      colIdx++;
      if (colIdx >= cols) {
        colIdx = 0;
        x = 0;
        y += maxH + V_GAP;
        maxH = 0;
      }
    }
    return positions;
  }

  // Place focal at center
  const focalId = zones.CENTER[0];
  const focal = nodeMap.get(focalId)!;
  positions.set(focalId, { x: Math.round(-focal.size.w / 2), y: Math.round(-focal.size.h / 2) });

  // TOP zone
  if (zones.TOP.length > 0) {
    const maxTopH = Math.max(...zones.TOP.map(id => nodeMap.get(id)!.size.h));
    const topY = -(focal.size.h / 2) - V_GAP - maxTopH;
    const topPositions = placeInRow(
      zones.TOP, nodeMap, 0, topY, H_GAP, zones.TOP.length > 4 ? Math.ceil(zones.TOP.length / 2) : undefined,
    );
    for (const [id, pos] of topPositions) positions.set(id, pos);
  }

  // BOTTOM zone
  if (zones.BOTTOM.length > 0) {
    const bottomY = focal.size.h / 2 + V_GAP;
    const bottomPositions = placeInRow(
      zones.BOTTOM, nodeMap, 0, bottomY, H_GAP, zones.BOTTOM.length > 4 ? Math.ceil(zones.BOTTOM.length / 2) : undefined,
    );
    for (const [id, pos] of bottomPositions) positions.set(id, pos);
  }

  // LEFT zone
  if (zones.LEFT.length > 0) {
    const maxLeftW = Math.max(...zones.LEFT.map(id => nodeMap.get(id)!.size.w));
    const leftX = -(focal.size.w / 2) - H_GAP - maxLeftW;
    const leftPositions = placeInColumn(
      zones.LEFT, nodeMap, leftX, 0, V_GAP, zones.LEFT.length > 4 ? Math.ceil(zones.LEFT.length / 2) : undefined,
    );
    for (const [id, pos] of leftPositions) positions.set(id, pos);
  }

  // RIGHT zone
  if (zones.RIGHT.length > 0) {
    const rightX = focal.size.w / 2 + H_GAP;
    const rightPositions = placeInColumn(
      zones.RIGHT, nodeMap, rightX, 0, V_GAP, zones.RIGHT.length > 4 ? Math.ceil(zones.RIGHT.length / 2) : undefined,
    );
    for (const [id, pos] of rightPositions) positions.set(id, pos);
  }

  // DISCONNECTED zone — below all content
  if (zones.DISCONNECTED.length > 0) {
    let maxBottomY = 0;
    for (const [id, pos] of positions) {
      const size = nodeMap.get(id)?.size;
      maxBottomY = Math.max(maxBottomY, pos.y + (size?.h ?? 0));
    }
    const disconnectedY = maxBottomY + DISCONNECTED_GAP;
    const discPositions = placeInRow(zones.DISCONNECTED, nodeMap, 0, disconnectedY, H_GAP);
    for (const [id, pos] of discPositions) positions.set(id, pos);
  }

  return positions;
}

// ---------------------------------------------------------------------------
// Pass 5: Inside Node Placement (Scoped Views)
// ---------------------------------------------------------------------------

type InsideZone = 'TOP_STRIP' | 'BOTTOM_STRIP' | 'LEFT_STRIP' | 'RIGHT_STRIP' | 'CENTER_POOL';

function placeInsideNodes(
  insideNodes: AbstractNode[],
  outsideZones: Map<string, Zone>,
  outsidePositions: Map<string, { x: number; y: number }>,
  abstractEdges: AbstractEdge[],
  scopeW: number,
  scopeH: number,
): {
  positions: Map<string, { x: number; y: number }>;
  expandedW: number;
  expandedH: number;
} {
  const positions = new Map<string, { x: number; y: number }>();
  const insideIdSet = new Set(insideNodes.map(n => n.id));
  const outsideIdSet = new Set(outsideZones.keys());

  if (insideNodes.length === 0) {
    return { positions, expandedW: scopeW, expandedH: scopeH };
  }

  // Classify inside nodes by external connection profile
  const classification = new Map<string, InsideZone>();
  const insideNodeMap = new Map(insideNodes.map(n => [n.id, n]));

  for (const n of insideNodes) {
    const connectedOutsideZones = new Set<Zone>();
    for (const e of abstractEdges) {
      const otherId = e.source === n.id ? e.target : e.target === n.id ? e.source : null;
      if (otherId && outsideIdSet.has(otherId)) {
        const zone = outsideZones.get(otherId);
        if (zone && zone !== 'DISCONNECTED') connectedOutsideZones.add(zone);
      }
    }

    if (connectedOutsideZones.size === 0) {
      classification.set(n.id, 'CENTER_POOL');
    } else if (connectedOutsideZones.size === 1) {
      const zone = [...connectedOutsideZones][0];
      const stripMap: Record<string, InsideZone> = {
        TOP: 'TOP_STRIP', BOTTOM: 'BOTTOM_STRIP', LEFT: 'LEFT_STRIP', RIGHT: 'RIGHT_STRIP',
      };
      classification.set(n.id, stripMap[zone] ?? 'CENTER_POOL');
    } else {
      classification.set(n.id, 'CENTER_POOL');
    }
  }

  // Inner bounds (accounting for padding and top clearance)
  const innerLeft = GROUP_PADDING;
  const innerTop = GROUP_PADDING + GROUP_TOP_CLEARANCE;
  let innerRight = scopeW - GROUP_PADDING;
  let innerBottom = scopeH - GROUP_PADDING;

  // Collect strips
  const strips: Record<InsideZone, string[]> = {
    TOP_STRIP: [], BOTTOM_STRIP: [], LEFT_STRIP: [], RIGHT_STRIP: [], CENTER_POOL: [],
  };
  for (const [id, zone] of classification) {
    strips[zone].push(id);
  }

  // Sort strip nodes by their connected outside node's position coordinate
  const sortByOutsideAxis = (ids: string[], axis: 'x' | 'y'): string[] => {
    return [...ids].sort((a, b) => {
      const posA = getAvgOutsidePosition(a, abstractEdges, outsidePositions, outsideIdSet);
      const posB = getAvgOutsidePosition(b, abstractEdges, outsidePositions, outsideIdSet);
      return posA[axis] - posB[axis];
    });
  };

  strips.TOP_STRIP = sortByOutsideAxis(strips.TOP_STRIP, 'x');
  strips.BOTTOM_STRIP = sortByOutsideAxis(strips.BOTTOM_STRIP, 'x');
  strips.LEFT_STRIP = sortByOutsideAxis(strips.LEFT_STRIP, 'y');
  strips.RIGHT_STRIP = sortByOutsideAxis(strips.RIGHT_STRIP, 'y');

  // Sort center pool by internal degree descending
  strips.CENTER_POOL.sort((a, b) => {
    const na = insideNodeMap.get(a)!;
    const nb = insideNodeMap.get(b)!;
    return nb.degree - na.degree;
  });

  // Compute required space to check if expansion needed
  const requiredW = computeRequiredWidth(strips, insideNodeMap);
  const requiredH = computeRequiredHeight(strips, insideNodeMap);

  let finalW = Math.max(scopeW, requiredW);
  let finalH = Math.max(scopeH, requiredH);
  innerRight = finalW - GROUP_PADDING;
  innerBottom = finalH - GROUP_PADDING;

  // Place TOP_STRIP
  placeHorizontalStrip(strips.TOP_STRIP, insideNodeMap, positions, innerLeft + STRIP_INSET, innerTop + STRIP_INSET, INSIDE_H_GAP);

  // Place BOTTOM_STRIP
  if (strips.BOTTOM_STRIP.length > 0) {
    const maxStripH = Math.max(...strips.BOTTOM_STRIP.map(id => insideNodeMap.get(id)!.size.h));
    placeHorizontalStrip(strips.BOTTOM_STRIP, insideNodeMap, positions, innerLeft + STRIP_INSET, innerBottom - maxStripH - STRIP_INSET, INSIDE_H_GAP);
  }

  // Place LEFT_STRIP
  placeVerticalStrip(strips.LEFT_STRIP, insideNodeMap, positions, innerLeft + STRIP_INSET, innerTop + STRIP_INSET, INSIDE_V_GAP);

  // Place RIGHT_STRIP
  if (strips.RIGHT_STRIP.length > 0) {
    const maxStripW = Math.max(...strips.RIGHT_STRIP.map(id => insideNodeMap.get(id)!.size.w));
    placeVerticalStrip(strips.RIGHT_STRIP, insideNodeMap, positions, innerRight - maxStripW - STRIP_INSET, innerTop + STRIP_INSET, INSIDE_V_GAP);
  }

  // Place CENTER_POOL in remaining area
  if (strips.CENTER_POOL.length > 0) {
    const topStripH = strips.TOP_STRIP.length > 0
      ? Math.max(...strips.TOP_STRIP.map(id => insideNodeMap.get(id)!.size.h)) + STRIP_INSET * 2
      : 0;
    const bottomStripH = strips.BOTTOM_STRIP.length > 0
      ? Math.max(...strips.BOTTOM_STRIP.map(id => insideNodeMap.get(id)!.size.h)) + STRIP_INSET * 2
      : 0;
    const leftStripW = strips.LEFT_STRIP.length > 0
      ? Math.max(...strips.LEFT_STRIP.map(id => insideNodeMap.get(id)!.size.w)) + STRIP_INSET * 2
      : 0;
    const rightStripW = strips.RIGHT_STRIP.length > 0
      ? Math.max(...strips.RIGHT_STRIP.map(id => insideNodeMap.get(id)!.size.w)) + STRIP_INSET * 2
      : 0;

    const poolLeft = innerLeft + leftStripW + STRIP_GAP;
    const poolTop = innerTop + topStripH + STRIP_GAP;
    const poolRight = innerRight - rightStripW - STRIP_GAP;
    const poolBottom = innerBottom - bottomStripH - STRIP_GAP;

    const availW = Math.max(100, poolRight - poolLeft);
    const avgNodeW = strips.CENTER_POOL.reduce((sum, id) => sum + insideNodeMap.get(id)!.size.w, 0) / strips.CENTER_POOL.length;
    const cols = Math.max(1, Math.round(Math.sqrt(availW / avgNodeW * strips.CENTER_POOL.length)));

    let cx = poolLeft;
    let cy = poolTop;
    let colIdx = 0;
    let maxRowH = 0;

    for (const id of strips.CENTER_POOL) {
      const size = insideNodeMap.get(id)!.size;
      positions.set(id, { x: Math.round(cx), y: Math.round(cy) });
      cx += size.w + INSIDE_H_GAP;
      maxRowH = Math.max(maxRowH, size.h);
      colIdx++;
      if (colIdx >= cols) {
        colIdx = 0;
        cx = poolLeft;
        cy += maxRowH + INSIDE_V_GAP;
        maxRowH = 0;
      }
    }
  }

  return { positions, expandedW: finalW, expandedH: finalH };
}

function getAvgOutsidePosition(
  insideId: string,
  abstractEdges: AbstractEdge[],
  outsidePositions: Map<string, { x: number; y: number }>,
  outsideIdSet: Set<string>,
): { x: number; y: number } {
  let sumX = 0;
  let sumY = 0;
  let count = 0;

  for (const e of abstractEdges) {
    const otherId = e.source === insideId ? e.target : e.target === insideId ? e.source : null;
    if (otherId && outsideIdSet.has(otherId)) {
      const pos = outsidePositions.get(otherId);
      if (pos) {
        sumX += pos.x;
        sumY += pos.y;
        count++;
      }
    }
  }

  return count > 0 ? { x: sumX / count, y: sumY / count } : { x: 0, y: 0 };
}

function computeRequiredWidth(
  strips: Record<InsideZone, string[]>,
  nodeMap: Map<string, AbstractNode>,
): number {
  let maxRowW = 0;

  // TOP/BOTTOM strip widths
  for (const stripKey of ['TOP_STRIP', 'BOTTOM_STRIP'] as InsideZone[]) {
    const ids = strips[stripKey];
    if (ids.length > 0) {
      const totalW = ids.reduce((sum, id) => sum + nodeMap.get(id)!.size.w, 0) + (ids.length - 1) * INSIDE_H_GAP;
      maxRowW = Math.max(maxRowW, totalW);
    }
  }

  // Left/right strip widths + center pool
  let sideW = 0;
  if (strips.LEFT_STRIP.length > 0) {
    sideW += Math.max(...strips.LEFT_STRIP.map(id => nodeMap.get(id)!.size.w)) + STRIP_INSET * 2;
  }
  if (strips.RIGHT_STRIP.length > 0) {
    sideW += Math.max(...strips.RIGHT_STRIP.map(id => nodeMap.get(id)!.size.w)) + STRIP_INSET * 2;
  }
  if (strips.CENTER_POOL.length > 0) {
    const avgW = strips.CENTER_POOL.reduce((sum, id) => sum + nodeMap.get(id)!.size.w, 0) / strips.CENTER_POOL.length;
    sideW += avgW * 2 + INSIDE_H_GAP; // At least 2 columns worth
  }

  const contentW = Math.max(maxRowW + STRIP_INSET * 2, sideW);
  return contentW + GROUP_PADDING * 2;
}

function computeRequiredHeight(
  strips: Record<InsideZone, string[]>,
  nodeMap: Map<string, AbstractNode>,
): number {
  let topH = 0;
  let bottomH = 0;
  let maxColH = 0;

  if (strips.TOP_STRIP.length > 0) {
    topH = Math.max(...strips.TOP_STRIP.map(id => nodeMap.get(id)!.size.h)) + STRIP_INSET * 2;
  }
  if (strips.BOTTOM_STRIP.length > 0) {
    bottomH = Math.max(...strips.BOTTOM_STRIP.map(id => nodeMap.get(id)!.size.h)) + STRIP_INSET * 2;
  }

  for (const stripKey of ['LEFT_STRIP', 'RIGHT_STRIP'] as InsideZone[]) {
    const ids = strips[stripKey];
    if (ids.length > 0) {
      const totalH = ids.reduce((sum, id) => sum + nodeMap.get(id)!.size.h, 0) + (ids.length - 1) * INSIDE_V_GAP;
      maxColH = Math.max(maxColH, totalH);
    }
  }

  // Center pool approximate height
  let centerH = 0;
  if (strips.CENTER_POOL.length > 0) {
    const avgH = strips.CENTER_POOL.reduce((sum, id) => sum + nodeMap.get(id)!.size.h, 0) / strips.CENTER_POOL.length;
    const rows = Math.ceil(strips.CENTER_POOL.length / 3);
    centerH = rows * avgH + (rows - 1) * INSIDE_V_GAP;
  }

  const contentH = topH + bottomH + Math.max(maxColH, centerH) + STRIP_GAP * 2;
  return contentH + GROUP_PADDING * 2 + GROUP_TOP_CLEARANCE;
}

function placeHorizontalStrip(
  ids: string[],
  nodeMap: Map<string, AbstractNode>,
  positions: Map<string, { x: number; y: number }>,
  startX: number,
  y: number,
  gap: number,
): void {
  let x = startX;
  for (const id of ids) {
    const size = nodeMap.get(id)!.size;
    positions.set(id, { x: Math.round(x), y: Math.round(y) });
    x += size.w + gap;
  }
}

function placeVerticalStrip(
  ids: string[],
  nodeMap: Map<string, AbstractNode>,
  positions: Map<string, { x: number; y: number }>,
  x: number,
  startY: number,
  gap: number,
): void {
  let y = startY;
  for (const id of ids) {
    const size = nodeMap.get(id)!.size;
    positions.set(id, { x: Math.round(x), y: Math.round(y) });
    y += size.h + gap;
  }
}

function placeOutsideNodes(
  outsideZones: Map<string, Zone>,
  outsideNodeMap: Map<string, AbstractNode>,
  scopePos: { x: number; y: number },
  scopeW: number,
  scopeH: number,
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();

  const zones: Record<Zone, string[]> = {
    CENTER: [], TOP: [], BOTTOM: [], LEFT: [], RIGHT: [], DISCONNECTED: [],
  };
  for (const [id, zone] of outsideZones) {
    zones[zone].push(id);
  }

  const scopeCenterX = scopePos.x + scopeW / 2;
  const scopeCenterY = scopePos.y + scopeH / 2;

  // TOP
  if (zones.TOP.length > 0) {
    const maxH = Math.max(...zones.TOP.map(id => outsideNodeMap.get(id)!.size.h));
    const topY = scopePos.y - V_GAP - maxH;
    const topPositions = placeInRow(zones.TOP, outsideNodeMap, scopeCenterX, topY, H_GAP);
    for (const [id, pos] of topPositions) positions.set(id, pos);
  }

  // BOTTOM
  if (zones.BOTTOM.length > 0) {
    const bottomY = scopePos.y + scopeH + V_GAP;
    const bottomPositions = placeInRow(zones.BOTTOM, outsideNodeMap, scopeCenterX, bottomY, H_GAP);
    for (const [id, pos] of bottomPositions) positions.set(id, pos);
  }

  // LEFT
  if (zones.LEFT.length > 0) {
    const maxW = Math.max(...zones.LEFT.map(id => outsideNodeMap.get(id)!.size.w));
    const leftX = scopePos.x - H_GAP - maxW;
    const leftPositions = placeInColumn(zones.LEFT, outsideNodeMap, leftX, scopeCenterY, V_GAP);
    for (const [id, pos] of leftPositions) positions.set(id, pos);
  }

  // RIGHT
  if (zones.RIGHT.length > 0) {
    const rightX = scopePos.x + scopeW + H_GAP;
    const rightPositions = placeInColumn(zones.RIGHT, outsideNodeMap, rightX, scopeCenterY, V_GAP);
    for (const [id, pos] of rightPositions) positions.set(id, pos);
  }

  // DISCONNECTED — below bottom
  if (zones.DISCONNECTED.length > 0) {
    let maxY = scopePos.y + scopeH;
    for (const [nodeId, pos] of positions) {
      const size = outsideNodeMap.get(nodeId)?.size;
      if (size) {
        maxY = Math.max(maxY, pos.y + size.h);
      }
    }
    const discY = maxY + DISCONNECTED_GAP;
    const discPositions = placeInRow(zones.DISCONNECTED, outsideNodeMap, scopeCenterX, discY, H_GAP);
    for (const [id, pos] of discPositions) positions.set(id, pos);
  }

  return positions;
}

// ---------------------------------------------------------------------------
// Pass 6: Recursive Group Sub-Layout
// ---------------------------------------------------------------------------

function layoutGroupChildren(
  groupId: string,
  allNodes: Node[],
  abstractEdges: AbstractEdge[],
  nodeMap: Map<string, AbstractNode>,
  viewLayout?: Record<string, WorkflowLayoutEntry>,
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  const children = allNodes.filter(n => getParentId(n) === groupId);

  if (children.length === 0) return positions;

  const groupNode = nodeMap.get(groupId);
  if (!groupNode || groupNode.isCollapsed) return positions;

  const gW = groupNode.size.w;
  const gH = groupNode.size.h;

  // Simple grid layout within group bounds
  const innerLeft = GROUP_PADDING;
  const innerTop = GROUP_PADDING + GROUP_TOP_CLEARANCE;
  const availW = Math.max(100, gW - GROUP_PADDING * 2);

  const avgW = children.reduce((sum, c) => {
    const cn = nodeMap.get(c.id);
    return sum + (cn ? cn.size.w : C4_FALLBACK_W);
  }, 0) / children.length;

  const cols = Math.max(1, Math.floor(availW / (avgW + INSIDE_H_GAP)));

  let cx = innerLeft;
  let cy = innerTop;
  let colIdx = 0;
  let maxRowH = 0;

  // Sort children by degree descending
  const sorted = [...children].sort((a, b) => {
    const na = nodeMap.get(a.id);
    const nb = nodeMap.get(b.id);
    return (nb?.degree ?? 0) - (na?.degree ?? 0);
  });

  for (const child of sorted) {
    const cn = nodeMap.get(child.id);
    const size = cn ? cn.size : { w: C4_FALLBACK_W, h: C4_FALLBACK_H };
    positions.set(child.id, { x: Math.round(cx), y: Math.round(cy) });
    cx += size.w + INSIDE_H_GAP;
    maxRowH = Math.max(maxRowH, size.h);
    colIdx++;
    if (colIdx >= cols) {
      colIdx = 0;
      cx = innerLeft;
      cy += maxRowH + INSIDE_V_GAP;
      maxRowH = 0;
    }

    // Recurse for nested expanded groups
    if (cn && cn.isGroup && !cn.isCollapsed) {
      const childPositions = layoutGroupChildren(child.id, allNodes, abstractEdges, nodeMap, viewLayout);
      for (const [id, pos] of childPositions) positions.set(id, pos);
    }
  }

  return positions;
}

// ---------------------------------------------------------------------------
// Pass 7: Handle Assignment
// ---------------------------------------------------------------------------

function resolveWorldCenter(
  nodeId: string,
  positionMap: Map<string, { x: number; y: number }>,
  sizeMap: Map<string, { w: number; h: number }>,
  parentMap: Map<string, string | null>,
): { x: number; y: number } {
  const pos = positionMap.get(nodeId);
  const size = sizeMap.get(nodeId);
  if (!pos || !size) return { x: 0, y: 0 };

  let x = pos.x + size.w / 2;
  let y = pos.y + size.h / 2;

  // If node has a parent, pos is relative — accumulate parent offsets
  const parentId = parentMap.get(nodeId);
  if (parentId) {
    const parentPos = positionMap.get(parentId);
    if (parentPos) {
      // Recursively resolve parent's world position
      const parentWorld = resolveWorldCenter(parentId, positionMap, sizeMap, parentMap);
      const parentSize = sizeMap.get(parentId);
      if (parentSize) {
        // Parent's world top-left = parentWorld - parentSize/2
        x = (parentWorld.x - parentSize.w / 2) + pos.x + size.w / 2;
        y = (parentWorld.y - parentSize.h / 2) + pos.y + size.h / 2;
      }
    }
  }

  return { x, y };
}

export function assignSmartHandles(
  nodes: Node[],
  edges: Edge[],
  positionMap: Map<string, { x: number; y: number }>,
  sizeMap: Map<string, { w: number; h: number }>,
  parentMap: Map<string, string | null>,
): Edge[] {
  // Track handle usage for congestion relief
  const handleUsage = new Map<string, Map<string, number>>();

  const getUsage = (nodeId: string, side: string): number => {
    return handleUsage.get(nodeId)?.get(side) ?? 0;
  };

  const incUsage = (nodeId: string, side: string): void => {
    if (!handleUsage.has(nodeId)) handleUsage.set(nodeId, new Map());
    const nodeUsage = handleUsage.get(nodeId)!;
    nodeUsage.set(side, (nodeUsage.get(side) ?? 0) + 1);
  };

  // First pass: compute handles
  const edgeHandles: { sourceHandle: string; targetHandle: string; edgeType: 'TB' | 'LR' }[] = [];

  for (const edge of edges) {
    const srcCenter = resolveWorldCenter(edge.source, positionMap, sizeMap, parentMap);
    const tgtCenter = resolveWorldCenter(edge.target, positionMap, sizeMap, parentMap);

    const dx = tgtCenter.x - srcCenter.x;
    const dy = tgtCenter.y - srcCenter.y;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const total = absDx + absDy;
    const ratio = total === 0 ? 0.5 : absDx / total;

    let sourceHandle: string;
    let targetHandle: string;
    let edgeType: 'TB' | 'LR';

    if (ratio > 0.6) {
      // Horizontal
      edgeType = 'LR';
      if (dx >= 0) {
        sourceHandle = 'right';
        targetHandle = 'left';
      } else {
        sourceHandle = 'left-source';
        targetHandle = 'right-target';
      }
    } else if (ratio < 0.4) {
      // Vertical
      edgeType = 'TB';
      if (dy >= 0) {
        sourceHandle = 'bottom';
        targetHandle = 'top';
      } else {
        sourceHandle = 'top-source';
        targetHandle = 'bottom-target';
      }
    } else {
      // Diagonal quadrant
      if (dx > 0 && dy > 0) {
        sourceHandle = 'right';
        targetHandle = 'top';
        edgeType = 'LR';
      } else if (dx > 0 && dy < 0) {
        sourceHandle = 'right';
        targetHandle = 'bottom-target';
        edgeType = 'LR';
      } else if (dx < 0 && dy > 0) {
        sourceHandle = 'left-source';
        targetHandle = 'top';
        edgeType = 'LR';
      } else {
        sourceHandle = 'left-source';
        targetHandle = 'bottom-target';
        edgeType = 'LR';
      }
    }

    edgeHandles.push({ sourceHandle, targetHandle, edgeType });
    incUsage(edge.source, sourceHandle);
    incUsage(edge.target, targetHandle);
  }

  // Second pass: congestion relief
  const adjacentSide: Record<string, string> = {
    'top-source': 'right',
    'right': 'bottom',
    'bottom': 'left-source',
    'left-source': 'top-source',
    'top': 'right-target',
    'right-target': 'bottom-target',
    'bottom-target': 'left',
    'left': 'top',
  };

  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    const h = edgeHandles[i];

    // Check source congestion
    if (getUsage(edge.source, h.sourceHandle) > 2) {
      const alt = adjacentSide[h.sourceHandle];
      if (alt && getUsage(edge.source, alt) < getUsage(edge.source, h.sourceHandle)) {
        incUsage(edge.source, alt);
        // Conceptually decrement old, but we just check relative counts
        h.sourceHandle = alt;
      }
    }

    // Check target congestion
    if (getUsage(edge.target, h.targetHandle) > 2) {
      const alt = adjacentSide[h.targetHandle];
      if (alt && getUsage(edge.target, alt) < getUsage(edge.target, h.targetHandle)) {
        incUsage(edge.target, alt);
        h.targetHandle = alt;
      }
    }
  }

  // Apply handles to edges
  return edges.map((edge, i) => ({
    ...edge,
    sourceHandle: edgeHandles[i].sourceHandle,
    targetHandle: edgeHandles[i].targetHandle,
    data: { ...edge.data, edgeType: edgeHandles[i].edgeType },
  }));
}

// ---------------------------------------------------------------------------
// Main Orchestrator (Phase 7)
// ---------------------------------------------------------------------------

export function getC4Layout(
  nodes: Node[],
  edges: Edge[],
  viewKind: ViewKind,
  scopeNodeId: string | null,
  viewLayout?: Record<string, WorkflowLayoutEntry>,
  options?: Partial<C4LayoutOptions>,
): { nodes: Node[]; edges: Edge[] } {
  if (nodes.length === 0) return { nodes, edges };

  // --- Pass 1: Partition ---
  const { excluded, scopeGroup, topLevel, insideNodes } = partitionNodes(nodes, scopeNodeId);
  const allLayoutable = [...topLevel, ...insideNodes, ...(scopeGroup ? [scopeGroup] : [])];

  if (allLayoutable.length === 0) return { nodes, edges };

  // --- Build abstract graph ---
  // Include excluded group children so layoutGroupChildren can find them in nodeMap
  const groupChildren = excluded.filter(n => n.type !== 'sticky-note');
  const { nodeMap, abstractEdges } = buildAbstractGraph([...allLayoutable, ...groupChildren], edges, viewLayout);

  // Mark scope group
  if (scopeGroup && nodeMap.has(scopeGroup.id)) {
    nodeMap.get(scopeGroup.id)!.isScopeGroup = true;
  }

  // Collect all positions (absolute for top-level, relative for inside nodes)
  const positionMap = new Map<string, { x: number; y: number }>();
  const sizeMap = new Map<string, { w: number; h: number }>();
  const parentMap = new Map<string, string | null>();

  // Initialize size and parent maps
  for (const node of nodes) {
    const an = nodeMap.get(node.id);
    if (an) {
      sizeMap.set(node.id, an.size);
    } else {
      const size = getNodeSize(node, viewLayout);
      sizeMap.set(node.id, size);
    }
    parentMap.set(node.id, getParentId(node));
  }

  let updatedScopeGroup = scopeGroup;

  if (!scopeNodeId) {
    // --- Context View ---
    const topLevelAbstract = topLevel.map(n => nodeMap.get(n.id)!).filter(Boolean);

    // Pass 2: Focal detection
    const focalId = detectFocalNode(topLevelAbstract, viewKind);

    // Pass 3: Zone assignment
    const zoneMap = assignZonesContext(topLevelAbstract, focalId, abstractEdges);

    // Pass 4: Context geometry
    const contextPositions = placeContextView(zoneMap, nodeMap);
    for (const [id, pos] of contextPositions) positionMap.set(id, pos);

    // Pass 6: Layout expanded group children
    for (const node of topLevel) {
      const an = nodeMap.get(node.id);
      if (an && an.isGroup && !an.isCollapsed) {
        const groupPositions = layoutGroupChildren(node.id, nodes, abstractEdges, nodeMap, viewLayout);
        for (const [id, pos] of groupPositions) positionMap.set(id, pos);
      }
    }
  } else {
    // --- Scoped View (app/component) ---
    const topLevelAbstract = topLevel.map(n => nodeMap.get(n.id)!).filter(Boolean);
    const insideAbstract = insideNodes.map(n => nodeMap.get(n.id)!).filter(Boolean);
    const insideIdSet = new Set(insideNodes.map(n => n.id));

    // Pass 3: Zone assignment for outside nodes
    const outsideZones = assignZonesScoped(topLevelAbstract, insideIdSet, abstractEdges);

    // Determine scope group size
    let scopeW = DEFAULT_SCOPE_W;
    let scopeH = DEFAULT_SCOPE_H;
    if (scopeGroup) {
      const sg = nodeMap.get(scopeGroup.id);
      if (sg) {
        scopeW = Math.max(DEFAULT_SCOPE_W, sg.size.w);
        scopeH = Math.max(DEFAULT_SCOPE_H, sg.size.h);
      }
    }

    // Pass 5: Place inside nodes (positions relative to scope group)
    const { positions: insidePositions, expandedW, expandedH } = placeInsideNodes(
      insideAbstract, outsideZones, new Map(), abstractEdges, scopeW, scopeH,
    );
    for (const [id, pos] of insidePositions) positionMap.set(id, pos);

    // Place scope group at canvas center
    const scopePos = { x: Math.round(-expandedW / 2), y: Math.round(-expandedH / 2) };
    if (scopeGroup) {
      positionMap.set(scopeGroup.id, scopePos);
      sizeMap.set(scopeGroup.id, { w: expandedW, h: expandedH });

      // Update scope group style if expanded
      if (expandedW > scopeW || expandedH > scopeH) {
        updatedScopeGroup = {
          ...scopeGroup,
          style: {
            ...scopeGroup.style,
            width: expandedW,
            height: expandedH,
          },
        };
      }
    }

    // Place outside nodes around scope group
    const outsideNodeMap = new Map(topLevelAbstract.map(n => [n.id, n]));
    const outsidePositions = placeOutsideNodes(outsideZones, outsideNodeMap, scopePos, expandedW, expandedH);
    for (const [id, pos] of outsidePositions) positionMap.set(id, pos);

    // Pass 6: Layout expanded group children (inside and outside scope)
    for (const node of [...topLevel, ...insideNodes]) {
      const an = nodeMap.get(node.id);
      if (an && an.isGroup && !an.isCollapsed) {
        const groupPositions = layoutGroupChildren(node.id, nodes, abstractEdges, nodeMap, viewLayout);
        for (const [id, pos] of groupPositions) positionMap.set(id, pos);
      }
    }
  }

  // --- Pass 7: Assign handles ---
  const smartEdges = assignSmartHandles(nodes, edges, positionMap, sizeMap, parentMap);

  // Build smart edge lookup
  const smartEdgeMap = new Map(smartEdges.map(e => [e.id, e]));

  // --- Build final node array ---
  const excludedIds = new Set(excluded.map(n => n.id));
  const finalNodes: Node[] = [];

  for (const node of nodes) {
    // Excluded nodes keep original position unless layoutGroupChildren placed them
    if (excludedIds.has(node.id)) {
      const pos = positionMap.get(node.id);
      if (pos) {
        finalNodes.push({ ...node, position: pos });
      } else {
        finalNodes.push(node);
      }
      continue;
    }

    // Updated scope group
    if (updatedScopeGroup && node.id === updatedScopeGroup.id) {
      const pos = positionMap.get(node.id);
      finalNodes.push({
        ...updatedScopeGroup,
        position: pos ?? updatedScopeGroup.position,
      });
      continue;
    }

    const pos = positionMap.get(node.id);
    if (pos) {
      finalNodes.push({ ...node, position: pos });
    } else {
      finalNodes.push(node);
    }
  }

  // Merge edges
  const finalEdges = edges.map(e => smartEdgeMap.get(e.id) ?? e);

  return { nodes: finalNodes, edges: finalEdges };
}
