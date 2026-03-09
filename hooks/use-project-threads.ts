"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getProjectThreads } from "@/lib/actions/threads";
import type { ProjectThread } from "@/lib/types/database";

const THREADS_CACHE_TTL_MS = 10_000;
const threadsInFlightByProject = new Map<string, Promise<ProjectThread[]>>();
const threadsCacheByProject = new Map<
  string,
  { timestamp: number; data: ProjectThread[] }
>();

export function useProjectThreads(projectId: number | null) {
  const { data: session } = useSession();
  const [threads, setThreads] = useState<ProjectThread[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadThreads = async (id: number, options?: { force?: boolean }) => {
    if (!session?.user?.id) {
      setError("User not authenticated");
      return;
    }

    const userId = parseInt(session.user.id);
    const requestKey = `${userId}:${id}`;
    const shouldForce = options?.force === true;

    const cached = threadsCacheByProject.get(requestKey);
    if (
      !shouldForce &&
      cached &&
      Date.now() - cached.timestamp < THREADS_CACHE_TTL_MS
    ) {
      setThreads(cached.data);
      setError(null);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const existingInFlight = threadsInFlightByProject.get(requestKey);
      const request =
        existingInFlight ??
        (async (): Promise<ProjectThread[]> => {
          const result = await getProjectThreads(id, userId);
          if (!result.success || !result.threads) {
            throw new Error(result.error || "Failed to load threads");
          }
          // API returns Thread[] where created_at is string; map to ProjectThread (Date | null)
          return result.threads.map((t) => ({
            id: t.id,
            project_id: t.project_id,
            langgraph_thread_id: t.langgraph_thread_id,
            title: t.title,
            is_latest: t.is_latest,
            created_at: t.created_at ? new Date(t.created_at) : null,
            last_message_at: t.last_message_at ? new Date(t.last_message_at) : null,
          }));
        })();

      if (!existingInFlight) {
        threadsInFlightByProject.set(requestKey, request);
      }

      const nextThreads = await request;
      threadsCacheByProject.set(requestKey, {
        timestamp: Date.now(),
        data: nextThreads,
      });
      setThreads(nextThreads);
    } catch (err) {
      setError("An error occurred while loading threads");
      setThreads([]);
      console.error("Error loading threads:", err);
    } finally {
      threadsInFlightByProject.delete(requestKey);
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
    refetch: () => projectId && loadThreads(projectId, { force: true }),
  };
}
