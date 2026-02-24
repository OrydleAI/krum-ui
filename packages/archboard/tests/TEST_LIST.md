# @krum/archboard Test List

## Scope Summary
Unit and store-action tests for the `@krum/archboard` React Flow workflow editor package.
Focus areas: normalization, edge validation, node registry, group attachment, grid, dimensions, utilities, and workflow store lifecycle.

---

## How to Read This List

| Column | Meaning |
|---|---|
| Status | `[x]` passing · `[ ]` not written · `[~]` partial / quarantined |
| Area | Feature surface |
| Layer | `unit` · `store` · `component` |
| File/Path | Relative path inside `Krum-ui/packages/archboard/` |
| Scenario | One behavior tested |
| Command | Run command |
| Notes | Owner or context |

---

## Coverage Checklist

### Grid Snapping (`src/utils/grid.ts`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Grid | unit | src/utils/grid.test.ts | snapToGrid snaps coordinates to nearest grid multiple | `npm test` | Active |
| [x] | Grid | unit | src/utils/grid.test.ts | already-aligned coordinates are unchanged | `npm test` | Active |
| [x] | Grid | unit | src/utils/grid.test.ts | negative coordinates snap correctly | `npm test` | Active |
| [x] | Grid | unit | src/utils/grid.test.ts | GRID_SIZE constant is exported and positive | `npm test` | Active |

---

### Workflow Normalization (`src/utils/workflowNormalization.ts`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | null/undefined returns safe defaults | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | primitives return safe defaults | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | empty object returns safe defaults | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | missing node fields fallback to defaults | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | parentId cycle detection and break on import | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | legacy edge-to-connections normalization | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | export/import round-trip stability | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | hidden nodes/edges exclusion | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | meta canvas zoom/pan defaults | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | connection labels are preserved/trimmed/capped and empty labels dropped | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | legacy edge labels migrate into connections map labels | `npm test` | Active |
| [x] | Normalization | unit | src/utils/workflowNormalization.test.ts | hidden edge labels are preserved during normalization | `npm test` | Active |

---

### Edge Validation (`src/utils/edgeValidation.ts`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Edge validation | unit | src/utils/edgeValidation.test.ts | removes edge whose source node doesn't exist | `npm test` | Active |
| [x] | Edge validation | unit | src/utils/edgeValidation.test.ts | removes edge whose target node doesn't exist | `npm test` | Active |
| [x] | Edge validation | unit | src/utils/edgeValidation.test.ts | removes edge with invalid sourceHandle | `npm test` | Active |
| [x] | Edge validation | unit | src/utils/edgeValidation.test.ts | removes edge with invalid targetHandle | `npm test` | Active |
| [x] | Edge validation | unit | src/utils/edgeValidation.test.ts | accepts reverse horizontal direction (`left -> right`) | `npm test` | Active |
| [x] | Edge validation | unit | src/utils/edgeValidation.test.ts | accepts reverse vertical direction (`top -> bottom`) | `npm test` | Active |
| [x] | Edge validation | unit | src/utils/edgeValidation.test.ts | removes mixed-axis handle pairs (`left -> top`) | `npm test` | Active |
| [x] | Edge validation | unit | src/utils/edgeValidation.test.ts | valid edge passes through unchanged | `npm test` | Active |
| [x] | Edge validation | unit | src/utils/edgeValidation.test.ts | batch of mixed edges — only valid ones kept | `npm test` | Active |

---

### Node Registry (`src/utils/nodeRegistry.ts`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Node registry | unit | src/utils/nodeRegistry.test.ts | all canonical types resolve to themselves | `npm test` | Active |
| [x] | Node registry | unit | src/utils/nodeRegistry.test.ts | legacy alias strings map to canonical types | `npm test` | Active |
| [x] | Node registry | unit | src/utils/nodeRegistry.test.ts | case-insensitive matching | `npm test` | Active |
| [x] | Node registry | unit | src/utils/nodeRegistry.test.ts | unknown type returns 'component' fallback | `npm test` | Active |
| [x] | Node registry | unit | src/utils/nodeRegistry.test.ts | undefined/null returns 'component' fallback | `npm test` | Active |

---

### Node Dimensions (`src/utils/nodeDimensions.ts`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Node dimensions | unit | src/utils/nodeDimensions.test.ts | getNodeDimensions uses explicit width/height | `npm test` | Active |
| [x] | Node dimensions | unit | src/utils/nodeDimensions.test.ts | sticky-note type uses sticky defaults | `npm test` | Active |
| [x] | Node dimensions | unit | src/utils/nodeDimensions.test.ts | group type uses group style dimensions | `npm test` | Active |
| [x] | Node dimensions | unit | src/utils/nodeDimensions.test.ts | getNodeCenter computed correctly | `npm test` | Active |
| [x] | Node dimensions | unit | src/utils/nodeDimensions.test.ts | isPointInNode true/false for inside/outside | `npm test` | Active |
| [x] | Node dimensions | unit | src/utils/nodeDimensions.test.ts | isNodeCenterInBounds checks center point | `npm test` | Active |

---

### Node Utilities (`src/utils/nodeUtils.ts`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Node utils | unit | src/utils/nodeUtils.test.ts | createTerminalNode produces correct shape | `npm test` | Active |
| [x] | Node utils | unit | src/utils/nodeUtils.test.ts | validateNodeDimensions enforces minimums | `npm test` | Active |
| [x] | Node utils | unit | src/utils/nodeUtils.test.ts | updateNodeData merges without losing fields | `npm test` | Active |
| [x] | Node utils | unit | src/utils/nodeUtils.test.ts | cloneNode creates independent copy | `npm test` | Active |
| [x] | Node utils | unit | src/utils/nodeUtils.test.ts | getNodesBoundingBox covers all nodes | `npm test` | Active |

---

### Debug Logging (`src/utils/debugLog.ts`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Debug log | unit | src/utils/debugLog.test.ts | debugLog fires only when debug mode enabled | `npm test` | Active |
| [x] | Debug log | unit | src/utils/debugLog.test.ts | debugError fires only when debug mode enabled | `npm test` | Active |
| [x] | Debug log | unit | src/utils/debugLog.test.ts | category prefix appended to log output | `npm test` | Active |
| [x] | Debug log | unit | src/utils/debugLog.test.ts | setDebugMode toggles via localStorage | `npm test` | Active |

---

### Smart Autosave (`src/utils/smartAutosave.ts`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Autosave | unit | src/utils/smartAutosave.test.ts | saveDraft persists to localStorage | `npm test` | Active |
| [x] | Autosave | unit | src/utils/smartAutosave.test.ts | loadDraft retrieves persisted draft | `npm test` | Active |
| [x] | Autosave | unit | src/utils/smartAutosave.test.ts | clearDraft removes entry | `npm test` | Active |
| [x] | Autosave | unit | src/utils/smartAutosave.test.ts | loadDraft returns null when no draft | `npm test` | Active |

---

### Group Attachment (`src/stores/modules/groupActions/`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Group attachment | store | src/stores/modules/groupActions/nodeAttachment.test.ts | attachNodeToGroup sets parentId and adjusts position | `npm test` | Active |
| [x] | Group attachment | store | src/stores/modules/groupActions/nodeAttachment.test.ts | attachNodeToGroup does not create parentId cycle | `npm test` | Active |
| [x] | Group attachment | store | src/stores/modules/groupActions/nodeAttachment.test.ts | detachNodeFromGroup restores absolute position | `npm test` | Active |
| [x] | Group collapse | store | src/stores/modules/groupActions/groupCollapse.test.ts | tunnel edges preserve reverse handles across collapse/expand | `npm test` | Active |
| [x] | Group utils | store | src/stores/modules/groupActions/utils.test.ts | hierarchical sort orders parents before children | `npm test` | Active |
| [x] | Group utils | store | src/stores/modules/groupActions/utils.test.ts | getAbsolutePosition accumulates parent offsets | `npm test` | Active |
| [x] | Group utils | store | src/stores/modules/groupActions/utils.test.ts | resolveNodeSize falls back to defaults | `npm test` | Active |

---

### Workflow Store (`src/stores/workflowStore.ts`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | addNode / removeNode mutate nodes list | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | addEdge / removeEdge / forceRemoveEdge | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | onConnect prevents duplicate edges | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | onConnect preserves reverse horizontal and vertical handles | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | undo/redo history cycle | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | export/import round-trip keeps structure | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | edge labels survive import/export round-trip | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | onConnect creates unlabeled edge by default | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | collapseGroup / expandGroup toggle hidden state | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | sticky note CRUD | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | isDirty flag raised on mutation | `npm test` | Active |
| [x] | Workflow store | store | src/stores/workflowStore.test.ts | addNodeAndConnect creates node + edge atomically | `npm test` | Active |

---

### Workflow Serialization Modules (`src/stores/modules/`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Workflow actions | store | src/stores/modules/workflowActions.test.ts | import/export keeps reverse handles and writes flat `connections[sourceId][]` schema (no LR/TB buckets) | `npm test` | Active |
| [x] | Clipboard actions | store | src/stores/modules/clipboardActions.test.ts | copy/paste preserves reverse edge handles with flat connections schema | `npm test` | Active |

---

### Workflow Edge Component (`src/components/WorkflowCanvas/WorkflowEdge.tsx`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Edge labels | component | src/components/WorkflowCanvas/WorkflowEdge.test.tsx | label chip visible for non-empty labels and hidden for empty | `npm test` | Active |
| [x] | Edge labels | component | src/components/WorkflowCanvas/WorkflowEdge.test.tsx | inline editing supports Enter, Escape, and blur commit behavior | `npm test` | Active |
| [x] | Edge controls | component | src/components/WorkflowCanvas/WorkflowEdge.test.tsx | insert/delete edge controls remain present with label chip | `npm test` | Active |

---

### Workflow Canvas Helpers (`src/components/WorkflowCanvas/helpers/`)

| Status | Area | Layer | File/Path | Scenario | Command | Notes |
|---|---|---|---|---|---|---|
| [x] | Connection helpers | unit | src/components/WorkflowCanvas/helpers/connectionHelpers.test.ts | connection direction follows drag-start handle when RF normalizes source/target | `npm test` | Active |

---

## Planned Next Additions
1. Component interaction matrix for WorkflowCanvas (node add/connect/delete keyboard paths).
2. Drag/drop and selection-box behavior tests with React Flow test harness stubs.


---

## Change Log

| Date | Change | Author |
|---|---|---|
| 2026-02-19 | Initial scaffold — harness set up, all planned surfaces identified | setup |
| 2026-02-19 | Updated all items to [x] — 253 tests across 11 files, all passing | audit |




