"use server";

import { revalidatePath } from "next/cache";
import { threadsApi, FastAPIError } from "@/lib/api/fastapi-client";

/**
 * Create a thread in a project and store metadata
 */
export async function createThreadInProject(
  projectId: number,
  langgraphThreadId: string,
  userId: number,
  title?: string
) {
  try {
    // Create thread via FastAPI
    await threadsApi.create(projectId, {
      langgraph_thread_id: langgraphThreadId,
      title: title || "New Conversation",
    });

    revalidatePath("/chat");
    return { success: true };
  } catch (error) {
    console.error("Error creating thread in project:", error);
    
    if (error instanceof FastAPIError) {
      if (error.status === 404) {
        return { success: false, error: "Project not found" };
      }
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to create thread" };
  }
}

/**
 * Get all threads for a project
 */
export async function getProjectThreads(projectId: number, userId: number) {
  try {
    // Get threads via FastAPI
    const response = await threadsApi.list(projectId);
    return { success: true, threads: response.threads };
  } catch (error) {
    console.error("Error fetching project threads:", error);
    
    if (error instanceof FastAPIError) {
      if (error.status === 404) {
        return { success: false, error: "Project not found" };
      }
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to fetch threads" };
  }
}

/**
 * Get the latest thread for a project
 */
export async function getLatestThreadForProject(projectId: number, userId: number) {
  try {
    // Get threads via FastAPI and find the latest
    const response = await threadsApi.list(projectId);
    const latestThread = response.threads.find(t => t.is_latest);
    return { success: true, thread: latestThread || null };
  } catch (error) {
    console.error("Error fetching latest thread:", error);
    
    if (error instanceof FastAPIError) {
      if (error.status === 404) {
        return { success: false, error: "Project not found" };
      }
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to fetch latest thread" };
  }
}

/**
 * Update thread's last message time when new messages are sent
 */
export async function updateThreadActivity(
  langgraphThreadId: string,
  projectId: number,
  _userId: number
) {
  try {
    await threadsApi.touchActivity(projectId, langgraphThreadId);
    return { success: true };
  } catch (error) {
    console.error("Error updating thread activity:", error);

    if (error instanceof FastAPIError) {
      return { success: false, error: error.detail || error.message };
    }

    return { success: false, error: "Failed to update thread activity" };
  }
}
