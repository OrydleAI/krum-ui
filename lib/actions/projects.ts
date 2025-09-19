"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";

/**
 * Create a new project for a user
 * Using the actual field names the Prisma client expects
 */
export async function createProject(name: string, userId: number, description?: string) {
  try {
    const project = await prisma.projects.create({
      data: {
        name,
        description,
        user_id: userId,
        status: "active",
      },
    });

    revalidatePath("/chat");
    return { success: true, project };
  } catch (error) {
    console.error("Error creating project:", error);
    return { success: false, error: "Failed to create project" };
  }
}

/**
 * Get all projects for a user, ordered by most recently updated
 */
export async function getUserProjects(userId: number) {
  try {
    const projects = await prisma.projects.findMany({
      where: {
        user_id: userId,
        status: "active",
      },
      include: {
        project_threads: {
          where: {
            is_latest: true,
          },
          select: {
            langgraph_thread_id: true,
            title: true,
            last_message_at: true,
          },
        },
      },
      orderBy: {
        updated_at: "desc",
      },
    });

    return { success: true, projects };
  } catch (error) {
    console.error("Error fetching user projects:", error);
    return { success: false, error: "Failed to fetch projects" };
  }
}

/**
 * Get a specific project by ID with user verification
 */
export async function getProject(projectId: number, userId: number) {
  try {
    const project = await prisma.projects.findFirst({
      where: {
        id: projectId,
        user_id: userId,
        status: "active",
      },
      include: {
        project_threads: {
          orderBy: {
            created_at: "desc",
          },
        },
      },
    });

    if (!project) {
      return { success: false, error: "Project not found" };
    }

    return { success: true, project };
  } catch (error) {
    console.error("Error fetching project:", error);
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

    // Start transaction to update latest thread
    await prisma.$transaction(async (tx) => {
      // Set all threads in project to not latest
      await tx.project_threads.updateMany({
        where: {
          project_id: projectId,
        },
        data: {
          is_latest: false,
        },
      });

      // Set the new thread as latest
      await tx.project_threads.updateMany({
        where: {
          project_id: projectId,
          langgraph_thread_id: threadId,
        },
        data: {
          is_latest: true,
          last_message_at: new Date(),
        },
      });

      // Update project's latest_thread_id and updated_at
      await tx.projects.update({
        where: {
          id: projectId,
        },
        data: {
          latest_thread_id: threadId,
          updated_at: new Date(),
        },
      });
    });

    revalidatePath("/chat");
    return { success: true };
  } catch (error) {
    console.error("Error updating project latest thread:", error);
    return { success: false, error: "Failed to update project" };
  }
}

/**
 * Delete a project (soft delete by setting status to inactive)
 */
export async function deleteProject(projectId: number, userId: number) {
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

    await prisma.projects.update({
      where: {
        id: projectId,
      },
      data: {
        status: "inactive",
        updated_at: new Date(),
      },
    });

    revalidatePath("/chat");
    return { success: true };
  } catch (error) {
    console.error("Error deleting project:", error);
    return { success: false, error: "Failed to delete project" };
  }
}
