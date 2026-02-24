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
