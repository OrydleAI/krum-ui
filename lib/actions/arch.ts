"use server";

import {
  archApi,
  ArchVersionConflictClientError,
  FastAPIError,
} from "@/lib/api/fastapi-client";
import type {
  ArchCanvasData,
  ArchCanvasResponse,
  ArchVersionConflictResponse,
} from "@/lib/api/types";

export type GetProjectArchResult =
  | { success: true; data: ArchCanvasResponse }
  | { success: false; error: string };

export type SaveProjectArchResult =
  | { success: true; data: ArchCanvasResponse }
  | {
      success: false;
      error: "version_conflict";
      conflict: ArchVersionConflictResponse;
    }
  | { success: false; error: string };

export async function getProjectArch(projectId: number): Promise<GetProjectArchResult> {
  try {
    const data = await archApi.get(projectId);
    return { success: true, data };
  } catch (error) {
    if (error instanceof FastAPIError) {
      return { success: false, error: error.detail || error.message };
    }
    return { success: false, error: "Failed to load arch canvas" };
  }
}

export async function saveProjectArch(
  projectId: number,
  archCanvasData: ArchCanvasData,
  baseVersion: number
): Promise<SaveProjectArchResult> {
  try {
    const data = await archApi.update(projectId, {
      arch_canvas_data: archCanvasData,
      base_version: baseVersion,
    });
    return { success: true, data };
  } catch (error) {
    if (error instanceof ArchVersionConflictClientError) {
      return {
        success: false,
        error: "version_conflict",
        conflict: error.conflict,
      };
    }
    if (error instanceof FastAPIError) {
      return { success: false, error: error.detail || error.message };
    }
    return { success: false, error: "Failed to save arch canvas" };
  }
}
