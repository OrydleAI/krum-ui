# Archboard — View System Implementation

This document describes the implemented view system for `@krum/archboard`, covering the C4 hierarchy, view modes, resolver pipeline, drill navigation, scope groups, and configuration contract.

---

## Product Rules and Hierarchy

### C4 Level Mapping

| View Kind   | Allowed Node Types       | Parent            |
|-------------|--------------------------|-------------------|
| `context`   | `system`, `person`       | root (no parent)  |
| `app`       | `container`, `store`     | child of `system` |
| `component` | `component`              | child of `container` or `store` |

- **Context view** is the default root view for all projects.
- **Drill path**: Context → App → Component (node-driven, single child per node in v1).
- **Group nodes** (`type === 'group'`) are structural wrappers — they appear in any view where at least one C4 child node is visible. They are never drillable.
- **Actor nodes** (`c4Type === 'person'`) are permanently non-drillable.

---

## View Modes

Views support three membership modes controlled by a **project-wide** config setting (`config.defaultMode`):

| Mode      | Behavior                                                                 |
|-----------|--------------------------------------------------------------------------|
| `derived` | Nodes resolved automatically by kind + ancestry traversal from scope    |
| `manual`  | Nodes listed explicitly in `membership.nodeIds`                         |
| `mixed`   | Derived base set + manual node additions                                 |

**v1 default**: `derived`. The mode is project-wide — individual views do not have their own mode switch.

### Derived Traversal Rule

For scoped derived views, ancestry resolution uses `parentId` chains only (not edges):
- **App view**: includes nodes of type `container`/`store` whose ancestor chain contains `view.scopeNodeId`.
- **Component view**: includes nodes of type `component` whose ancestor chain contains `view.scopeNodeId`.

Groups are re-included after C4 resolution via fixpoint iteration: a group appears if at least one of its descendants (direct or indirect) is in the resolved C4 node set.

---

## Override Semantics

Derived and mixed views support `membership.overrides`:

```ts
overrides?: {
  addNodeIds?: string[];   // Force-include these node IDs (applied after excludes)
  removeNodeIds?: string[]; // Force-exclude these node IDs (final authority)
}
```

### Resolver Precedence (strict order)

1. Build base set (by mode).
2. Apply `exclude.nodeIds` / `exclude.tagIds` / `exclude.externals`.
3. Apply `overrides.addNodeIds`.
4. Apply `overrides.removeNodeIds` ← **final authority, overrides everything**.
5. Re-include groups for visible C4 children (fixpoint).
6. **Unconditionally add `scopeNodeId`** if `view.layout[scopeNodeId]` exists — this passthrough runs last and cannot be overridden by `removeNodeIds`. Removing the scope group removes its layout entry, not the model node.

---

## Scope Groups

Every newly-created child view automatically opens with a **scope group** — a special group node that represents the parent (scope) node rendered differently inside the child view.

### Key Properties

- **Same model object**: the scope group has the **same ID** as the parent node in the parent view. There is no copy. Renaming the scope group inside the child view updates the model node name everywhere (two-way sync is free via `workflowStore.updateNode` → `modelStore.updateModelNodeData`).
- **Rendered as `type: 'group'`**: regardless of the model node's original type (`system`, `container`, `store`), the scope group is always rendered using the ReactFlow group renderer (`type: 'group'`) in the child view. The `isScopeGroup: true` flag is injected into node data.
- **Top-level in child view**: the scope group never has a `parentId` in the child view's ReactFlow node list, even if the model node has a `parentId` in the parent view.
- **Default position/size**: seeded at `{ x: 50, y: 50, width: 700, height: 450 }` on first creation and on re-open after deletion.
- **Drill-out button**: a `ZoomOut` icon appears at the top-right corner of the scope group. Clicking it calls `goBackView()` to navigate back to the parent view.

### Visual Style

Scope groups use a **solid** border — unlike regular groups which are dashed:

```css
/* Idle: solid grey border */
.archboard-scope .react-flow__node-group:has([data-scope-group="true"]) {
  border: 2px solid var(--group-border) !important;
}
/* Selected: cyan border + shadow */
.archboard-scope .react-flow__node-group.selected:has([data-scope-group="true"]) {
  border-color: var(--group-border-selected) !important;
  box-shadow: var(--group-shadow-selected) !important;
}
```

The `data-scope-group="true"` attribute is set on the inner div inside `WorkflowNode.tsx` so CSS `:has()` can target the ReactFlow wrapper (we cannot set classes on the wrapper directly from inside the component).

Connection handles are hidden on scope groups via the global handle-hiding CSS rule for group nodes.

### Deletion Behavior

- The user **can** delete the scope group. The underlying model node and the child view both survive.
- Deletion calls `removeNodeFromLayout(nodeId)` which removes only the layout entry from the active view — it does **not** call `removeModelNode`.
- On re-opening the child view (`openChildView`), the layout entry is re-seeded at the default position/size so the scope group reappears.
- This guard exists in **two places**:
  1. `workflowStore.removeNode` — for single-node deletion (Delete key, context menu).
  2. `clipboardActions.delete()` — for bulk selection + Delete key.
- **Do not use `hideNodesFromActiveView`** for scope group deletion — it pushes to `overrides.removeNodeIds`, which permanently suppresses the node even after re-open.

### Drop Clamping

Nodes dropped onto the canvas inside a child view are clamped to stay inside the scope group bounds:

```ts
const minX = scopeEntry.x + GROUP_PADDING;          // 25px padding
const minY = scopeEntry.y + GROUP_PADDING + GROUP_TOP_CLEARANCE; // 25 + 20 = 45px
snappedPosition = {
  x: Math.max(snappedPosition.x, minX),
  y: Math.max(snappedPosition.y, minY),
};
```

Constants: `GROUP_PADDING = 25`, `GROUP_TOP_CLEARANCE = 20` from `constants/canvas.ts`.

### Implementation Files

| File | What it does for scope groups |
|------|-------------------------------|
| `stores/modelStore.ts` | `createChildViewForNode`: seeds layout at `{x:50,y:50,w:700,h:450}`. `openChildView`: re-seeds if layout entry missing on re-open. `removeNodeFromLayout`: removes layout entry only (new action). |
| `stores/viewDerived.ts` | `resolveVisibleSets`: unconditional `scopeNodeId` re-add after all override steps. `deriveReactFlowNodes`: renders scope node as `type:'group'` with `isScopeGroup:true`, no `parentId`. |
| `stores/workflowStore.ts` | `removeNode`: guard at top — scope node uses `removeNodeFromLayout` + skips `removeModelNode`. `goBackView`: pops stack, sets active view, re-derives. |
| `stores/modules/clipboardActions.ts` | `delete()`: same scope guard in `selectedNodes.forEach`. |
| `components/WorkflowCanvas/WorkflowCanvas.tsx` | `onDrop`: clamps dropped position inside scope group bounds using `GROUP_PADDING`/`GROUP_TOP_CLEARANCE`. |
| `components/WorkflowCanvas/WorkflowNode.tsx` | `isGroup` branch: `data-scope-group="true"` attr, `ZoomOut` button calling `goBackView()`. |
| `styles/reactflow-overrides.css` | Solid grey border for idle scope groups; cyan + shadow when selected. |

---

## Drill Navigation UX

### Drill Icon Rules

- Shown only on **drillable nodes**: `system`, `container`, `store`.
- **Blue icon**: child view exists for this node.
- **Grey icon**: no child view. Hover text: `No diagrams`.
- Grey icon click opens a creation prompt:
  - `system` → creates `App view`
  - `container` / `store` → creates `Component view`
  - Single action: `New diagram`

### Drill-In Flow

`TerminalSystemNode.tsx` → `ZoomIn` button → `pushViewToStack(activeViewId)` → `openChildView(nodeId)` → `rederiveFromModel()`.

### Drill-In Flow

`TerminalSystemNode.tsx` → `ZoomIn` button → `const childViewId = openChildView(nodeId)` → `navigateTo(childViewId)` (which calls `setActiveView` + `rederiveFromModel`).

### Drill-Out Flow

`WorkflowNode.tsx` (scope group `ZoomOut` button) → `goToParentView()` → reads `parentViewId` from `modelStore.views[activeViewId]` → calls `navigateTo(parentViewId)`.

### Navigation History

- `navHistory: string[]` and `navHistoryCursor: number` replace the old `viewNavigationStack`.
- **Transient UI state** — never serialized or exported to `WorkflowJSON`.
- `navigateTo(viewId)`: truncates forward history, pushes `viewId`, sets `activeViewId`, re-derives. No-op if already at that view. Max 50 entries (oldest dropped from front).
- `navBack()` / `navForward()`: moves cursor without adding new history entries.
- `recordNavEntry(viewId)`: used by undo/redo cross-view passes — truncates forward + pushes, but does **not** call `setActiveView`/`rederiveFromModel`.
- `goToParentView()`: reads `parentViewId` from `modelStore.views[activeViewId]` → calls `navigateTo(parentViewId)`.
- On `importFromJSON`: seeded as `navHistory: [activeViewId], navHistoryCursor: 0` (reload-safe; no synthetic parent entries).
- On `resetWorkflow`: reset to `navHistory: [], navHistoryCursor: -1`.
- **UI**: Two always-visible `ArrowLeft` / `ArrowRight` buttons at `<Panel position="top-left">`. Greyed (`opacity-30 cursor-not-allowed`) when no history in that direction. Tooltip shows the target view name.

---

## Config Fields

```ts
interface WorkflowViewConfig {
  defaultMode: 'manual' | 'derived' | 'mixed'; // default: 'derived'
  includeContextNeighbors: boolean;             // default: false
}
```

`config` lives in `WorkflowJSON` (persisted as the `config` key). In the store it is accessed as `viewConfig`.

### Changing Defaults Safely

- To change the default mode: update `DEFAULT_VIEW_CONFIG.defaultMode` in `modelMigration.ts` and ensure `_normalize_config` in `arch_normalization.py` uses the same fallback value.
- `includeContextNeighbors`: when `true`, the resolver adds context-neighbor nodes (connected external actors/systems) to context views. Currently disabled by default.

---

## Persistence Contract (`WorkflowJSON` shape)

```ts
interface WorkflowJSON {
  version: 2;
  config: WorkflowViewConfig;              // project-wide view config (persisted)
  nodeToChildView: Record<string, string>; // nodeId -> viewId (persisted, single child per node)
  nodes: Record<string, ModelNode>;
  edges: Record<string, ModelEdge>;
  stickyNotes: Record<string, ModelStickyNote>;
  views: Record<string, ViewDefinition>;
  activeViewId: string;
}
```

**Import/export alias**: `config` in JSON ↔ `viewConfig` in store state.

### `ViewDefinition` shape

```ts
interface ViewDefinition {
  id: string;
  name: string;
  kind: 'context' | 'app' | 'component';
  parentViewId: string | null;
  scopeNodeId: string | null;           // model node ID this child view is "inside"
  membership: ViewMembership;
  layout: Record<string, { x: number; y: number; width?: number; height?: number }>;
  groupState: Record<string, { collapsed: boolean }>;
  meta: { canvas: { zoom: number; pan: { x: number; y: number } } };
}
```

The `layout` record includes the scope node entry when the scope group is visible. Absence of `layout[scopeNodeId]` means the scope group was deleted — `openChildView` re-seeds it on the next open.

---

## Node Palette / Context Menu Filtering

New-node options are filtered by active view kind:

| Active View | Allowed create types  |
|-------------|-----------------------|
| `context`   | `system`, `person`    |
| `app`       | `container`, `store`  |
| `component` | `component`           |

**Existing-nodes section** in the palette shows model nodes of allowed types not currently in the active view's **effective visible set** (resolver output from `resolveVisibleSets`). It does **not** use `membership.nodeIds` directly.

---

## Backend Normalization

`krum-backend/app/services/arch_normalization.py` normalizes all incoming payloads:

- `normalize_arch_canvas_data(raw)` — entry point, auto-detects v1/v2.
- **v1 payloads**: converted to v2; view becomes `kind: 'context'`, `membership: { mode: 'manual', nodeIds: [...], edgeIds: [...] }`.
- **Legacy v2 payloads** (with top-level `nodeIds`/`edgeIds`): normalized into `membership: { mode: 'manual', ... }`.
- Missing `config` → defaults to `{ defaultMode: 'derived', includeContextNeighbors: False }`.
- Missing `nodeToChildView` → defaults to `{}`.

---

## Deferred Roadmap (v2+)

- **Multi-child diagrams per node**: v1 enforces single child via `nodeToChildView`. A future version may use `nodeToChildViews: Record<string, string[]>`.
- **Per-view mode switch**: v1 uses a project-wide mode. Per-view mode overrides are a future option.
- **Advanced filters**: tag-based exclusion, external-system boundary filters.
- **Context neighbor enrichment**: `includeContextNeighbors` toggle is wired but disabled by default.
- **Sticky notes per view**: sticky notes are view-scoped but migration from legacy top-level `stickyNotes` is a separate stream.
- **Scope group position clamping**: dropped nodes are clamped to the minimum (top-left) bounds of the scope group but not the maximum (right/bottom) — a dropped node can still land outside the scope group's right or bottom edge.
- **Scope group drag lock**: the scope group itself is not pinned — users can drag it freely. A future enhancement could lock its position or snap it back.
