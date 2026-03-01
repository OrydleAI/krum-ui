"use client";

import type { WorkflowJSON } from "./types/workflow";
import { detectVersion, migrateV1ToV2, createEmptyWorkflow } from "./utils/modelMigration";
import { normalizeWorkflowJSON } from "./utils/workflowNormalization";

export { default as ArchWorkflowCanvas } from "./components/WorkflowCanvas/WorkflowCanvas";
export type { WorkflowCanvasProps as ArchWorkflowCanvasProps } from "./components/WorkflowCanvas/WorkflowCanvas";

export type {
  WorkflowJSON as ArchWorkflowJSON,
  WorkflowCanvasRef as ArchWorkflowCanvasRef,
} from "./types/workflow";

export { useWorkflowStore as useArchWorkflowStore } from "./stores/workflowStore";

export const EMPTY_ARCH_WORKFLOW_JSON: WorkflowJSON = createEmptyWorkflow();

export function createEmptyArchWorkflowJSON(): WorkflowJSON {
  return createEmptyWorkflow();
}

export function normalizeArchWorkflowJSON(input: unknown): WorkflowJSON {
  if (detectVersion(input) === 2) {
    return input as WorkflowJSON;
  }

  return migrateV1ToV2(normalizeWorkflowJSON(input));
}
