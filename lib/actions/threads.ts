"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";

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
    // Verify user owns the project
    const project = await prisma.projects.findFirst({
      where: {
        id: projectId,
        user_id: userId,
      },
    });

    if (!project) {
      return { success: false, error: "Project not found" };
    }

    // Start transaction to create thread metadata and update project
    await prisma.$transaction(async (tx) => {
      // Set all existing threads in project to not latest
      await tx.project_threads.updateMany({
        where: {
          project_id: projectId,
        },
        data: {
          is_latest: false,
        },
      });

      // Create new thread metadata
      await tx.project_threads.create({
        data: {
          project_id: projectId,
          langgraph_thread_id: langgraphThreadId,
          title: title || "New Conversation",
          is_latest: true,
          last_message_at: new Date(),
        },
      });

      // Update project's latest thread and count
      await tx.projects.update({
        where: {
          id: projectId,
        },
        data: {
          latest_thread_id: langgraphThreadId,
          langgraph_thread_count: {
            increment: 1,
          },
        },
      });
    });

    revalidatePath("/chat");
    return { success: true };
  } catch (error) {
    console.error("Error creating thread in project:", error);
    return { success: false, error: "Failed to create thread" };
  }
}

/**
 * Get all threads for a project
 */
export async function getProjectThreads(projectId: number, userId: number) {
  try {
    // Verify user owns the project
    const project = await prisma.projects.findFirst({
      where: {
        id: projectId,
        user_id: userId,
      },
    });

    if (!project) {
      return { success: false, error: "Project not found" };
    }

    const threads = await prisma.project_threads.findMany({
      where: {
        project_id: projectId,
      },
      orderBy: {
        created_at: "desc",
      },
    });

    return { success: true, threads };
  } catch (error) {
    console.error("Error fetching project threads:", error);
    return { success: false, error: "Failed to fetch threads" };
  }
}

/**
 * Get the latest thread for a project
 */
export async function getLatestThreadForProject(projectId: number, userId: number) {
  try {
    // Verify user owns the project
    const project = await prisma.projects.findFirst({
      where: {
        id: projectId,
        user_id: userId,
      },
    });

    if (!project) {
      return { success: false, error: "Project not found" };
    }

    const latestThread = await prisma.project_threads.findFirst({
      where: {
        project_id: projectId,
        is_latest: true,
      },
    });

    return { success: true, thread: latestThread };
  } catch (error) {
    console.error("Error fetching latest thread:", error);
    return { success: false, error: "Failed to fetch latest thread" };
  }
}

/**
 * Update thread's last message time when new messages are sent
 */
export async function updateThreadActivity(
  langgraphThreadId: string,
  projectId: number,
  userId: number
) {
  try {
    // Verify user owns the project
    const project = await prisma.projects.findFirst({
      where: {
        id: projectId,
        user_id: userId,
      },
    });

    if (!project) {
      return { success: false, error: "Project not found" };
    }

    await prisma.project_threads.updateMany({
      where: {
        langgraph_thread_id: langgraphThreadId,
        project_id: projectId,
      },
      data: {
        last_message_at: new Date(),
      },
    });

    await prisma.projects.update({
      where: {
        id: projectId,
      },
      data: {
        updated_at: new Date(),
      },
    });

    return { success: true };
  } catch (error) {
    console.error("Error updating thread activity:", error);
    return { success: false, error: "Failed to update thread activity" };
  }
}
