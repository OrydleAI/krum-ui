# C4 Auto-Layout Algorithm — Final Revised Design

## What Actually Exists vs What the Algorithm Controls

```
GIVEN (read-only inputs):
  view.kind                    → 'context' | 'app' | 'component'
  view.scopeNodeId             → ID of the scope group node (may be undefined)
  view.layout[id]              → { x, y, width?, height? } per node
  nodes: Node[]                → already-derived React Flow nodes (visible only)
  edges: Edge[]                → already-derived, proxy edges already substituted

ALGORITHM SETS:
  node.position                → { x, y } absolute for top-level, relative for children
  node.style.width/height      → for scope group if expansion needed
  edge.sourceHandle            → 'top' | 'bottom' | 'left' | 'right'
  edge.targetHandle            → same
  edge.data.edgeType           → 'TB' | 'LR'

NEVER TOUCHED BY ALGORITHM:
  Positions of children inside groups (lockGroupChildrenPositions handles that after)
  node.data.* fields
  Edge endpoints (source/target IDs)
```

---

## Pre-Pass — Partition

```
EXCLUDED from layout entirely:
  - type === 'sticky-note'
  - node has parentId AND parent.type === 'group'  ← lockGroupChildrenPositions owns these

SCOPE GROUP (app/component views only):
  - node where node.data.isScopeGroup === true
  - OR node.id === view.scopeNodeId
  - This node is NOT positioned by layout (it's the canvas)
  - Read its current size: existingW = view.layout[scopeNodeId]?.width  ?? 700
                           existingH = view.layout[scopeNodeId]?.height ?? 450

TOP-LEVEL NODES (context view, or nodes outside scope group in app/component):
  - no parentId, not the scope group, not excluded

INSIDE NODES (app/component views):
  - parentId === scopeNodeId
  - BUT because lockGroupChildrenPositions will override their positions anyway...
  - Wait — see critical note below
```

### Critical Clarification on Inside Nodes

`lockGroupChildrenPositions` runs **after** `getC4Layout` and overwrites any position changes for group children back to their original values. This means **if we want to actually reposition children inside the scope group, we cannot use the current lockGroupChildrenPositions behavior for scope group children.**

Two options:
- **Option A:** Layout sets children positions, and `lockGroupChildrenPositions` is modified to skip scope group children (only lock non-scope group children)
- **Option B:** Layout only positions top-level nodes, scope group children are a separate pass

**Recommend Option A** — pass a flag or the scopeNodeId into `lockGroupChildrenPositions` so it skips children whose `parentId === scopeNodeId`. The agent will need to make this small change.

---

## Node Sizing Helper

Used throughout — one consistent function:

```
getNodeSize(node):
  if node.measured?.width  → use node.measured (DOM truth)
  elif node.type === 'collapsed-group' → { w: 200, h: 80 }
  elif node.type === 'group':
    w = view.layout[node.id]?.width  ?? 300
    h = view.layout[node.id]?.height ?? 200
  else:
    lookup by node.data.c4Type:
      system    → 360 × 220
      person    → 220 × 120
      container → 280 × 160
      component → 220 × 120
      store     → 280 × 160
      default   → 220 × 120
```

---

## Pass 1 — Abstract Graph

Build once, used by all passes.

```
AbstractNode {
  id: string
  size: { w, h }           ← from getNodeSize
  c4Type: string | null    ← null for groups
  isGroup: boolean         ← type === 'group' or 'collapsed-group'
  isCollapsed: boolean     ← type === 'collapsed-group'
  isScopeGroup: boolean
  scope: 'external' | 'internal'   ← default 'internal' if undefined
  degree: number           ← total edge count (both directions)
  inDegree: number
  outDegree: number
}

AbstractEdge {
  id: string
  source: string           ← original source ID
  target: string           ← original target ID
  isProxy: boolean         ← data.isProxy
}
```

Degree counts use the **original edge endpoints** — don't use proxy-substituted IDs for degree, since that would inflate collapsed group degree artificially. Use `isProxy` flag to detect and attribute the degree to the real child if needed, but for layout purposes raw degree on visible nodes is fine.

---

## Pass 2 — Focal Node Detection (Context View Only)

```
candidates = topLevelNodes.filter(n => n.c4Type !== 'person' && n.scope !== 'external')

score(n) =
  n.degree × 3
  + (n.c4Type === 'system' && view.kind === 'context'   ? 4 : 0)
  + (n.c4Type === 'container' && view.kind === 'app'    ? 4 : 0)
  + (n.c4Type === 'component' && view.kind === 'component' ? 4 : 0)

focal = candidates with highest score
        if tie: pick the one with highest outDegree
        if still tie: pick first alphabetically (deterministic)
```

In app/component views: **no focal detection runs.** The scope group is the implicit center and is not positioned.

---

## Pass 3 — Zone Assignment

### Context View

Five zones: `CENTER`, `TOP`, `BOTTOM`, `LEFT`, `RIGHT`, plus `DISCONNECTED`.

```
focal → CENTER

for each remaining topLevelNode:

  edgesToFocal = edges where one end is this node and other end is focal
  
  if edgesToFocal.length === 0:
    → DISCONNECTED
    continue

  outRatio = outEdgesToFocal / edgesToFocal.length
  
  // Persons
  if c4Type === 'person':
    outRatio > 0.5 → TOP        (person initiates → system)
    else           → LEFT/RIGHT  (person receives or bidirectional)

  // External systems
  if scope === 'external':
    outRatio > 0.65 → LEFT      (feeds into system)
    outRatio < 0.35 → RIGHT     (receives from system)
    else            → BOTTOM    (bidirectional, downstream)

  // Internal systems (siblings, rare in context view)
  if scope === 'internal':
    → BOTTOM

  // Collapsed groups
  if isCollapsed:
    treat as external if scope === 'external', else internal rules

LEFT/RIGHT balance correction:
  while |leftNodes.length - rightNodes.length| > 1:
    move lowest-degree node from heavier side to lighter side
    (never move a node that would change outRatio bucket significantly)
```

### App / Component View — Outside Nodes Only

Inside nodes (scope group children) skip zone assignment — they use Pass 4's internal placement. Outside nodes (persons, external systems) use:

```
for each outsideNode:

  insideConnections = edges between this node and any insideNode
  
  if insideConnections.length === 0:
    → DISCONNECTED
    continue

  outRatio = outEdgesToInside / insideConnections.length

  if c4Type === 'person':
    → TOP  (always, persons initiate)

  if scope === 'external':
    outRatio > 0.65 → LEFT
    outRatio < 0.35 → RIGHT
    else            → BOTTOM

LEFT/RIGHT balance correction: same as context view
```

---

## Pass 4 — Geometry: Context View Top-Level Placement

All positions are absolute canvas coordinates. Canvas origin (0,0) is the focal node's center.

### Step 1 — Place focal

```
focal.position = {
  x: -(focal.size.w / 2),
  y: -(focal.size.h / 2)
}
```

### Step 2 — Zone slot grids

For each zone, sort nodes by degree descending (most connected = innermost slot).

```
HORIZONTAL ZONES (TOP, BOTTOM):
  totalW = sum(node.size.w) + (count-1) × H_GAP     [H_GAP = 40]
  startX = -(totalW / 2)
  for each node in zone (left to right):
    node.x = startX + cumulativeWidth + node.size.w/2  → convert to top-left
    node.y = zoneY - node.size.h/2                     → convert to top-left
    startX advances

  zoneY for TOP    = -(focal.size.h/2) - V_GAP - maxNodeH_in_TOP/2   [V_GAP = 80]
  zoneY for BOTTOM = +(focal.size.h/2) + V_GAP + maxNodeH_in_BOTTOM/2

VERTICAL ZONES (LEFT, RIGHT):
  totalH = sum(node.size.h) + (count-1) × V_GAP
  startY = -(totalH / 2)
  for each node in zone (top to bottom):
    node.y = startY + cumulativeHeight + node.size.h/2
    node.x = zoneX - node.size.w/2

  zoneX for LEFT  = -(focal.size.w/2) - H_GAP - maxNodeW_in_LEFT/2
  zoneX for RIGHT = +(focal.size.w/2) + H_GAP + maxNodeW_in_RIGHT/2
```

If zone has > 4 nodes, wrap into 2 rows (TOP/BOTTOM) or 2 columns (LEFT/RIGHT), keeping the center-alignment.

### Step 3 — Disconnected overflow row

```
disconnectedY = bottommost occupied Y + DISCONNECTED_GAP   [DISCONNECTED_GAP = 120]
arrange disconnected nodes in horizontal row, centered on X=0
```

---

## Pass 5 — Geometry: App/Component Inside Node Placement

This runs on `insideNodes` (children of scope group). Output is **relative to scope group top-left**.

### Step 1 — Read existing scope group bounds

```
scopeW = existingW   (700 default)
scopeH = existingH   (450 default)
innerLeft   = GROUP_PADDING          (25)
innerTop    = GROUP_PADDING + GROUP_TOP_CLEARANCE   (45)
innerRight  = scopeW - GROUP_PADDING
innerBottom = scopeH - GROUP_PADDING
availableW  = innerRight - innerLeft
availableH  = innerBottom - innerTop
```

### Step 2 — Classify inside nodes by external connection profile

```
for each insideNode:
  externalEdges = edges where one end is insideNode, other end is outsideNode (not inside scope)
  
  connectedOutsideZones = set of zones of those outside nodes (TOP/BOTTOM/LEFT/RIGHT)
  
  if externalEdges.length === 0:
    → CENTER_POOL
  elif connectedOutsideZones has exactly one zone:
    → EDGE_STRIP for that zone
  else:
    → CENTER_POOL  (connected to multiple outside zones, don't force one side)
```

### Step 3 — Lay out edge strips

```
TOP_STRIP    → row at y = innerTop + STRIP_INSET (20)
BOTTOM_STRIP → row at y = innerBottom - maxStripH - STRIP_INSET
LEFT_STRIP   → column at x = innerLeft + STRIP_INSET
RIGHT_STRIP  → column at x = innerRight - maxStripW - STRIP_INSET

Within each strip, sort nodes by their outside connection's position
(e.g. TOP_STRIP nodes sorted by x-coord of their outside connection → aligns edges naturally)

Place as row/column with H_GAP=30 or V_GAP=30 between nodes
```

### Step 4 — Lay out CENTER_POOL

```
usedTop    = TOP_STRIP height + innerTop + STRIP_INSET + STRIP_GAP (20)
usedBottom = BOTTOM_STRIP height
usedLeft   = LEFT_STRIP width + innerLeft + STRIP_INSET + STRIP_GAP
usedRight  = RIGHT_STRIP width

centerAvailW = availableW - usedLeft - usedRight
centerAvailH = availableH - usedTop  - usedBottom

Sort CENTER_POOL nodes by internal degree descending

cols = max(1, round(sqrt(centerAvailW / AVG_NODE_W × centerPoolCount)))
rows = ceil(centerPoolCount / cols)

cellW = centerAvailW / cols
cellH = centerAvailH / rows

place each node in grid cell, centered within cell
```

### Step 5 — Check if children fit; expand scope group if not

```
requiredW = LEFT_STRIP_W + centerGridW + RIGHT_STRIP_W + GROUP_PADDING×2
requiredH = TOP_STRIP_H  + centerGridH + BOTTOM_STRIP_H + GROUP_PADDING×2 + GROUP_TOP_CLEARANCE

if requiredW > existingW OR requiredH > existingH:
  newW = max(existingW, requiredW)
  newH = max(existingH, requiredH)
  update scope group node: style.width = newW, style.height = newH
  re-run Steps 3-4 with new bounds
else:
  keep existingW/existingH unchanged
```

### Step 6 — Place outside nodes relative to scope group

Now scope group final size is known. Place outside nodes in absolute coords:

```
scopeGroup absolute position = view.layout[scopeNodeId] ?? { x: 0, y: 0 }
scopeCenterX = scopeGroup.x + scopeW/2
scopeCenterY = scopeGroup.y + scopeH/2

TOP outside nodes:
  row centered on scopeCenterX
  y = scopeGroup.y - V_GAP - maxOutsideNodeH

BOTTOM outside nodes:
  y = scopeGroup.y + scopeH + V_GAP

LEFT outside nodes:
  column centered on scopeCenterY
  x = scopeGroup.x - H_GAP - maxOutsideNodeW

RIGHT outside nodes:
  x = scopeGroup.x + scopeW + H_GAP
```

---

## Pass 6 — Non-Scope Expanded Group Sub-Layout (Recursive)

For every expanded group that is NOT the scope group (regular groups on canvas or inside scope):

```
function layoutGroupChildren(group, children, allEdges):

  groupW = view.layout[group.id]?.width  ?? 300
  groupH = view.layout[group.id]?.height ?? 200

  externalEdges = allEdges.filter(e =>
    one endpoint is in children AND other endpoint is NOT in children
  )

  classify children by external connection profile (same logic as Pass 5 Step 2)
  lay out edge strips + center pool within group bounds (same logic as Pass 5 Steps 3-4)
  check fit and expand group if needed (same logic as Pass 5 Step 5)

  output: relative positions for each child

  for each child that is itself an expanded group:
    grandchildren = nodes with parentId === child.id
    recurse: layoutGroupChildren(child, grandchildren, allEdges)
```

Recursion is depth-first. Process deepest groups first so their sizes are known when outer groups compute their layouts.

---

## Pass 7 — Handle Assignment

Runs last, after all positions are final including recursive group children.

```
function resolveWorldCenter(nodeId, allNodes, layoutResult):
  node = allNodes[nodeId]
  pos  = layoutResult[nodeId].position   ← top-left
  size = getNodeSize(node)
  center = { x: pos.x + size.w/2, y: pos.y + size.h/2 }

  if node.parentId:
    parentCenter = resolveWorldCenter(node.parentId, ...)
    parentTopLeft = layoutResult[node.parentId].position
    // pos is relative → add parent top-left to get absolute
    center.x = parentTopLeft.x + pos.x + size.w/2
    center.y = parentTopLeft.y + pos.y + size.h/2
    // recurse if parent also has a parent
    if parent.parentId:
      offset = resolveWorldCenter(node.parentId) - parentTopLeft
      center.x += offset.x
      center.y += offset.y

  return center

for each edge:
  sc = resolveWorldCenter(edge.source)
  tc = resolveWorldCenter(edge.target)

  dx = tc.x - sc.x
  dy = tc.y - sc.y
  absDx = |dx|, absDy = |dy|
  ratio = absDx / (absDx + absDy)   ← 0=pure vertical, 1=pure horizontal

  if ratio > 0.6:                    ← horizontal dominant
    sourceHandle = dx > 0 ? 'right' : 'left'
    targetHandle = dx > 0 ? 'left'  : 'right'
    edgeType = 'LR'

  elif ratio < 0.4:                  ← vertical dominant
    sourceHandle = dy > 0 ? 'bottom' : 'top'
    targetHandle = dy > 0 ? 'top'    : 'bottom'
    edgeType = 'TB'

  else:                              ← diagonal: use quadrant
    dx>0 dy>0 → source:'right', target:'top',    LR
    dx>0 dy<0 → source:'right', target:'bottom', LR
    dx<0 dy>0 → source:'left',  target:'top',    LR
    dx<0 dy<0 → source:'left',  target:'bottom', LR

  // Congestion relief
  handleUsage[nodeId][side]++
  if handleUsage[nodeId][side] > 2:
    try adjacent side for lowest-degree edge on that handle
```

---

## Output Contract

```
getC4Layout returns {
  nodes: Node[]   ← position updated on all layouted nodes
                    style.width/height updated on scope group if expanded
  edges: Edge[]   ← sourceHandle, targetHandle, data.edgeType set on all edges
}

lockGroupChildrenPositions (modified):
  skip nodes where parentId === view.scopeNodeId  ← algorithm owns those
  still lock children of all other groups          ← unchanged behavior
```
