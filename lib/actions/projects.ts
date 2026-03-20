"use server";

import { revalidatePath } from "next/cache";
import {
  projectsApi,
  threadsApi,
  sandboxApi,
  isFastAPIError,
} from "@/lib/api/fastapi-client";
import { isAgentRuntimeEnabled } from "@/lib/config/runtime-flags";

const AGENT_RUNTIME_DISABLED_ERROR =
  "Agent runtime is disabled in this environment.";

/**
 * Create a new project for a user.
 * When agent runtime is enabled, this also attempts sandbox creation.
 */
export async function createProject(
  name: string,
  userId: number,
  description?: string,
) {
  try {
    // 1. Create the project via FastAPI
    const project = await projectsApi.create({ name, description });

    // 2. Optionally create sandbox (default behavior is enabled)
    if (isAgentRuntimeEnabled) {
      try {
        await sandboxApi.create(project.id);
        console.log(`Sandbox created for project ${project.id}`);
      } catch (err) {
        console.warn(`Sandbox creation failed for project ${project.id}:`, err);
        // Continue anyway - sandbox might be created later or already exists
      }
    } else {
      console.info(
        `Skipping sandbox creation for project ${project.id} because agent runtime is disabled.`,
      );
    }

    revalidatePath("/chat");
    return { success: true, project };
  } catch (error) {
    console.error("Error creating project:", error);

    if (isFastAPIError(error)) {
      return { success: false, error: error.detail || error.message };
    }

    return { success: false, error: error instanceof Error ? error.message : "Failed to create project" };
  }
}

/**
 * Get all projects for a user, ordered by most recently updated
 */
export async function getUserProjects(userId: number) {
  try {
    const response = await projectsApi.list();
    return { success: true, projects: response.projects };
  } catch (error) {
    console.error("Error fetching user projects:", error);

    if (isFastAPIError(error)) {
      return { success: false, error: error.detail || error.message };
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to fetch projects",
    };
  }
}

/**
 * Get a specific project by ID with user verification
 */
export async function getProject(projectId: number, userId: number) {
  try {
    const project = await projectsApi.get(projectId);
    return { success: true, project };
  } catch (error) {
    console.error("Error fetching project:", error);

    if (isFastAPIError(error)) {
      if (error.status === 404) {
        return { success: false, error: "Project not found" };
      }
      return { success: false, error: error.detail || error.message };
    }

    return { success: false, error: error instanceof Error ? error.message : "Failed to fetch project" };
  }
}

/**
 * Update project's latest thread when a new thread is created
 */
export async function updateProjectLatestThread(
  projectId: number,
  threadId: string,
  userId: number,
) {
  try {
    // Update latest thread via FastAPI using langgraph_thread_id directly
    await threadsApi.updateLatest(projectId, threadId);

    revalidatePath("/chat");
    return { success: true };
  } catch (error) {
    console.error("Error updating project latest thread:", error);

    if (isFastAPIError(error)) {
      return { success: false, error: error.detail || error.message };
    }

    return { success: false, error: error instanceof Error ? error.message : "Failed to update project" };
  }
}

/**
 * Manually create a Daytona sandbox for an existing project
 */
export async function createSandboxForProject(
  projectId: number,
  projectName: string,
) {
  try {
    if (!isAgentRuntimeEnabled) {
      console.info(
        `Sandbox creation blocked for project ${projectId} (${projectName}) because agent runtime is disabled.`,
      );
      return {
        success: false,
        error: AGENT_RUNTIME_DISABLED_ERROR,
      };
    }

    // Create sandbox via FastAPI
    const sandbox = await sandboxApi.create(projectId);

    revalidatePath("/");
    revalidatePath("/chat");

    return { success: true, sandboxId: sandbox.sandbox_id };
  } catch (error) {
    console.error("Error creating sandbox for project:", error);

    if (isFastAPIError(error)) {
      return {
        success: false,
        error: error.detail || error.message,
      };
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create sandbox",
    };
  }
}

/**
 * Delete a project (via FastAPI which handles cascade deletion)
 */
export async function deleteProject(projectId: number, userId: number) {
  try {
    // Delete via FastAPI (handles sandbox deletion, etc.)
    await projectsApi.delete(projectId);

    revalidatePath("/chat");
    return { success: true };
  } catch (error) {
    console.error("Error deleting project:", error);

    if (isFastAPIError(error)) {
      if (error.status === 404) {
        return { success: false, error: "Project not found" };
      }
      return { success: false, error: error.detail || error.message };
    }

    return { success: false, error: error instanceof Error ? error.message : "Failed to delete project" };
  }
}
