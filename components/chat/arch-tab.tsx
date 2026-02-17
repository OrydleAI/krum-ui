"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";

import {
  ArchWorkflowCanvas,
  EMPTY_ARCH_WORKFLOW_JSON,
  normalizeArchWorkflowJSON,
  type ArchWorkflowCanvasRef,
  type ArchWorkflowJSON,
  useArchWorkflowStore,
} from "@krum/archboard";

import { getProjectArch, saveProjectArch } from "@/lib/actions/arch";
import { Button } from "@/components/ui/button";

interface ArchTabProps {
  projectId?: number | null;
}

const MAX_CONFLICT_RETRIES = 1;

export function ArchTab({ projectId }: ArchTabProps) {
  const canvasRef = useRef<ArchWorkflowCanvasRef>(null);
  const currentVersionRef = useRef<number>(0);
  const loadSequenceRef = useRef<number>(0);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);
  const [workflowToImport, setWorkflowToImport] = useState<ArchWorkflowJSON | null>(null);
  const [archCanvasVersion, setArchCanvasVersion] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(false);

  const resetWorkflowStore = useCallback(() => {
    useArchWorkflowStore.getState().resetWorkflow();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const sequence = ++loadSequenceRef.current;

    const load = async () => {
      setIsLoading(true);
      setLoadError(null);
      setSaveError(null);
      setConflictWarning(null);
      setAutoSaveEnabled(false);
      setWorkflowToImport(null);
      currentVersionRef.current = 0;
      setArchCanvasVersion(0);
      resetWorkflowStore();

      if (!projectId) {
        setIsLoading(false);
        return;
      }

      const result = await getProjectArch(projectId);
      if (cancelled || sequence !== loadSequenceRef.current) {
        return;
      }

      if (!result.success) {
        setLoadError(result.error);
        setIsLoading(false);
        return;
      }

      const workflow = normalizeArchWorkflowJSON(
        result.data.arch_canvas_data ?? EMPTY_ARCH_WORKFLOW_JSON
      );
      currentVersionRef.current = result.data.arch_canvas_version;
      setArchCanvasVersion(result.data.arch_canvas_version);
      setWorkflowToImport(workflow);
    };

    void load();

    return () => {
      cancelled = true;
      void canvasRef.current?.forceSaveNow?.();
    };
  }, [projectId, reloadToken, resetWorkflowStore]);

  useEffect(() => {
    return () => {
      resetWorkflowStore();
    };
  }, [resetWorkflowStore]);

  useEffect(() => {
    if (!workflowToImport) return;

    let cancelled = false;
    const applyImport = () => {
      if (cancelled) return;
      if (!canvasRef.current) {
        requestAnimationFrame(applyImport);
        return;
      }

      canvasRef.current.importWorkflow(workflowToImport);
      setWorkflowToImport(null);
      setIsLoading(false);
      setAutoSaveEnabled(true);
    };

    applyImport();

    return () => {
      cancelled = true;
    };
  }, [workflowToImport]);

  const handleSave = useCallback(
    async (workflow: ArchWorkflowJSON) => {
      if (!projectId || !autoSaveEnabled) return;

      setIsSaving(true);
      setSaveError(null);
      setConflictWarning(null);

      try {
        let attemptBaseVersion = currentVersionRef.current;

        for (let retryCount = 0; retryCount <= MAX_CONFLICT_RETRIES; retryCount += 1) {
          const isRetry = retryCount > 0;
          console.info("[arch-tab] save attempt", {
            projectId,
            baseVersion: attemptBaseVersion,
            retryCount,
            maxRetries: MAX_CONFLICT_RETRIES,
          });

          const result = await saveProjectArch(
            projectId,
            workflow,
            attemptBaseVersion
          );

          if (result.success) {
            currentVersionRef.current = result.data.arch_canvas_version;
            setArchCanvasVersion(result.data.arch_canvas_version);
            return;
          }

          if ("conflict" in result) {
            // Consume server current_version/current_data from 409 payload.
            attemptBaseVersion = result.conflict.current_version;
            currentVersionRef.current = result.conflict.current_version;
            setArchCanvasVersion(result.conflict.current_version);

            if (isRetry) {
              setConflictWarning(
                "Arch canvas conflict persisted after one retry. Local draft was kept; edit again to retry."
              );
              throw new Error("version_conflict_terminal");
            }

            continue;
          }

          setSaveError(result.error);
          throw new Error(result.error);
        }
      } finally {
        setIsSaving(false);
      }
    },
    [autoSaveEnabled, projectId]
  );

  if (!projectId) {
    return (
      <div className="flex h-full items-center justify-center rounded-md border bg-card">
        <p className="text-sm text-muted-foreground">
          Select a project to load the Arch canvas.
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 rounded-md border bg-card p-6">
        <AlertCircle className="h-8 w-8 text-destructive" />
        <p className="text-sm text-destructive">{loadError}</p>
        <Button
          type="button"
          variant="outline"
          onClick={() => setReloadToken((current) => current + 1)}
        >
          <RefreshCw className="mr-2 h-4 w-4" />
          Retry Load
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-center justify-between rounded-md border bg-card px-3 py-2 text-xs">
        <span className="text-muted-foreground">
          Arch canvas version: <span className="font-medium text-foreground">{archCanvasVersion}</span>
        </span>
        {isSaving ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Saving...
          </span>
        ) : null}
      </div>

      {conflictWarning ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {conflictWarning}
        </div>
      ) : null}

      {saveError ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {saveError}
        </div>
      ) : null}

      <div className="relative min-h-0 flex-1 overflow-hidden rounded-md border bg-background">
        {isLoading ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/80">
            <div className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading Arch canvas...
            </div>
          </div>
        ) : null}

        <ArchWorkflowCanvas
          key={projectId}
          ref={canvasRef}
          projectId={String(projectId)}
          onSave={handleSave}
          enableAutoSave={autoSaveEnabled}
          className="h-full"
        />
      </div>
    </div>
  );
}
