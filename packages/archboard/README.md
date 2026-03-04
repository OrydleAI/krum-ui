# @krum/archboard

Phase 1 extracted package for arch-board canvas integration.

## Usage

```tsx
import "@xyflow/react/dist/style.css";
import "@krum/archboard/styles/reactflow-overrides.css";
import { ArchWorkflowCanvas } from "@krum/archboard";
```

Render the canvas inside an `archboard-scope` container (the component root also applies it):

```tsx
<div className="archboard-scope">
  <ArchWorkflowCanvas projectId={projectId} onSave={saveHandler} />
</div>
```

`ArchWorkflowCanvas` is intentionally API-agnostic. The host app is responsible for loading project data and calling `importWorkflow` via ref when needed.

## Workflow JSON Connections

Archboard persists connections as a flat list per source node:

```json
{
  "connections": {
    "source-node-id": [
      {
        "dest-node": "target-node-id",
        "index": 0,
        "sourceHandle": "left",
        "targetHandle": "right"
      }
    ]
  }
}
```

Legacy payloads that used `LR`/`TB` buckets are still accepted on import.

## View System

Archboard implements a hierarchical C4 view system with drill navigation, derived membership modes, and a persistent `nodeToChildView` mapping.

See [VIEWS_README.md](./VIEWS_README.md) for full documentation covering:
- C4 hierarchy and view kinds (`context`, `app`, `component`)
- View modes (`manual`, `derived`, `mixed`) and resolver precedence
- Override semantics (`addNodeIds`, `removeNodeIds`)
- Drill navigation UX (blue/grey icon, actor non-drillable rule)
- `WorkflowJSON` persistence contract and import/export alias mapping
- Node palette / context menu filtering by active view kind
- Backend normalization contract
- Deferred roadmap (multi-child, per-view mode, advanced filters)
