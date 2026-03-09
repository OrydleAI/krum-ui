# UI Redesign Fixes — Implementation Plan
**Date:** 2026-03-08  
**Branch:** `ui-redesign`  
**Worktree:** `Krum-ui/.worktrees/ui-redesign`

---

## Goal

Fix 4 bugs and implement 6 enhancements in the archboard canvas introduced (or pre-existing) in the `ui-redesign` branch. All changes must be non-breaking given the highly intertwined archboard internals.

---

## Scope

### In scope
1. [Bug] Clicking any node (not just inside groups) doesn't select it — everything deselects. Groups select fine.
2. [Bug] Collapsed group shows no expand button; expand-all also broken — new dedicated `CollapsedGroupNode` type required
3. [Bug] Node drop-into-group ("attach") places node at wrong position
4. [Bug] Select All (Ctrl+A) does nothing — no visual selection appears
5. [Enhancement] Edge label z-index — should appear between groups and nodes
6. [Enhancement] Rename should be inline for nodes and groups (no modal dialog)
7. [Enhancement] Edges need their own context menu (Rename + Delete)
8. [Enhancement] "Add node" context menu placement rework
9. [Enhancement] Node display: label at center, technology[0] at top-left
10. [Enhancement] Toggle interactivity button — fix existing behavior (already exists but broken)

### Out of scope
- Refactoring stores, model layer, or viewDerived beyond what is required
- Changes to other canvas components (SidePanel, NodePalette, etc.) unless directly required
- Any LangGraph or backend changes

---

## Root Cause Summary & Fix Strategy

### Issue 1 — Node click deselects everything (any node, not just inside groups)

**Confirmed root cause (via `git diff master`):**

`closePanel()` in the worktree's `WorkflowCanvas.tsx` was extended to call:
```ts
reactFlowInstance.current?.setNodes((nds) => nds.map((n) => ({ ...n, selected: false })));
reactFlowInstance.current?.setEdges((eds) => eds.map((e) => ({ ...e, selected: false, ... })));
```
This is new vs master — master's `closePanel` only called `setPanelItemId(null)` and `setPanelItemType(null)`.

The cascade when clicking a node:
1. User clicks a node → RF selects it → `onSelectionChange({ nodes: [node], edges: [] })`
2. `handleSelectionChange`: `selectedNodes.length === 1` → calls `openPanel(node.id, 'node')`
3. `openPanel` calls `setIsPaletteOpen(false)` (a new addition in the worktree) — this can cause a re-render or blur side effect
4. OR: a parallel render path calls `closePanel()` (e.g. the first `onSelectionChange` before RF settles) — which calls `setNodes(deselect all)` → RF fires `onSelectionChange({ nodes: [], edges: [] })` → `handleSelectionChange` → `closePanel()` again
5. The deselect-all wipes the node's visual selection ring

**Why groups work:** Groups open through a different path — `handleNodeClick` in `WorkflowCanvas.tsx` only fires for groups (`if (!isGroup || isCollapsed) return`) and the group's `WorkflowNode` component has a capture-phase `stopImmediatePropagation` guard that prevents the click from reaching the RF pane. Regular nodes (`TerminalSystemNode`) have no such guard.

**The actual trigger for closePanel on node click:** `openPanel` calls `setIsPaletteOpen(false)`. If the palette toggle button (Plus button) had browser focus, this state update causes the button to re-render, triggering `blur` on it. In some React event-batching scenarios this blur event propagates to RF's pane, firing `onPaneClick` → `closePanel()` → deselects all nodes.

**Fix:**
- Remove `setIsPaletteOpen(false)` from `openPanel()` — it's overly aggressive. The palette should close only when a node/edge is explicitly interacted with, not every time the panel opens programmatically (e.g. from `handleSelectionChange`).
- Alternatively, guard the `reactFlowInstance.current?.setNodes(deselect all)` in `closePanel()` with a flag ref so it only fires on explicit user-initiated close (not as a side-effect of selection changes). Use a `userInitiatedCloseRef = useRef(false)` — set to `true` only when `closePanel` is called from pane click, side panel X button, or context-switch. The `handleSelectionChange` path never sets this flag, so the deselect doesn't fire.
- The minimal, safest fix: extract the "deselect all RF nodes/edges" logic out of `closePanel()` into a separate `clearRFSelection()` function, and only call it from the explicit user-dismiss paths (pane click X button, `closePanelInstant`, `handlePaneClick`) — NOT from `handleSelectionChange`'s close branches.

**Preferred fix (Option C — minimal, surgical):**
Add a parameter `opts?: { skipRFDeselect?: boolean }` to `closePanel` and `closePanelInstant`. Call `closePanel({ skipRFDeselect: true })` from all places inside `handleSelectionChange`. All other callers (pane click, panel X button) continue with full deselect.

Also remove `setIsPaletteOpen(false)` from `openPanel` — the palette already closes via its own `onTransitionEnd` / toggle logic, and forcing it closed on every openPanel call is what causes the focus-blur that triggers pane click.

**Files:**
- `WorkflowCanvas.tsx` — add `skipRFDeselect` param to `closePanel`/`closePanelInstant`; pass from `handleSelectionChange`; remove `setIsPaletteOpen(false)` from `openPanel`

---

### Issue 2 — Expand button missing after collapse; new `CollapsedGroupNode` type

**Context:** The current worktree uses a workaround: collapsed groups are emitted as `type: 'custom'` with `data.isCollapsed: true` + `data.originalType: 'group'` by `viewDerived.ts`. This makes `WorkflowNode.tsx` render a compact collapsed card — but has no expand button, and the double-click handler in `WorkflowCanvas.tsx` opens the palette instead of expanding. Expand-all is also broken for the same reason.

**New approach (per user direction):** Create a dedicated `CollapsedGroupNode` component analogous to `TerminalSystemNode`, registered as `type: 'collapsed-group'` in `nodeTypes.ts`. Update `viewDerived.ts` to emit `type: 'collapsed-group'` instead of `type: 'custom'` for collapsed groups.

**`CollapsedGroupNode` component spec (user decisions):**
- **Visual:** Compact dark card (dark bg `#161616`, `border: 1px solid #262626`, matching the redesign aesthetic), showing:
  - Group name (label) centered/prominent
  - Child count badge (e.g. `"4"` or `"4 nodes"`) always visible
  - Group color accent (top border strip using group's `data.color` or default)
- **Expand button:** Always visible (not just on hover)
- **Resizable:** Yes, uses `NodeResizer` (same as `TerminalSystemNode`)
- **Interactions:**
  - Always-visible expand button (click → calls `expandCollapsedNode(id)`)
  - Right-click context menu (Rename, Expand, Delete)
  - No double-click expand (double-click should be neutral or open rename)
- **Handles:** Full set of `MagneticHandle` entries (same as `TerminalSystemNode`) so edges still connect
- **State access:** `useWorkflowStore` for `expandCollapsedNode`, `updateNode`, `saveToHistory`

**Implementation steps:**
1. Create `CollapsedGroupNode.tsx` in `packages/archboard/src/components/WorkflowCanvas/`
   - Reference `TerminalSystemNode.tsx` for structure (NodeResizer, MagneticHandle, inline editing)
   - Props: `NodeProps` with `data: { label, color?, collapsedSize?, childCount?, originalGroupId? }`
   - Expand button: always-visible, calls `expandCollapsedNode(id)` from `useWorkflowStore`
   - `NodeResizer` for resize, `onResizeEnd` calls `saveToHistory`
   - Child count badge: reads `data.childCount` (must be populated by `viewDerived.ts`)
   - Context menu: right-click opens `'collapsed-group'` menu type in store
2. Register in `nodeTypes.ts`:
   ```ts
   'collapsed-group': CollapsedGroupNode,
   ```
3. Update `viewDerived.ts` collapsed-group derivation (lines 166–196):
   - Change emitted `type` from `'custom'` → `'collapsed-group'`
   - Add `data.childCount: number` (count of member node IDs for that group)
   - Remove `data.isCollapsed: true` and `data.originalType: 'group'` flags (no longer needed — the type itself is the discriminant)
4. Update `ContextMenu.tsx`: add `'collapsed-group'` menu branch (Rename, Expand, Delete)
5. Update `useContextMenuActions.ts`: `handleNodeContextMenu` emits `'collapsed-group'` menu when `node.type === 'collapsed-group'`
6. Update `workflowStore.ts` `menuType` union: add `'collapsed-group'`
7. Fix `expandAll` in `workflowStore.ts`: update the predicate from `n?.data?.isCollapsed === true` to `n.type === 'collapsed-group'` (or keep both for backward compat during transition)
8. In `WorkflowCanvas.tsx` `handleNodeDoubleClick`: no special case needed since `type: 'collapsed-group'` nodes won't match the palette-open path if we guard it properly (or just remove the dblclick-opens-palette behavior entirely since palette now opens only via Plus button per Issue 6)

**Files:**
- `CollapsedGroupNode.tsx` — new file
- `nodeTypes.ts` — register `'collapsed-group'`
- `viewDerived.ts` — emit `type: 'collapsed-group'` + `data.childCount`
- `ContextMenu.tsx` — `'collapsed-group'` menu branch
- `useContextMenuActions.ts` — emit `'collapsed-group'` menu type
- `workflowStore.ts` — add `'collapsed-group'` to `menuType` union; update `expandAll` predicate

---

### Issue 3 — Node attach places node at wrong position

**Root cause:** `attachNodeToGroup` in `nodeAttachment.ts` calls `getAbsolutePosition(node, state.nodes)`. `state.nodes` holds the **pre-drag Zustand snapshot** — the node's stored position before the drag started. The actual dropped position is on the RF instance but hasn't been written to the store when the NodeToolbar "Attach" button fires.

Attach flow:
1. User drags node over group → `handleNodeDragStop` detects overlap → sets `potentialAttachGroup` and `draggedNodeId`
2. User clicks NodeToolbar "Attach" → calls `attachNodeToGroup(draggedNodeId, potentialAttachGroup)`
3. `attachNodeToGroup` reads `state.nodes` → stale pre-drag position → wrong group-relative offset

**Fix:**
- In `handleNodeDragStop` in `WorkflowCanvas.tsx`, store the node's final drag-stop position in a `lastDragStopPositionRef = useRef<Record<string, XYPosition>>({})` keyed by node ID.
- In the NodeToolbar "Attach" click handler, before calling `attachNodeToGroup`, first sync the current position to the store:
  ```ts
  const pos = lastDragStopPositionRef.current[draggedNodeId];
  if (pos) updateNode(draggedNodeId, { position: pos });
  ```
  Then call `attachNodeToGroup`.

**Files:**
- `WorkflowCanvas.tsx` — add `lastDragStopPositionRef`, populate in `handleNodeDragStop`, use before `attachNodeToGroup` call

---

### Issue 4 — Select All (Ctrl+A) does nothing

**Root cause:** The `closePanel` cascade is the cause — same `closePanel()` deselect-all mechanism as Issue 1, but through a different path:

1. `useKeyboardShortcuts.ts` handles Ctrl+A → calls `setNodes(all selected)` on RF or store
2. RF fires `onSelectionChange` with all nodes selected
3. `handleSelectionChange` sees `selectedNodes.length > 1` → falls into the `else` branch → calls `closePanel()`
4. `closePanel()` calls `reactFlowInstance.current?.setNodes(nds => nds.map(n => ({ ...n, selected: false })))` → deselects everything immediately
5. User sees nothing (the selection flashes too fast or never renders)

**Why it does "nothing at all" (per user):** The RF `setNodes(deselect)` fires within the same microtask queue as the original `setNodes(select)`. React may batch these, effectively cancelling out — the render only sees the final deselected state, so no selection ring ever appears.

**Fix:** Same `skipRFDeselect` parameter added for Issue 1. In `handleSelectionChange`'s multiple-nodes branch (the `else` at line ~1382), call `closePanel({ skipRFDeselect: true })`. This closes the panel UI without wiping RF's selection state.

The Issue 1 and Issue 4 fixes are in the same function — **fix them together**.

**Files:**
- `WorkflowCanvas.tsx` — same change as Issue 1 (`skipRFDeselect` param + pass from multi-select branch)

---

### Issue 5 — Edge labels z-index

**Root cause:** `EdgeLabelRenderer` (React Flow built-in) renders labels in a portal with `z-index: 10000 !important` in RF's own CSS. Labels currently appear above everything. Requirement: above groups (z: 100) but below nodes (z: 2000).

**Fix:**
```css
/* reactflow-overrides.css */
.archboard-scope .react-flow__edgelabel-renderer {
  z-index: 200 !important;
}
```
`200` sits above groups (100) and sticky notes (1), but below regular nodes (2000).

**Files:**
- `reactflow-overrides.css`

---

### Issue 6 — Inline rename (no modal dialog)

**Root cause:** `'rename'` action in `useContextMenuActions.ts` calls `openRenameDialog(id)` → opens modal `RenameDialog`. Inline editing already exists in `WorkflowNode.tsx` (double-click on label → `startEditing()`) and `TerminalSystemNode.tsx` (same pattern). The context menu just doesn't use it.

`handleNodeDoubleClick` in `WorkflowCanvas.tsx` also opens the node palette — per user, this should be removed (palette opens only via Plus button).

**Fix:**
1. Add `pendingInlineEditNodeId: string | null` to `workflowStore.ts` with getter/setter/clearer actions.
2. In `useContextMenuActions.ts`, change `case 'rename'` to call `setPendingInlineEditNodeId(id)` instead of `openRenameDialog(id)`.
3. In `WorkflowNode.tsx`, add `useEffect`:
   ```ts
   useEffect(() => {
     if (pendingInlineEditNodeId === id) {
       startEditing();
       clearPendingInlineEditNodeId();
     }
   }, [pendingInlineEditNodeId]);
   ```
4. In `WorkflowCanvas.tsx`, remove `onNodeDoubleClick={handleNodeDoubleClick}` from `<ReactFlow>` (per user: palette opens only via Plus button, not pane double-click — this also removes `handlePaneDoubleClick` from `<ReactFlow>` or makes it a no-op). Keep `handleNodeDoubleClick` for potential future use but unwire it from RF.
5. `TerminalSystemNode.tsx` already has its own double-click inline editing — no changes needed there.
6. `CollapsedGroupNode` (Issue 2) should also subscribe to `pendingInlineEditNodeId`.

**Files:**
- `workflowStore.ts` — add `pendingInlineEditNodeId` state + `setPendingInlineEditNodeId` + `clearPendingInlineEditNodeId`
- `useContextMenuActions.ts` — change `'rename'` case
- `WorkflowNode.tsx` — subscribe to `pendingInlineEditNodeId`, call `startEditing()` in effect
- `WorkflowCanvas.tsx` — remove `onNodeDoubleClick` and `onPaneDoubleClick` props from `<ReactFlow>`
- `CollapsedGroupNode.tsx` — subscribe to `pendingInlineEditNodeId`

---

### Issue 7 — Edge context menu

**Root cause:** No `'edge'` menu branch in `ContextMenu.tsx`. `handleEdgeContextMenu` opens `'selection'` menu type. The `menuType` union in `workflowStore.ts` line 36 already includes `'edge'` — just unused.

**Fix:**
1. In `ContextMenu.tsx`, add `edgeMenuItems` array: `[{ action: 'rename', label: 'Rename' }, { action: 'delete', label: 'Delete' }]` and a `menuType === 'edge'` render branch.
2. In `useContextMenuActions.ts`, change `handleEdgeContextMenu` to call `openMenu('edge', position, edge.id)`.
3. In `WorkflowCanvas.tsx` `handleContextMenuAction`, handle `'rename'` for edge: call `setPendingEdgeLabelEditId(id)` (mechanism already exists). Handle `'delete'` for edge: call `handleEdgeDelete(id)`.

**Files:**
- `ContextMenu.tsx` — add edge menu items and `'edge'` render branch
- `useContextMenuActions.ts` — `handleEdgeContextMenu` opens `'edge'` type
- `WorkflowCanvas.tsx` — handle edge rename + delete in `handleContextMenuAction`

---

### Issue 8 — "Add node" context menu rework

**Root cause:** Node context menu (`nodeMenuItems` in `ContextMenu.tsx`) includes `add-node-here`. Requirement: remove it from node menu, add it to group-only menu where it adds a node INSIDE the group.

Groups currently open `'node'` menu type (undifferentiated from regular nodes via `handleNodeContextMenu`).

**Fix:**
1. Remove `add-node-here` from `nodeMenuItems` in `ContextMenu.tsx`.
2. Add `groupMenuItems` array including `add-node-here`, rename, collapse, color, delete.
3. Add `menuType === 'group'` render branch in `ContextMenu.tsx`.
4. In `useContextMenuActions.ts` `handleNodeContextMenu`: detect `node.type === 'group'` → open `'group'` menu type.
5. In `WorkflowCanvas.tsx` `handleContextMenuAction` for `'add-node-here'` when `menuType === 'group'`:
   - Open the node palette with a callback; on node creation, call `attachNodeToGroup(newNodeId, contextMenuTargetGroupId)` to place the node inside the group.
   - The palette callback flow: `handleNodeAdditionFromContextMenu` already adds a node at `contextMenuAddPosition`; after add, call `attachNodeToGroup`.
6. Add `'group'` to `menuType` union in `workflowStore.ts`.

**Files:**
- `ContextMenu.tsx` — new `groupMenuItems`, `'group'` render branch; remove `add-node-here` from node menu
- `useContextMenuActions.ts` — open `'group'` for group right-clicks; `'collapsed-group'` for collapsed group right-clicks
- `workflowStore.ts` — add `'group'` to `menuType` union (if not already present)
- `WorkflowCanvas.tsx` — handle `add-node-here` for group menu in `handleContextMenuAction`

---

### Issue 9 — Node label/technology display

**Root cause:** Regular nodes render label centered in `.nodeContent`. No top-left technology overlay exists.

`WorkflowNodeData` has `technologies?: string[]` (confirmed `workflow.ts:50`).

**Fix:**
1. In `WorkflowNode.tsx` regular node render (non-collapsed, non-group branch), add an absolutely-positioned tech badge:
   ```tsx
   {(data.technologies as string[] | undefined)?.[0] && (
     <span className={styles.nodeTechBadge}>
       {(data.technologies as string[])[0]}
     </span>
   )}
   ```
2. Add `.nodeTechBadge` to `WorkflowNode.module.css`:
   ```css
   .nodeTechBadge {
     position: absolute;
     top: 10px; /* clears the 4px C4 color ::before strip */
     left: 8px;
     font-size: 0.65rem;
     color: #737373;
     pointer-events: none;
     white-space: nowrap;
     overflow: hidden;
     text-overflow: ellipsis;
     max-width: calc(100% - 16px);
     z-index: 1;
   }
   ```
   Note: `.node` already has `position: relative` and `overflow: hidden`.

**Files:**
- `WorkflowNode.tsx` — add tech badge span in regular node render
- `WorkflowNode.module.css` — add `.nodeTechBadge` rule

---

### Issue 10 — Toggle interactivity button (existing, but broken)

**User clarification:** The toggle button already exists and does lock things. Current problem: **node palette and edge connections still working strangely in locked mode**. This is a fix/completion task, not a new feature.

**Scope of fix:** Ensure locked mode:
- Disables: node drag, canvas pan, canvas zoom, edge creation
- Keeps working: node/edge/group selection (click to open side panel), right-click context menu
- Hides: node palette Plus button, `add-node-here` and `add-sticky-note` in context menus
- Palette (`NodePalette` component): should be fully hidden/unmounted when locked (not just the toggle button)
- Edge connections: `connectOnClick` and drag-to-connect should be disabled in locked mode

**Fix:**
1. Find the existing `isInteractive` (or equivalent) state variable in `WorkflowCanvas.tsx`.
2. Ensure the `<ReactFlow>` component has:
   ```tsx
   nodesDraggable={isInteractive}
   edgesFocusable={isInteractive}
   nodesConnectable={isInteractive}     // disables edge creation
   panOnDrag={isInteractive ? [1, 2] : false}
   panOnScroll={isInteractive}
   zoomOnScroll={isInteractive}
   zoomOnPinch={isInteractive}
   zoomOnDoubleClick={isInteractive}
   elementsSelectable={true}             // ALWAYS true — selection must work
   ```
3. Gate the palette toggle button: `{isInteractive && !isPaletteOpen && isCanvasReady && <PlusButton />}`
4. Close and hide the palette panel when locked: `{isInteractive && mounted && isCanvasReady && <PalettePanel />}`
5. Pass `isInteractive` to `ContextMenu` (or read from store if promoted to store state). In `ContextMenu`, gate `add-node-here` and `add-sticky-note` items on `isInteractive`.

**Investigation needed before implementing:** Read the existing toggle button code in `WorkflowCanvas.tsx` to understand current state — specifically what `nodesConnectable` and `edgesFocusable` are currently set to. The weird edge-connection behavior in locked mode is likely because `nodesConnectable` is not being set to `false`.

**Files:**
- `WorkflowCanvas.tsx` — add `nodesConnectable={isInteractive}` (and any missing RF props); gate palette show/hide
- `ContextMenu.tsx` — accept `isInteractive` prop (or read from store), gate add-node/sticky items

---

## File List — Intended Changes

| File | Issues | Nature of Change |
|------|--------|-----------------|
| `WorkflowCanvas.tsx` | 1, 3, 4, 6, 7, 8, 10 | `skipRFDeselect` param on `closePanel`; remove `setIsPaletteOpen` from `openPanel`; lastDragStopPositionRef; skipRFDeselect for multi-select; remove dblclick handler; edge menu dispatch; group add-node; palette/interactivity gating |
| `CollapsedGroupNode.tsx` | 2 | New component — dedicated collapsed group node type |
| `nodeTypes.ts` | 2 | Register `'collapsed-group': CollapsedGroupNode` |
| `viewDerived.ts` | 2 | Emit `type: 'collapsed-group'` + `data.childCount` instead of `type: 'custom'` + flags |
| `WorkflowNode.tsx` | 6, 9 | Subscribe to `pendingInlineEditNodeId`; add tech badge span |
| `WorkflowNode.module.css` | 9 | Add `.nodeTechBadge` rule |
| `ContextMenu.tsx` | 7, 8, 10 | Add `'edge'` and `'group'` and `'collapsed-group'` menu branches; remove add-node from node menu; `isInteractive` gating |
| `useContextMenuActions.ts` | 7, 8 | Open `'edge'`/`'group'`/`'collapsed-group'` menu types |
| `workflowStore.ts` | 2, 6, 8 | Add `pendingInlineEditNodeId` + actions; add `'group'`, `'collapsed-group'` to menuType union; update `expandAll` predicate |
| `reactflow-overrides.css` | 5 | Edge label renderer z-index to 200 |

---

## Execution Order

Fix in this order to minimise conflicts:

1. **Issue 5** — CSS only, zero risk. Do first.
2. **Issues 1 + 4** — Same `closePanel` fix. Do together (`skipRFDeselect` param + `handleSelectionChange` changes + remove `setIsPaletteOpen` from `openPanel`).
3. **Issue 9** — CSS + WorkflowNode only. No interaction with other issues.
4. **Issue 3** — Fix attach position. Standalone canvas/ref change.
5. **Issue 6** — Inline rename. Touches store + canvas + node. Test after Issues 1+4 stable.
6. **Issue 2** — New `CollapsedGroupNode`. Depends on Issue 6 being complete (shares `pendingInlineEditNodeId`). Large change — do after all simpler fixes.
7. **Issue 7** — Edge context menu. Standalone new feature.
8. **Issue 8** — Add-node rework. Depends on Issue 7 (shares context menu refactor).
9. **Issue 10** — Fix interactivity toggle. Read existing code first, then patch missing RF props.

---

## Validation Scenarios

| # | Test |
|---|------|
| 1 | Click any node on empty canvas → node shows selection ring, side panel opens. Click a different node → first deselects, new one selects. Works for both inside and outside groups. |
| 2 | Collapse a group → see a `CollapsedGroupNode` card with label, child count badge, always-visible expand button. Click expand button → group expands. Right-click → context menu with Rename/Expand/Delete. Resize handles work. Expand All in toolbar expands all collapsed groups. |
| 3 | Drag a node over a group → drop → click Attach in toolbar → node appears inside group at correct visual position |
| 4 | Ctrl+A → all nodes get selection rings (panel closes — acceptable). Selection rings remain visible until pane click. |
| 5 | Draw an edge with a label → edge label renders above group backgrounds but below node cards |
| 6 | Right-click a node → Rename → inline text editor activates in the node (no modal). Enter to commit, Escape to cancel. Double-clicking canvas background does NOT open palette. |
| 7 | Right-click an edge → context menu shows Rename and Delete. Rename activates inline edge label editing. Delete removes the edge. |
| 8 | Right-click a node → "Add node" NOT in menu. Right-click a group → "Add node" IS in menu → palette opens → pick type → new node appears inside the group at correct position. |
| 9 | Node card with `technologies: ["React"]` shows "React" at top-left, name centered. Node without technologies shows no top-left badge. |
| 10 | Click lock button → nodes still selectable (click opens side panel), but cannot be dragged. Canvas cannot pan or zoom. Palette Plus button hidden. Palette panel hidden. `add-node-here` and `add-sticky-note` absent from all context menus. Edge connections (drag to connect) disabled. |

---

## Rollback Strategy

All changes are contained in the `ui-redesign` worktree branch — no model layer or API changes.

- **Issues 1 + 4**: Revert `WorkflowCanvas.tsx` `closePanel` signature and `handleSelectionChange` multi-select branch, and re-add `setIsPaletteOpen(false)` to `openPanel`.
- **Issue 2**: Delete `CollapsedGroupNode.tsx`; revert `nodeTypes.ts`, `viewDerived.ts`, `workflowStore.ts` union.
- **Issue 3**: Remove `lastDragStopPositionRef` from `WorkflowCanvas.tsx`.
- **Issue 5**: Remove one CSS rule from `reactflow-overrides.css`.
- **Issue 6**: Revert `workflowStore.ts` (remove `pendingInlineEditNodeId`), `useContextMenuActions.ts` (restore `openRenameDialog`), `WorkflowNode.tsx` (remove effect), `WorkflowCanvas.tsx` (restore `onNodeDoubleClick`).
- **Issue 7**: Revert `ContextMenu.tsx` edge branch, `useContextMenuActions.ts`, `WorkflowCanvas.tsx` edge action handlers.
- **Issue 8**: Revert `ContextMenu.tsx` group branch and node menu items.
- **Issue 9**: Remove `.nodeTechBadge` CSS + span from `WorkflowNode.tsx`.
- **Issue 10**: Revert `WorkflowCanvas.tsx` RF prop changes and palette gating.

---

## Implementation Checklist

- [ ] Issue 5 — CSS: edge label z-index override in `reactflow-overrides.css`
- [ ] Issues 1+4 — `closePanel` `skipRFDeselect` param; remove `setIsPaletteOpen(false)` from `openPanel`; pass `skipRFDeselect: true` from all `handleSelectionChange` close paths
- [ ] Issue 9 — `.nodeTechBadge` CSS + tech badge span in `WorkflowNode.tsx` regular node render
- [ ] Issue 3 — `lastDragStopPositionRef` in `WorkflowCanvas.tsx`; sync position before `attachNodeToGroup`
- [ ] Issue 6 — `pendingInlineEditNodeId` in store + wire in `useContextMenuActions` + subscribe in `WorkflowNode.tsx` + remove `onNodeDoubleClick`/`onPaneDoubleClick` from `<ReactFlow>`
- [ ] Issue 2 — Create `CollapsedGroupNode.tsx`; register in `nodeTypes.ts`; update `viewDerived.ts` + `workflowStore.ts` `expandAll` predicate + `menuType` union; add context menu branch
- [ ] Issue 7 — Edge context menu: `'edge'` branch in `ContextMenu.tsx` + `useContextMenuActions.ts` change + `WorkflowCanvas.tsx` action handlers
- [ ] Issue 8 — Group context menu: `'group'` branch in `ContextMenu.tsx`; remove add-node from node menu; group add-node inserts inside group
- [ ] Issue 10 — Investigate existing toggle code; add `nodesConnectable={isInteractive}`; gate palette show/hide; pass `isInteractive` to `ContextMenu`
