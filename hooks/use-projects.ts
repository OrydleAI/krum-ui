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

export function useProjects() {
  const { data: session } = useSession();
  const { projects, setProjects } = useProjectStore();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = async () => {
    if (!session?.user?.id) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const result = await getUserProjects(parseInt(session.user.id));
      
      if (result.success && result.projects) {
        // Transform the result to match our store's expected format
        const transformedProjects: ProjectWithLatestThread[] = result.projects.map((project: any) => ({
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
        }));
        
        setProjects(transformedProjects);
        setError(null);
      } else {
        setError(result.error || "Failed to load projects");
      }
    } catch (err) {
      setError("An error occurred while loading projects");
      console.error("Error loading projects:", err);
    } finally {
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
    refetch: loadProjects,
  };
}
