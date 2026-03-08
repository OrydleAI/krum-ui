"use server";

import {
  terminalApi,
  FastAPIError,
} from "@/lib/api/fastapi-client";
import type {
  TerminalSession,
  TerminalSessionListResponse,
  TerminalEventsResponse,
  TerminalCommandResult,
} from "@/lib/api/types";

/**
 * Create a new terminal session for a project.
 */
export async function createTerminalSession(
  projectId: number,
  title?: string,
) {
  try {
    const session = await terminalApi.create(projectId, { title });
    return { success: true as const, session };
  } catch (error) {
    console.error("Error creating terminal session:", error);
    if (error instanceof FastAPIError) {
      return { success: false as const, error: error.detail || error.message };
    }
    return { success: false as const, error: "Failed to create terminal session" };
  }
}

/**
 * List terminal sessions for a project.
 */
export async function listTerminalSessions(
  projectId: number,
  status?: string,
) {
  try {
    const result = await terminalApi.list(projectId, status);
    return { success: true as const, sessions: result.sessions, total: result.total };
  } catch (error) {
    console.error("Error listing terminal sessions:", error);
    if (error instanceof FastAPIError) {
      return { success: false as const, error: error.detail || error.message };
    }
    return { success: false as const, error: "Failed to list terminal sessions" };
  }
}

/**
 * Close a terminal session.
 */
export async function closeTerminalSession(
  projectId: number,
  sessionId: string,
) {
  try {
    const session = await terminalApi.close(projectId, sessionId);
    return { success: true as const, session };
  } catch (error) {
    console.error("Error closing terminal session:", error);
    if (error instanceof FastAPIError) {
      return { success: false as const, error: error.detail || error.message };
    }
    return { success: false as const, error: "Failed to close terminal session" };
  }
}

/**
 * Execute a command via REST (fallback when WS is not available).
 */
export async function executeTerminalCommand(
  projectId: number,
  sessionId: string,
  command: string,
) {
  try {
    const result = await terminalApi.sendInput(projectId, sessionId, command);
    return { success: true as const, result };
  } catch (error) {
    console.error("Error executing terminal command:", error);
    if (error instanceof FastAPIError) {
      return { success: false as const, error: error.detail || error.message };
    }
    return { success: false as const, error: "Failed to execute command" };
  }
}

/**
 * Get terminal events for replay.
 */
export async function getTerminalEvents(
  projectId: number,
  sessionId: string,
  afterSeq = 0,
  limit = 1000,
) {
  try {
    const result = await terminalApi.getEvents(projectId, sessionId, afterSeq, limit);
    return { success: true as const, ...result };
  } catch (error) {
    console.error("Error fetching terminal events:", error);
    if (error instanceof FastAPIError) {
      return { success: false as const, error: error.detail || error.message };
    }
    return { success: false as const, error: "Failed to fetch terminal events" };
  }
}
