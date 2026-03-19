"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";

import {
  ArchWorkflowCanvas,
  createEmptyArchWorkflowJSON,
  type ArchWorkflowCanvasRef,
  type ArchWorkflowJSON,
  useArchWorkflowStore,
} from "@krum/archboard";

import { getProjectArch, saveProjectArch } from "@/lib/actions/arch";
import { Button } from "@/components/ui/button";
import { useArchCacheStore } from "@/lib/stores/arch-cache-store";
import { useUIStore } from "@/lib/stores/app-store";

interface ArchTabProps {
  projectId?: number | null;
}

const MAX_CONFLICT_RETRIES = 1;

export function ArchTab({ projectId }: ArchTabProps) {
  const canvasRef = useRef<ArchWorkflowCanvasRef>(null);
  const currentVersionRef = useRef<number>(0);
  const loadSequenceRef = useRef<number>(0);
  const setProjectCache = useArchCacheStore((state) => state.setProjectCache);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);
  const [workflowToImport, setWorkflowToImport] = useState<ArchWorkflowJSON | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(false);

  // Auto-reload when diagram agent submits operations
  const archReloadToken = useArchCacheStore((s) => s.archReloadToken);
  const pendingAgentLayoutRef = useRef(false);
  useEffect(() => {
    if (archReloadToken > 0) {
      pendingAgentLayoutRef.current = true;
      setReloadToken((t) => t + 1);
    }
  }, [archReloadToken]);

  // Mutual exclusion: node side panel ↔ chat panel
  const isChatPanelCollapsed = useUIStore((s) => s.isChatPanelCollapsed);
  const setIsChatPanelCollapsed = useUIStore((s) => s.setIsChatPanelCollapsed);

  // When the chat panel re-opens, close the node side panel so both aren't visible at once.
  useEffect(() => {
    if (!isChatPanelCollapsed) {
      canvasRef.current?.closePanelInstant?.();
    }
  }, [isChatPanelCollapsed]);

  const handlePanelOpen = useCallback(() => {
    setIsChatPanelCollapsed(true);
  }, [setIsChatPanelCollapsed]);

  const resetWorkflowStore = useCallback(() => {
    useArchWorkflowStore.getState().resetWorkflow();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const sequence = ++loadSequenceRef.current;

    const load = async () => {
      setLoadError(null);
      setSaveError(null);
      setConflictWarning(null);
      setAutoSaveEnabled(false);
      setWorkflowToImport(null);
      currentVersionRef.current = 0;
      resetWorkflowStore();

      if (!projectId) {
        setIsLoading(false);
        return;
      }

      const cachedEntry =
        useArchCacheStore.getState().cacheByProjectId[projectId] ?? null;

      if (cachedEntry) {
        currentVersionRef.current = cachedEntry.version;
        setWorkflowToImport(cachedEntry.workflow ?? createEmptyArchWorkflowJSON());
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }

      const result = await getProjectArch(projectId);
      if (cancelled || sequence !== loadSequenceRef.current) {
        return;
      }

      if (!result.success) {
        if (!cachedEntry) {
          setLoadError(result.error);
          setIsLoading(false);
        }
        return;
      }

      const workflow = result.data.arch_canvas_data ?? createEmptyArchWorkflowJSON();
      const fetchedVersion = result.data.arch_canvas_version;

      setProjectCache(projectId, {
        workflow,
        version: fetchedVersion,
        updatedAt: result.data.updated_at,
        lastSyncedAt: Date.now(),
      });

      if (!cachedEntry) {
        currentVersionRef.current = fetchedVersion;
        setWorkflowToImport(workflow);
        return;
      }

      if (fetchedVersion > currentVersionRef.current) {
        currentVersionRef.current = fetchedVersion;
        setWorkflowToImport(workflow);
      }
    };

    void load();

    return () => {
      cancelled = true;
      void canvasRef.current?.forceSaveNow?.();
    };
  }, [projectId, reloadToken, resetWorkflowStore, setProjectCache]);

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

      // Run C4 auto-layout after agent-triggered reloads.
      // Use a timeout to allow React Flow to render and measure nodes
      // (ResizeObserver populates node.measured after paint).
      if (pendingAgentLayoutRef.current) {
        pendingAgentLayoutRef.current = false;
        setTimeout(() => {
          canvasRef.current?.autoLayout();
        }, 150);
      }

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

      setSaveError(null);
      setConflictWarning(null);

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
          setProjectCache(projectId, {
            workflow: result.data.arch_canvas_data ?? createEmptyArchWorkflowJSON(),
            version: result.data.arch_canvas_version,
            updatedAt: result.data.updated_at,
            lastSyncedAt: Date.now(),
          });
          return;
        }

        if ("conflict" in result) {
          // Consume server current_version/current_data from 409 payload.
          attemptBaseVersion = result.conflict.current_version;
          currentVersionRef.current = result.conflict.current_version;

          if (isRetry) {
            setConflictWarning(
              "Arch canvas conflict persisted after one retry. Local draft was kept; edit again to retry."
            );
            return;
          }

          continue;
        }

        setSaveError(result.error);
        throw new Error(result.error);
      }
    },
    [autoSaveEnabled, projectId, setProjectCache]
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
        {/* Loading overlay — z-[1100] sits above the Plus button (z-[1000]) that
            ReactFlow renders as soon as onInit fires, which happens before arch data
            has been imported. Without a higher z-index the Plus button bleeds through
            the semi-transparent loading screen. */}
        {isLoading ? (
          <div className="absolute inset-0 z-[1200] flex items-center justify-center bg-background/80">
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
          onPanelOpen={handlePanelOpen}
          className="h-full"
        />
      </div>
    </div>
  );
}
