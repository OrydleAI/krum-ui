"use server";

import { sandboxApi, FastAPIError } from "@/lib/api/fastapi-client";

/**
 * Get sandbox status for a project
 */
export async function getSandboxStatus(projectId: number) {
  try {
    const status = await sandboxApi.getStatus(projectId);
    return { success: true, status };
  } catch (error) {
    console.error("Error fetching sandbox status:", error);
    
    if (error instanceof FastAPIError) {
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to fetch sandbox status" };
  }
}

/**
 * Start a stopped sandbox
 */
export async function startSandbox(projectId: number) {
  try {
    await sandboxApi.start(projectId);
    return { success: true };
  } catch (error) {
    console.error("Error starting sandbox:", error);
    
    if (error instanceof FastAPIError) {
      return { success: false, error: error.detail || error.message };
    }
    
    return { success: false, error: "Failed to start sandbox" };
  }
}
