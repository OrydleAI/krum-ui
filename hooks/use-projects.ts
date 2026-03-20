"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getUserProjects } from "@/lib/actions/projects";
import { useProjectStore } from "@/lib/stores/app-store";
import type { ProjectWithLatestThread } from "@/lib/types/database";

// Type for what getUserProjects actually returns from Prisma
type ProjectFromDB = {
  id: number;
  user_id: number;
  name: string;
  description: string | null;
  status: string | null;
  created_at: Date | null;
  updated_at: Date | null;
  project_threads: {
    langgraph_thread_id: string;
    title: string | null;
    last_message_at: Date | null;
  }[];
};

const PROJECTS_CACHE_TTL_MS = 15_000;
const projectsInFlightByUser = new Map<number, Promise<ProjectWithLatestThread[]>>();
const projectsCacheByUser = new Map<
  number,
  { timestamp: number; data: ProjectWithLatestThread[] }
>();

export function useProjects() {
  const { data: session } = useSession();
  const { projects, setProjects } = useProjectStore();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = async (options?: { force?: boolean }) => {
    if (!session?.user?.id) {
      setLoading(false);
      return;
    }

    const userId = parseInt(session.user.id);
    const shouldForce = options?.force === true;
    const cached = projectsCacheByUser.get(userId);
    if (
      !shouldForce &&
      cached &&
      Date.now() - cached.timestamp < PROJECTS_CACHE_TTL_MS
    ) {
      setProjects(cached.data);
      setError(null);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);

      const existingInFlight = projectsInFlightByUser.get(userId);
      const request =
        existingInFlight ??
        (async () => {
          const result = await getUserProjects(userId);
          if (!result.success || !result.projects) {
            throw new Error(result.error || "Failed to load projects");
          }

          return result.projects.map((project: any) => ({
            id: project.id,
            user_id: project.user_id,
            name: project.name,
            description: project.description,
            status: project.status,
            created_at: project.created_at,
            updated_at: project.updated_at,
            latest_thread_id: project.project_threads?.[0]?.langgraph_thread_id || null,
            langgraph_thread_count: project.project_threads?.length || 0,
            project_threads: project.project_threads || [],
          })) as ProjectWithLatestThread[];
        })();

      if (!existingInFlight) {
        projectsInFlightByUser.set(userId, request);
      }

      const transformedProjects = await request;
      projectsCacheByUser.set(userId, {
        timestamp: Date.now(),
        data: transformedProjects,
      });

      setProjects(transformedProjects);
      setError(null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "An error occurred while loading projects";
      setError(message);
      console.error("Error loading projects:", err);
    } finally {
      projectsInFlightByUser.delete(userId);
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, [session?.user?.id]);

  return {
    projects,
    loading,
    error,
    refetch: () => loadProjects({ force: true }),
  };
}
