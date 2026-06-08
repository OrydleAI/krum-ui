# C4 Zone-Based Auto-Layout

## Instructions

- **Worktree**: All implementation happens in `D:\KRUM\Krum-ui\.worktrees\diagram-agent-pro-max`. No files outside this worktree are touched.
- Add a checklist (`- [ ]`) below each phase to track progress.
- This plan may be edited and expanded during execution as implementation reveals new details.
- **Parallelism**: Execute independent phases in parallel. Phases with `Depends on: none` can run concurrently. Phases with explicit dependencies wait until those complete.
- **No blocked phases** — all work is self-contained within the worktree.
- High level plan is written to .c4-layout-high-level-plan.md for quick reference.

---

## Goal and Summary

Replace the current dagre-based `getC4Layout` (which produces flat tier layouts with uniformly top-connected edges) with a 7-pass zone-based algorithm that places persons at top, the focal system at center, external systems on sides, stores at bottom, and assigns edge handles based on final geometry. The algorithm must be C4 view-kind aware (context/app/component), handle scope groups, expanded/collapsed groups, sticky notes, disconnected nodes, and agent-generated edges with no handles.

**Target Outcomes:**

1. Context view: persons top, focal system center, external systems left/right, internal systems/stores bottom.
2. App/component view: outside nodes (persons, externals) positioned around scope group; inside children laid out within scope group bounds using edge-strip + center-pool placement.
3. All edges receive geometrically correct handle assignments (top/bottom/left/right) based on final node positions.
4. Agent-generated diagrams auto-layout on import via existing `archReloadToken → autoLayout()` path.
5. Manual auto-layout button continues to work (same `autoLayout` callback on imperative ref).
6. Existing non-C4 layout functions (`getLayoutedElements`, `getHierarchicalLayout`, `autoLayoutSubtree`) remain untouched.

---

## Scope and Non-Goals

### In Scope

1. New `c4Layout.ts` file containing the 7-pass zone-based algorithm.
2. Exporting shared helpers from `layout.ts` (`getParentId`, `resolveNodeDimensions`, `getNodeC4Type`).
3. Modifying `lockGroupChildrenPositions` to skip scope group children (new optional param).
4. Removing old dagre-based C4 code from `layout.ts` (`getC4Layout`, `assignSmartHandles`, tier constants).
5. Updating `WorkflowCanvas.tsx` imports and `autoLayout` callback to pass new params.
6. Smart handle assignment with congestion relief for high-degree nodes.

### Non-Goals

1. Changing `viewDerived.ts` — the existing `computeHandlesFromLayout` fallback is sufficient for render-time handle defaults.
2. Modifying the agent backend (`arch_operations.py`) — it will continue to emit edges without handles.
3. Adding new node types or changing node registry dimensions.
4. Animated layout transitions — positions update instantly as they do today.
5. Persisting layout handle assignments to the model — handles are set on React Flow edges only.

### Finalized Product Rules

1. **Context view focal detection**: The focal node is the highest-scoring internal non-person node by `degree × 3 + type_bonus(4)`. Ties broken by outDegree, then alphabetical ID.
2. **Scope group ownership**: In app/component views, the algorithm owns the positions of scope group children. `lockGroupChildrenPositions` must NOT revert them.
3. **Zone assignment thresholds**: Person → TOP always (app/component) or TOP if outRatio > 0.5 (context). External: outRatio > 0.65 → LEFT, < 0.35 → RIGHT, else BOTTOM. Internal non-person → BOTTOM.
4. **LEFT/RIGHT balancing**: While `|left.count - right.count| > 1`, move the lowest-degree node from the heavier side.
5. **Handle ratio thresholds**: ratio > 0.6 → horizontal handles, ratio < 0.4 → vertical handles, else diagonal quadrant.
6. **Scope group expansion**: Only expand (never shrink). Expand if children don't fit, keep existing size otherwise. Default scope group: 700×450.
7. **Force reassign all handles**: After layout moves nodes, all edges get new handles regardless of prior values.
8. **Disconnected nodes**: Placed in a horizontal row below all other content, centered on X=0 (context) or below scope group (app/component).
9. **Sticky notes**: Never moved by layout — excluded entirely, keep original position.
10. **Group children of non-scope groups**: Never moved by layout — `lockGroupChildrenPositions` preserves their relative positions.
11. **Edge strips inside scope group**: Inside nodes connected to exactly one outside zone are placed on the corresponding edge strip. Nodes connected to 0 or multiple zones go to center pool.
12. **`scope` field default**: When `node.data.scope` is undefined, treat as `'internal'`.

---

## File List with Intended Changes

### New Files

- `packages/archboard/src/utils/c4Layout.ts` — All 7 passes: partition, focal detection, zone assignment, context geometry, inside placement, recursive group sub-layout, handle assignment. Exports `getC4Layout` and `assignSmartHandles`.

### Modified Files

- `packages/archboard/src/utils/layout.ts`
  - Export `getParentId`, `resolveNodeDimensions`, `getNodeC4Type` (currently module-private).
  - Add optional `skipScopeNodeId` param to `lockGroupChildrenPositions`.
  - Delete `C4_TIER_MAP`, `DEFAULT_TIER`, `C4LayoutOptions`, `defaultC4Options`, `C4_FALLBACK_WIDTH`, `C4_FALLBACK_HEIGHT`, `getC4Layout` (lines 337–517), `assignSmartHandles` (lines 519–598).

- `packages/archboard/src/components/WorkflowCanvas/WorkflowCanvas.tsx`
  - Line 30: Change import to pull `getC4Layout` from `c4Layout` instead of `layout`.
  - Add `viewLayout` selector from model store.
  - Update `autoLayout` callback (line 891–933): pass `activeScopeNodeId`, `viewLayout` to `getC4Layout`; pass `activeScopeNodeId` to `lockGroupChildrenPositions`.

---

## Data and Store Changes Required

### New `getC4Layout` signature

```typescript
// c4Layout.ts
export interface C4LayoutOptions {
  rankSep: number;   // default 150
  nodeSep: number;   // default 100
}

export function getC4Layout(
  nodes: Node[],
  edges: Edge[],
  viewKind: ViewKind,
  scopeNodeId: string | null,
  viewLayout?: Record<string, WorkflowLayoutEntry>,
  options?: Partial<C4LayoutOptions>,
): { nodes: Node[]; edges: Edge[] }
```

### Modified `lockGroupChildrenPositions` signature

```typescript
// layout.ts
export function lockGroupChildrenPositions(
  originalNodes: Node[],
  layoutedNodes: Node[],
  skipScopeNodeId?: string | null,  // NEW — skip children of this group
): Node[]
```

### Internal types in `c4Layout.ts` (not exported)

```typescript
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
```

### New selector in WorkflowCanvas.tsx

```typescript
const viewLayout = useModelStore(
  (s) => s.views[s.activeViewId]?.layout ?? {}
);
```

---

## Implementation Guide (Phase-by-Phase)

### Phase 1: Prepare `layout.ts` exports and modify `lockGroupChildrenPositions`

**Depends on:** none
**File targets:** `packages/archboard/src/utils/layout.ts`

1. **Export `getParentId`** (line 12): Change `const getParentId =` to `export const getParentId =`.

2. **Export `resolveNodeDimensions`** (line 23): Change `function resolveNodeDimensions(` to `export function resolveNodeDimensions(`.

3. **Export `getNodeC4Type`** (line 61): Change `function getNodeC4Type(` to `export function getNodeC4Type(`.

4. **Modify `lockGroupChildrenPositions`** (line 71–92): Add optional third param `skipScopeNodeId?: string | null`. Inside the `.map` callback, after computing `parentId` and before checking `parent?.type === 'group'`, add:
   ```typescript
   // Layout owns scope group children — don't revert their positions
   if (skipScopeNodeId && parentId === skipScopeNodeId) return node;
   ```

5. **Delete old C4 code** — Remove lines 337–598 (everything from the `// C4-aware tiered layout` comment through the end of `assignSmartHandles`). This includes:
   - `C4_TIER_MAP`, `DEFAULT_TIER` (lines 344–349)
   - `C4LayoutOptions` interface, `defaultC4Options` (lines 351–359)
   - `C4_FALLBACK_WIDTH`, `C4_FALLBACK_HEIGHT` (lines 361–362)
   - `getC4Layout` function (lines 371–517)
   - `assignSmartHandles` function (lines 531–598)

**Checklist:**
- [ ] `getParentId` is exported
- [ ] `resolveNodeDimensions` is exported
- [ ] `getNodeC4Type` is exported
- [ ] `lockGroupChildrenPositions` accepts optional `skipScopeNodeId` and skips matching children
- [ ] Old `getC4Layout`, `assignSmartHandles`, tier constants are deleted
- [ ] Remaining functions (`getLayoutedElements`, `autoLayoutNodes`, `getHierarchicalLayout`, `autoLayoutSubtree`, `lockGroupChildrenPositions`) are intact
- [ ] File has no TypeScript errors (`npx tsc --noEmit` from archboard root)

---

### Phase 2: Create `c4Layout.ts` — Pass 1 (Partition + Abstract Graph)

**Depends on:** Phase 1 (needs exported helpers)
**File targets:** `packages/archboard/src/utils/c4Layout.ts`

1. **Create file** with imports:
   ```typescript
   import type { Node, Edge } from '@xyflow/react';
   import type { ViewKind, WorkflowLayoutEntry } from '../types/workflow';
   import { resolveNodeDimensions, getNodeC4Type, getParentId } from './layout';
   import { getNodeType } from './nodeRegistry';
   import type { CanonicalNodeType } from './nodeRegistry';
   import {
     GROUP_PADDING,
     GROUP_TOP_CLEARANCE,
     DEFAULT_GROUP_WIDTH,
     DEFAULT_GROUP_HEIGHT,
   } from '../constants/canvas';
   ```

2. **Add layout constants** at module level:
   ```typescript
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
   ```

3. **Add internal types**: `Zone`, `AbstractNode`, `AbstractEdge` (as defined in Data section above).

4. **Add `getNodeSize` helper**:
   - `measured` → collapsed-group → group (viewLayout/style/defaults) → registry lookup via `resolveNodeDimensions`.
   - Accepts optional `viewLayout` for group size resolution.

5. **Implement `partitionNodes` function**:
   ```typescript
   function partitionNodes(
     nodes: Node[],
     scopeNodeId: string | null,
   ): {
     excluded: Node[];
     scopeGroup: Node | null;
     topLevel: Node[];
     insideNodes: Node[];
   }
   ```
   - `excluded`: type === 'sticky-note' OR (has parentId AND parent is 'group' AND parentId !== scopeNodeId).
   - `scopeGroup`: node where `id === scopeNodeId`.
   - `insideNodes`: nodes where `getParentId(node) === scopeNodeId` (only when scopeNodeId is set).
   - `topLevel`: everything else (not excluded, not scopeGroup, not insideNode).

6. **Implement `buildAbstractGraph` function**:
   ```typescript
   function buildAbstractGraph(
     nodes: Node[],
     edges: Edge[],
     viewLayout?: Record<string, WorkflowLayoutEntry>,
   ): { nodeMap: Map<string, AbstractNode>; abstractEdges: AbstractEdge[] }
   ```
   - For each node: compute size, c4Type, scope (from `node.data.scope ?? 'internal'`), isGroup, isCollapsed, isScopeGroup.
   - For each edge between visible nodes: create AbstractEdge, increment degree/inDegree/outDegree on endpoints.

**Checklist:**
- [ ] `c4Layout.ts` created with all imports
- [ ] Layout constants defined
- [ ] `getNodeSize` works for all node types (measured, collapsed-group, group, registry)
- [ ] `partitionNodes` correctly separates excluded/scopeGroup/topLevel/insideNodes
- [ ] `buildAbstractGraph` computes degree counts correctly
- [ ] Scope defaults to `'internal'` when `node.data.scope` is undefined

---

### Phase 3: Create `c4Layout.ts` — Pass 2 (Focal Detection) + Pass 3 (Zone Assignment)

**Depends on:** Phase 2
**File targets:** `packages/archboard/src/utils/c4Layout.ts`

1. **Implement `detectFocalNode`**:
   ```typescript
   function detectFocalNode(
     topLevel: AbstractNode[],
     viewKind: ViewKind,
   ): string | null
   ```
   - Only runs when `scopeNodeId === null` (context view, or views without scope).
   - Filter candidates: `c4Type !== 'person'` AND `scope !== 'external'`.
   - Score: `degree × 3 + typeBonusForViewKind`.
     - context → system gets +4
     - app → container gets +4
     - component → component gets +4
   - Tiebreak: highest outDegree, then alphabetical ID.
   - If no candidates, return null (all-disconnected or person-only diagram).

2. **Implement `assignZonesContext`** (context view):
   ```typescript
   function assignZonesContext(
     topLevel: AbstractNode[],
     focalId: string | null,
     abstractEdges: AbstractEdge[],
   ): Map<string, Zone>
   ```
   - Focal → CENTER.
   - For each other node: compute `edgesToFocal` and `outRatio`.
   - No edges to focal → DISCONNECTED.
   - Person: outRatio > 0.5 → TOP, else LEFT/RIGHT.
   - External: outRatio > 0.65 → LEFT, < 0.35 → RIGHT, else BOTTOM.
   - Internal non-person: BOTTOM.
   - If no focal (null): all nodes → DISCONNECTED.
   - Run LEFT/RIGHT balance correction.

3. **Implement `assignZonesScoped`** (app/component view — outside nodes only):
   ```typescript
   function assignZonesScoped(
     outsideNodes: AbstractNode[],
     insideNodeIds: Set<string>,
     abstractEdges: AbstractEdge[],
   ): Map<string, Zone>
   ```
   - For each outside node: compute `insideConnections` and `outRatio`.
   - No inside connections → DISCONNECTED.
   - Person → TOP always.
   - External: same LEFT/RIGHT/BOTTOM thresholds.
   - Internal non-person: BOTTOM.
   - Run LEFT/RIGHT balance correction.

4. **Implement `balanceLeftRight` helper**:
   ```typescript
   function balanceLeftRight(
     zoneMap: Map<string, Zone>,
     nodeMap: Map<string, AbstractNode>,
   ): void  // mutates zoneMap
   ```
   - While `|leftCount - rightCount| > 1`: move lowest-degree node from heavier to lighter.

**Checklist:**
- [ ] Focal detection scores correctly for each view kind
- [ ] Tiebreaking works (outDegree then alphabetical)
- [ ] No focal when no qualifying candidates → all DISCONNECTED
- [ ] Zone thresholds match spec (0.5, 0.65, 0.35)
- [ ] Persons always TOP in scoped views
- [ ] LEFT/RIGHT balanced within 1 node of each other
- [ ] `scope === 'external'` correctly identified from AbstractNode

---

### Phase 4: Create `c4Layout.ts` — Pass 4 (Context View Geometry)

**Depends on:** Phase 3
**File targets:** `packages/archboard/src/utils/c4Layout.ts`

1. **Implement `placeContextView`**:
   ```typescript
   function placeContextView(
     zoneMap: Map<string, Zone>,
     nodeMap: Map<string, AbstractNode>,
   ): Map<string, { x: number; y: number }>
   ```
   - Place focal at `{ x: -(w/2), y: -(h/2) }` (canvas center = origin).
   - For TOP/BOTTOM zones: sort by degree descending, arrange as horizontal row centered on X=0.
     - TOP y: `-(focal.h/2) - V_GAP - maxNodeH`.
     - BOTTOM y: `(focal.h/2) + V_GAP`.
     - If > 4 nodes, wrap into 2 rows with V_GAP/2 between rows.
   - For LEFT/RIGHT zones: sort by degree descending, arrange as vertical column centered on Y=0.
     - LEFT x: `-(focal.w/2) - H_GAP - maxNodeW`.
     - RIGHT x: `(focal.w/2) + H_GAP`.
     - If > 4 nodes, wrap into 2 columns with H_GAP/2 between columns.
   - DISCONNECTED: horizontal row at `maxBottomY + DISCONNECTED_GAP`, centered on X=0.

2. **Edge case — no focal**: Place all nodes in a centered grid (3 columns). This handles diagrams with only persons or only disconnected nodes.

3. **Row/column placement helper**:
   ```typescript
   function placeInRow(
     nodeIds: string[],
     nodeMap: Map<string, AbstractNode>,
     centerX: number,
     y: number,
     gap: number,
     maxPerRow?: number,
   ): Map<string, { x: number; y: number }>
   ```
   Similar `placeInColumn` for vertical zones.

**Checklist:**
- [ ] Focal placed at canvas center
- [ ] TOP nodes centered above focal
- [ ] BOTTOM nodes centered below focal
- [ ] LEFT/RIGHT columns centered vertically
- [ ] Wrapping works for zones with > 4 nodes
- [ ] DISCONNECTED row placed below all content
- [ ] No-focal fallback produces a readable grid
- [ ] All positions are top-left corner (not center)

---

### Phase 5: Create `c4Layout.ts` — Pass 5 (Inside Node Placement for Scoped Views)

**Depends on:** Phase 3 (zone assignment for outside nodes)
**File targets:** `packages/archboard/src/utils/c4Layout.ts`

1. **Implement `placeInsideNodes`**:
   ```typescript
   function placeInsideNodes(
     insideNodes: AbstractNode[],
     outsideZones: Map<string, Zone>,
     outsidePositions: Map<string, { x: number; y: number }>,
     abstractEdges: AbstractEdge[],
     scopeW: number,
     scopeH: number,
   ): {
     positions: Map<string, { x: number; y: number }>;  // relative to scope group
     expandedW: number;
     expandedH: number;
   }
   ```

2. **Classify inside nodes** by external connection profile:
   - For each inside node, find edges to outside nodes.
   - `connectedOutsideZones` = set of zones of those outside nodes.
   - 0 external edges → CENTER_POOL.
   - Exactly 1 zone → EDGE_STRIP (TOP_STRIP, BOTTOM_STRIP, LEFT_STRIP, RIGHT_STRIP).
   - Multiple zones → CENTER_POOL.

3. **Lay out edge strips**:
   - TOP_STRIP: row at `y = innerTop + STRIP_INSET (20)`, sorted by outside node's x-coordinate.
   - BOTTOM_STRIP: row at `y = innerBottom - maxStripH - STRIP_INSET`.
   - LEFT_STRIP: column at `x = innerLeft + STRIP_INSET`, sorted by outside node's y-coordinate.
   - RIGHT_STRIP: column at `x = innerRight - maxStripW - STRIP_INSET`.
   - Gap between nodes in strips: `INSIDE_H_GAP (30)` / `INSIDE_V_GAP (30)`.

4. **Lay out center pool**:
   - Compute available area after subtracting strips.
   - `cols = max(1, round(sqrt(availableW / avgNodeW × count)))`.
   - Grid placement, each node centered in its cell.
   - Sort center pool by internal degree descending (most-connected nodes first → top-left).

5. **Check fit and expand**:
   - Compute `requiredW`, `requiredH` from strips + center grid + padding.
   - If larger than existing scope, expand. **Never shrink.**
   - If expanded, re-run strip and center layout with new bounds.

6. **Place outside nodes relative to final scope group**:
   ```typescript
   function placeOutsideNodes(
     outsideZones: Map<string, Zone>,
     outsideNodes: Map<string, AbstractNode>,
     scopePos: { x: number; y: number },
     scopeW: number,
     scopeH: number,
   ): Map<string, { x: number; y: number }>
   ```
   - TOP: row centered on `scopePos.x + scopeW/2`, y = `scopePos.y - V_GAP - maxNodeH`.
   - BOTTOM: y = `scopePos.y + scopeH + V_GAP`.
   - LEFT: column centered on `scopePos.y + scopeH/2`, x = `scopePos.x - H_GAP - maxNodeW`.
   - RIGHT: x = `scopePos.x + scopeW + H_GAP`.
   - DISCONNECTED: row below BOTTOM.

**Checklist:**
- [ ] Inside nodes classified correctly by external connection profile
- [ ] Edge strips placed at correct insets from scope group edges
- [ ] Strip nodes sorted by their outside connection's position coordinate
- [ ] Center pool grid fills remaining space
- [ ] Scope group expands when children don't fit
- [ ] Scope group never shrinks below existing size
- [ ] Outside nodes positioned around final scope group dimensions
- [ ] All inside positions are relative to scope group top-left
- [ ] All outside positions are absolute canvas coordinates

---

### Phase 6: Create `c4Layout.ts` — Pass 6 (Recursive Group Sub-Layout) + Pass 7 (Handle Assignment)

**Depends on:** Phase 5
**File targets:** `packages/archboard/src/utils/c4Layout.ts`

1. **Implement `layoutGroupChildren` (Pass 6)**:
   ```typescript
   function layoutGroupChildren(
     groupId: string,
     children: Node[],
     allEdges: AbstractEdge[],
     nodeMap: Map<string, AbstractNode>,
     viewLayout?: Record<string, WorkflowLayoutEntry>,
   ): Map<string, { x: number; y: number }>
   ```
   - Same logic as Pass 5 (strip + center pool) but within group bounds.
   - Process depth-first: deepest groups first so their sizes are known when outer groups compute.
   - For each child that is itself an expanded group → recurse.
   - This handles non-scope expanded groups on the context canvas or nested groups inside scope.

2. **Implement `resolveWorldCenter` (Pass 7 helper)**:
   ```typescript
   function resolveWorldCenter(
     nodeId: string,
     positionMap: Map<string, { x: number; y: number }>,
     sizeMap: Map<string, { w: number; h: number }>,
     parentMap: Map<string, string | null>,
   ): { x: number; y: number }
   ```
   - Top-left → center: `{ x: pos.x + w/2, y: pos.y + h/2 }`.
   - If node has parentId: pos is relative, add parent's absolute top-left recursively.

3. **Implement `assignSmartHandles` (Pass 7)**:
   ```typescript
   export function assignSmartHandles(
     nodes: Node[],
     edges: Edge[],
     positionMap: Map<string, { x: number; y: number }>,
     sizeMap: Map<string, { w: number; h: number }>,
     parentMap: Map<string, string | null>,
   ): Edge[]
   ```
   - For each edge: resolve world centers of source and target.
   - Compute `dx`, `dy`, `ratio = |dx| / (|dx| + |dy|)`.
   - ratio > 0.6 → horizontal: `right`/`left` or `left-source`/`right-target`.
   - ratio < 0.4 → vertical: `bottom`/`top` or `top-source`/`bottom-target`.
   - else → diagonal quadrant:
     - dx>0, dy>0 → source `right`, target `top`
     - dx>0, dy<0 → source `right`, target `bottom-target`
     - dx<0, dy>0 → source `left-source`, target `top`
     - dx<0, dy<0 → source `left-source`, target `bottom-target`
   - Set `data.edgeType` to `'TB'` or `'LR'` matching the primary axis.
   - **Congestion relief**: Track `handleUsage[nodeId][side]`. If > 2, try adjacent side for the lowest-degree edge on that handle.
   - All edges are force-reassigned (layout just moved everything).

4. **Handle ID mapping** (from `edgeHandles.ts`):
   | Direction | sourceHandle | targetHandle |
   |-----------|-------------|--------------|
   | source-top | `top-source` | — |
   | source-right | `right` | — |
   | source-bottom | `bottom` | — |
   | source-left | `left-source` | — |
   | target-top | — | `top` |
   | target-right | — | `right-target` |
   | target-bottom | — | `bottom-target` |
   | target-left | — | `left` |

**Checklist:**
- [ ] Non-scope groups get recursive sub-layout
- [ ] Depth-first processing (innermost groups first)
- [ ] `resolveWorldCenter` correctly accumulates parent offsets
- [ ] Handle assignment uses correct ratio thresholds (0.4, 0.6)
- [ ] Diagonal quadrant produces handles on the correct sides
- [ ] Handle IDs match `edgeHandles.ts` constants exactly
- [ ] Congestion relief redistributes when a handle has > 2 edges
- [ ] `data.edgeType` set on every edge

---

### Phase 7: Create `c4Layout.ts` — Main `getC4Layout` orchestrator

**Depends on:** Phases 2–6 (all passes implemented)
**File targets:** `packages/archboard/src/utils/c4Layout.ts`

1. **Implement the exported `getC4Layout` function** that orchestrates all passes:
   ```typescript
   export function getC4Layout(
     nodes: Node[],
     edges: Edge[],
     viewKind: ViewKind,
     scopeNodeId: string | null,
     viewLayout?: Record<string, WorkflowLayoutEntry>,
     options?: Partial<C4LayoutOptions>,
   ): { nodes: Node[]; edges: Edge[] }
   ```

2. **Orchestration flow**:
   ```
   1. Early return if nodes.length === 0
   2. partitionNodes → excluded, scopeGroup, topLevel, insideNodes
   3. buildAbstractGraph on non-excluded nodes
   4. If context view (no scopeNodeId):
        a. detectFocalNode
        b. assignZonesContext
        c. placeContextView → positionMap for topLevel
        d. layoutGroupChildren for any expanded groups in topLevel
   5. If scoped view (scopeNodeId exists):
        a. assignZonesScoped for outside nodes (topLevel)
        b. placeInsideNodes → insidePositions + expandedScopeSize
        c. placeOutsideNodes → outsidePositions
        d. Update scope group node style if expanded
        e. layoutGroupChildren for expanded groups inside/outside scope
   6. assignSmartHandles on all edges
   7. Build final node array:
        - Apply positionMap to topLevel and insideNodes
        - Keep excluded nodes unchanged (original position)
        - Update scope group style.width/height if expanded
   8. Return { nodes, edges }
   ```

3. **Also export `assignSmartHandles`** for external use (viewDerived.ts fallback already handles render-time, but keep it available).

4. **Re-export `C4LayoutOptions`** interface.

**Checklist:**
- [ ] `getC4Layout` handles context view (no scope) end-to-end
- [ ] `getC4Layout` handles app/component view (with scope) end-to-end
- [ ] Empty diagram returns unchanged
- [ ] Excluded nodes (sticky notes, group children) keep original positions
- [ ] Scope group style updated when expanded
- [ ] All edges have handles after return
- [ ] Function signature matches spec (6 params)

---

### Phase 8: Update `WorkflowCanvas.tsx`

**Depends on:** Phase 1, Phase 7
**File targets:** `packages/archboard/src/components/WorkflowCanvas/WorkflowCanvas.tsx`

1. **Update import** (line 30):
   ```diff
   - import { autoLayoutNodes, getHierarchicalLayout, getC4Layout, lockGroupChildrenPositions } from '../../utils/layout';
   + import { autoLayoutNodes, getHierarchicalLayout, lockGroupChildrenPositions } from '../../utils/layout';
   + import { getC4Layout } from '../../utils/c4Layout';
   ```

2. **Add `viewLayout` selector** after line 207 (`viewKind` selector):
   ```typescript
   const viewLayout = useModelStore(
     (s) => s.views[s.activeViewId]?.layout ?? {},
   );
   ```

3. **Update `autoLayout` callback** (lines 891–933):
   - Add `activeScopeNodeId` and `viewLayout` to `getC4Layout` call:
     ```typescript
     const { nodes: layoutedNodes, edges: layoutedEdges } = getC4Layout(
       nodesToLayout,
       relevantEdges,
       viewKind,
       activeScopeNodeId,    // NEW
       viewLayout,           // NEW
       { rankSep: 150, nodeSep: 100 },
     );
     ```
   - Pass `activeScopeNodeId` to `lockGroupChildrenPositions`:
     ```typescript
     const lockedNodes = lockGroupChildrenPositions(
       nodes, layoutedNodes, activeScopeNodeId,
     );
     ```
   - Add `activeScopeNodeId` and `viewLayout` to the dependency array:
     ```typescript
     }, [nodes, edges, viewKind, activeScopeNodeId, viewLayout, setStoreNodes, setStoreEdges, saveToHistory]);
     ```

**Checklist:**
- [ ] Import updated — `getC4Layout` from `c4Layout`, not `layout`
- [ ] `viewLayout` selector added
- [ ] `autoLayout` passes `activeScopeNodeId` and `viewLayout`
- [ ] `lockGroupChildrenPositions` receives `activeScopeNodeId`
- [ ] Dependency array includes new values
- [ ] No unused imports from `layout.ts`
- [ ] File has no TypeScript errors

---

### Phase 9: Build Verification

**Depends on:** All previous phases
**File targets:** none (verification only)

1. Run `npm run build` from `packages/archboard` to verify no TypeScript errors.
2. Run `npm run build` from repository root to verify full app builds.
3. Run `npm run test:unit` if any existing layout tests exist.

**Checklist:**
- [ ] `packages/archboard` builds with no errors
- [ ] Full app `npm run build` passes
- [ ] No regressions in existing tests

---

## Validation and Test Scenarios

### Context View

1. A diagram with 1 person + 1 system + edges: person placed above system, edge connects bottom→top.
2. A diagram with 2 persons + 1 system (focal): both persons in TOP zone, system at center.
3. A diagram with 1 person + 1 system + 2 external systems: externals placed LEFT/RIGHT, person TOP, system CENTER.
4. A diagram with 3 external systems on LEFT: balance correction moves 1 to RIGHT.
5. A diagram with no edges: all nodes in DISCONNECTED row.
6. A diagram with only persons: no focal detected, nodes arranged in grid.
7. A diagram with a sticky note: sticky note position unchanged after layout.

### App/Component View (Scoped)

8. Scope group with 3 containers + 1 store: containers in center pool, store in center pool (no external edges).
9. Scope group with containers connected to external person above: connected containers on TOP_STRIP, person positioned above scope group.
10. Scope group expands when 10+ nodes don't fit in 700×450.
11. Scope group does NOT shrink when only 1 child node exists.
12. Outside nodes positioned relative to final (potentially expanded) scope group bounds.
13. Disconnected outside nodes placed below scope group.

### Handle Assignment

14. Nodes vertically aligned: edge uses bottom→top handles.
15. Nodes horizontally aligned: edge uses right→left handles.
16. Diagonal placement (dx > 0, dy > 0): edge uses right→top handles.
17. High-degree node with 3+ edges on same handle: congestion relief moves one edge to adjacent side.

### Agent Integration

18. Agent writes nodes via `arch_operations.py` → `archReloadToken` fires → `autoLayout()` called → nodes positioned correctly with handles.
19. Manual click of auto-layout button produces same result as agent-triggered layout.

### Group Handling

20. Expanded non-scope group: children positions NOT changed by layout (lockGroupChildrenPositions preserves).
21. Collapsed group: treated as single COLLAPSED_GROUP_W × COLLAPSED_GROUP_H node in layout.
22. Scope group children: positions ARE set by layout (lockGroupChildrenPositions skips them).

---

## Rollback Strategy

1. **Revert `c4Layout.ts`**: Delete the file. No other code depends on it except `WorkflowCanvas.tsx` import.
2. **Revert `WorkflowCanvas.tsx`**: Restore line 30 import to pull `getC4Layout` from `layout`. Remove `viewLayout` selector. Revert `autoLayout` callback to not pass `activeScopeNodeId`/`viewLayout`. Remove `activeScopeNodeId` from `lockGroupChildrenPositions` call.
3. **Revert `layout.ts`**: Un-export the three helpers (remove `export` keyword). Remove `skipScopeNodeId` param from `lockGroupChildrenPositions`. Restore deleted C4 code (git checkout the file).
4. **All changes are in one worktree** — `git checkout -- packages/archboard/src/` reverts everything atomically.

---

## Assumptions and Defaults

1. **`node.data.scope` is the canonical source** for external/internal classification. When undefined, defaults to `'internal'`.
2. **`view.layout[scopeNodeId]` is the canonical source** for scope group dimensions. Falls back to 700×450 if missing.
3. **Agent-generated edges have no handles** (`source.handle` and `dest.handle` are both undefined in model). The algorithm assigns handles; `viewDerived.ts` provides a render-time fallback separately.
4. **`node.measured` may be unavailable** on first agent import (nodes not yet rendered). The algorithm falls back to registry preferred sizes, which are close enough for layout purposes. A 150ms delay in `arch-tab.tsx` mitigates this but is not guaranteed.
5. **Dagre is no longer needed** for C4 layout. It remains in the bundle for `getLayoutedElements` and `getHierarchicalLayout` (non-C4 fallbacks).
6. **Edge proxy system** (`data.isProxy`) is transparent to layout — proxy edges are already substituted in the React Flow edge array before `getC4Layout` receives them.
7. **`lockGroupChildrenPositions` is the only mechanism** that reverts group child positions. The new `skipScopeNodeId` param is sufficient to give layout ownership of scope children.
8. **View kind is always one of `'context' | 'app' | 'component'`** — the `?? 'context'` fallback in WorkflowCanvas is defensive only.
9. **The auto-layout button and agent-triggered layout use the same code path** (`autoLayout` callback → `getC4Layout`). No separate entry point needed.
10. **Handle congestion threshold of 2** is a starting heuristic. May need tuning based on real diagrams.
