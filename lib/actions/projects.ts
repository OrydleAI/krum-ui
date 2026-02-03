"use server";

import { revalidatePath } from "next/cache";
import { 
  projectsApi, 
  threadsApi, 
  sandboxApi,
  FastAPIError 
} from "@/lib/api/fastapi-client";

/**
 * Create a new project for a user with automatic Daytona sandbox creation
 * Forwards to FastAPI backend
 */
export async function createProject(name: string, userId: number, description?: string) {
  try {
    // 1. Create the project via FastAPI
    const project = await projectsApi.create({ name, description });

    // 2. Create sandbox and WAIT for it to complete
    // This ensures /home/krum directory is ready before LangGraph tools run
    try {
      await sandboxApi.create(project.id);
      console.log(`✅ Sandbox created for project ${project.id}`);
    } catch (err) {
      console.warn(`⚠️ Sandbox creation failed for project ${project.id}:`, err);
      // Continue anyway - sandbox might be created later or already exists
    }

    revalidatePath("/chat");
    return { success: true, project };
  } catch (error) {
    console.error("Error creating project:", error);
    
    if (error instanceof FastAPIError) {
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to create project" };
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
    
    if (error instanceof FastAPIError) {
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to fetch projects" };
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
    
    if (error instanceof FastAPIError) {
      if (error.status === 404) {
        return { success: false, error: "Project not found" };
      }
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to fetch project" };
  }
}

/**
 * Update project's latest thread when a new thread is created
 */
export async function updateProjectLatestThread(
  projectId: number,
  threadId: string,
  userId: number
) {
  try {
    // Update latest thread via FastAPI using langgraph_thread_id directly
    await threadsApi.updateLatest(projectId, threadId);

    revalidatePath("/chat");
    return { success: true };
  } catch (error) {
    console.error("Error updating project latest thread:", error);
    
    if (error instanceof FastAPIError) {
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to update project" };
  }
}

/**
 * Manually create a Daytona sandbox for an existing project
 */
export async function createSandboxForProject(projectId: number, projectName: string) {
  try {
    // Create sandbox via FastAPI
    const sandbox = await sandboxApi.create(projectId);

    revalidatePath("/");
    revalidatePath("/chat");
    
    return { success: true, sandboxId: sandbox.sandbox_id };
  } catch (error) {
    console.error("Error creating sandbox for project:", error);
    
    if (error instanceof FastAPIError) {
      return { 
        success: false, 
        error: error.detail || error.message 
      };
    }
    
    return { 
      success: false, 
      error: error instanceof Error ? error.message : "Failed to create sandbox" 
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
    
    if (error instanceof FastAPIError) {
      if (error.status === 404) {
        return { success: false, error: "Project not found" };
      }
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to delete project" };
  }
}
