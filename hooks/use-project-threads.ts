"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getProjectThreads } from "@/lib/actions/threads";
import type { ProjectThread } from "@/lib/types/database";

export function useProjectThreads(projectId: number | null) {
  const { data: session } = useSession();
  const [threads, setThreads] = useState<ProjectThread[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadThreads = async (id: number) => {
    if (!session?.user?.id) {
      setError("User not authenticated");
      return;
    }

    try {
      setLoading(true);
      setError(null);
      
      const result = await getProjectThreads(id, parseInt(session.user.id));
      
      if (result.success && result.threads) {
        setThreads(result.threads);
      } else {
        setError(result.error || "Failed to load threads");
        setThreads([]);
      }
    } catch (err) {
      setError("An error occurred while loading threads");
      setThreads([]);
      console.error("Error loading threads:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId && session?.user?.id) {
      loadThreads(projectId);
    } else {
      setThreads([]);
      setLoading(false);
    }
  }, [projectId, session?.user?.id]);

  return {
    threads,
    loading,
    error,
    refetch: () => projectId && loadThreads(projectId),
  };
}
