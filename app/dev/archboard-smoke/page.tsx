"use client";

import "@xyflow/react/dist/style.css";
import "@krum/archboard/styles/reactflow-overrides.css";

import {
  ArchWorkflowCanvas,
  type ArchWorkflowCanvasRef,
  type ArchWorkflowJSON,
} from "@krum/archboard";
import { useCallback, useRef, useState } from "react";

export default function ArchboardSmokePage() {
  const canvasRef = useRef<ArchWorkflowCanvasRef>(null);
  const [saveCount, setSaveCount] = useState(0);
  const [lastSavedAt, setLastSavedAt] = useState<string>("never");

  const handleSave = useCallback(async (workflow: ArchWorkflowJSON) => {
    const connectionCount = Object.values(workflow.connections).reduce(
      (total, bucket) => total + (bucket.LR?.length ?? 0) + (bucket.TB?.length ?? 0),
      0
    );

    setSaveCount((current) => current + 1);
    setLastSavedAt(new Date().toISOString());
    console.info("[archboard-smoke] save", {
      nodes: workflow.nodes.length,
      connections: connectionCount,
    });
  }, []);

  const handleForceSave = useCallback(async () => {
    await canvasRef.current?.forceSaveNow?.();
  }, []);

  if (process.env.NODE_ENV !== "development") {
    return (
      <main className="p-6">
        <p className="text-sm text-muted-foreground">
          Archboard smoke page is available only in development.
        </p>
      </main>
    );
  }

  return (
    <main className="flex h-screen min-h-0 flex-col gap-3 p-4">
      <div className="flex items-center justify-between rounded-md border bg-card px-3 py-2 text-sm">
        <div className="flex flex-col">
          <span className="font-medium">Archboard Smoke Route</span>
          <span className="text-muted-foreground">
            Save count: {saveCount} | Last saved: {lastSavedAt}
          </span>
        </div>
        <button
          type="button"
          onClick={handleForceSave}
          className="rounded-md border px-3 py-1 text-xs font-medium hover:bg-accent"
        >
          Force Save
        </button>
      </div>

      <div className="archboard-scope min-h-0 flex-1 overflow-hidden rounded-md border bg-background">
        <ArchWorkflowCanvas
          ref={canvasRef}
          projectId="smoke"
          onSave={handleSave}
          enableAutoSave={false}
        />
      </div>
    </main>
  );
}
