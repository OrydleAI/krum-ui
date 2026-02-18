"use client"

import "@xyflow/react/dist/style.css"
import "@krum/archboard/styles/reactflow-overrides.css"

import React, { Suspense, useState, useCallback, useEffect, useRef } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/langgraph/client";
import { AppLayout } from "@/components/layout/app-layout"
import { ChatInterface } from "@/components/chat/main-chat-interface"
import { useAuthContext } from "@/providers/langgraph-auth"
import { getProject } from "@/lib/actions/projects"
import { getLatestThreadForProject } from "@/lib/actions/threads"
import { isAgentRuntimeEnabled } from "@/lib/config/runtime-flags"
import type { SubAgent, TodoItem } from "@/lib/types/agent-state"
import type { Project, ProjectThread } from "@/lib/types/database"
import { useProjectStore } from "@/lib/stores/app-store"
import {
  buildInitialSentStorageKey,
  buildPendingInitialStorageKey,
  hashInitialMessage,
  normalizeInitialMessage,
  type PendingInitialMessagePayload,
} from "@/lib/utils/initial-message"

function ChatPageContent() {
  const { session: authSession } = useAuthContext();
  const { data: nextAuthSession } = useSession();
  const searchParams = useSearchParams();
  const router = useRouter();
  
  const projectId = searchParams.get("projectId") ? parseInt(searchParams.get("projectId")!) : null;
  const threadIdParam = searchParams.get("threadId");
  const agentRuntimeEnabled = isAgentRuntimeEnabled;
  const pendingInitialMessages = useProjectStore((state) => state.pendingInitialMessages);
  const setPendingInitialMessage = useProjectStore((state) => state.setPendingInitialMessage);
  const clearPendingInitialMessage = useProjectStore((state) => state.clearPendingInitialMessage);
  
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [currentThread, setCurrentThread] = useState<ProjectThread | null>(null);
  const [projectThreads, setProjectThreads] = useState<ProjectThread[]>([]);
  const [threadId, setThreadId] = useState<string | null>(threadIdParam);
  const [selectedSubAgent, setSelectedSubAgent] = useState<SubAgent | null>(null);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [files, setFiles] = useState<Record<string, string>>({});
  const [isLoadingThreadState, setIsLoadingThreadState] = useState(false);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [noProjectsFound, setNoProjectsFound] = useState(false);
  
  const initialThreadResolutionRef = useRef<number | null>(null);
  const threadIdRef = useRef<string | null>(threadId);

  useEffect(() => {
    threadIdRef.current = threadId;
  }, [threadId]);

  const toDateOrNull = useCallback((value: string | Date | null | undefined): Date | null => {
    if (!value) return null;
    return value instanceof Date ? value : new Date(value);
  }, []);

  const toProjectThread = useCallback(
    (thread: any): ProjectThread => ({
      id: thread.id,
      project_id: thread.project_id,
      langgraph_thread_id: thread.langgraph_thread_id,
      title: thread.title ?? null,
      is_latest: thread.is_latest ?? null,
      created_at: toDateOrNull(thread.created_at),
      last_message_at: toDateOrNull(thread.last_message_at),
    }),
    [toDateOrNull],
  );

  const normalizeProjectThreads = useCallback((project: any): ProjectThread[] => {
    const rawThreads = Array.isArray(project?.threads)
      ? project.threads
      : Array.isArray(project?.project_threads)
        ? project.project_threads
        : [];

    return rawThreads.map(toProjectThread);
  }, [toProjectThread]);

  const replaceChatUrlIfNeeded = useCallback(
    (
      nextProjectId: number,
      nextThreadId: string | null,
      options?: { scroll?: boolean },
    ) => {
      const currentParams = new URLSearchParams();
      if (projectId) currentParams.set("projectId", String(projectId));
      if (threadIdParam) currentParams.set("threadId", threadIdParam);
      const currentUrl = `/chat?${currentParams.toString()}`;

      const nextParams = new URLSearchParams();
      nextParams.set("projectId", String(nextProjectId));
      if (nextThreadId) nextParams.set("threadId", nextThreadId);
      const nextUrl = `/chat?${nextParams.toString()}`;

      if (nextUrl === currentUrl) {
        return;
      }

      if (options?.scroll === false) {
        router.replace(nextUrl, { scroll: false });
      } else {
        router.replace(nextUrl);
      }
    },
    [projectId, router, threadIdParam],
  );

  // Handle default /chat routing - redirect to most recent project
  useEffect(() => {
    const handleDefaultRouting = async () => {
      if (projectId || !nextAuthSession?.user?.id) return;
      
      setIsLoadingProject(true);
      try {
        const { getUserProjects } = await import("@/lib/actions/projects");
        const result = await getUserProjects(parseInt(nextAuthSession.user.id));
        
        if (result.success && result.projects && result.projects.length > 0) {
          // Redirect to the most recently updated project
          const mostRecentProject = result.projects[0]; // getUserProjects returns ordered by updated_at desc
          router.replace(`/chat?projectId=${mostRecentProject.id}`);
        } else {
          // No projects exist, show onboarding
          setNoProjectsFound(true);
        }
      } catch (error) {
        console.error("Error loading projects for default routing:", error);
        setNoProjectsFound(true);
      } finally {
        setIsLoadingProject(false);
      }
    };

    handleDefaultRouting();
  }, [projectId, nextAuthSession?.user?.id, router]);

  // Load project data when projectId changes
  useEffect(() => {
    const loadProject = async () => {
      if (!projectId || !nextAuthSession?.user?.id) {
        setCurrentProject(null);
        setCurrentThread(null);
        setProjectThreads([]);
        setThreadId(null);
        initialThreadResolutionRef.current = null;
        return;
      }

      setIsLoadingProject(true);
      try {
        const projectResult = await getProject(projectId, parseInt(nextAuthSession.user.id));
        
        if (projectResult.success && projectResult.project) {
          const normalizedThreads = normalizeProjectThreads(projectResult.project);
          const latestThreadIdFromThreads =
            normalizedThreads.find((thread) => Boolean(thread.is_latest))
              ?.langgraph_thread_id ?? null;

          // Transform to match our expected Project type
          const project: Project = {
            id: projectResult.project.id,
            user_id: projectResult.project.user_id,
            name: projectResult.project.name,
            description: projectResult.project.description,
            status: projectResult.project.status,
            created_at: toDateOrNull(projectResult.project.created_at),
            updated_at: toDateOrNull(projectResult.project.updated_at),
            latest_thread_id: projectResult.project.latest_thread_id || latestThreadIdFromThreads,
            langgraph_thread_count:
              projectResult.project.langgraph_thread_count ?? normalizedThreads.length,
            sandbox_id: projectResult.project.sandbox_id,
          };
          
          setCurrentProject(project);
          setProjectThreads(normalizedThreads);
          initialThreadResolutionRef.current = null;
        } else {
          // Project not found or access denied
          router.push("/");
        }
      } catch (error) {
        console.error("Error loading project:", error);
        router.push("/");
      } finally {
        setIsLoadingProject(false);
      }
    };

    loadProject();
  }, [
    projectId,
    nextAuthSession?.user?.id,
    router,
    normalizeProjectThreads,
  ]);

  // Resolve URL thread parameter against current project thread list
  useEffect(() => {
    const resolveThreadState = async () => {
      if (!projectId || !nextAuthSession?.user?.id || !currentProject) {
        return;
      }

      if (!agentRuntimeEnabled) {
        setCurrentThread(null);
        setThreadId(null);
        if (threadIdParam) {
          replaceChatUrlIfNeeded(projectId, null);
        }
        return;
      }

      if (threadIdParam) {
        const matchedThread = projectThreads.find(
          (thread) => thread.langgraph_thread_id === threadIdParam,
        );

        if (matchedThread) {
          setCurrentThread(matchedThread);
          setThreadId(threadIdParam);
          return;
        }

        // Keep URL thread as source-of-truth to avoid overriding a newly created
        // thread while metadata/indexing catches up.
        setCurrentThread(null);
        setThreadId(threadIdParam);
        return;
      }

      if (projectThreads.length > 0) {
        const latestThread =
          projectThreads.find((thread) => Boolean(thread.is_latest)) || projectThreads[0];
        if (latestThread) {
          setCurrentThread(latestThread);
          setThreadId(latestThread.langgraph_thread_id);
          replaceChatUrlIfNeeded(projectId, latestThread.langgraph_thread_id);
          return;
        }
      }

      if (initialThreadResolutionRef.current === projectId) {
        return;
      }
      initialThreadResolutionRef.current = projectId;

      const latestThreadResult = await getLatestThreadForProject(
        projectId,
        parseInt(nextAuthSession.user.id),
      );
      if (latestThreadResult.success && latestThreadResult.thread) {
        const latestThread = toProjectThread(latestThreadResult.thread);
        setCurrentThread(latestThread);
        setProjectThreads((prev) => {
          const exists = prev.some(
            (thread) =>
              thread.langgraph_thread_id === latestThread.langgraph_thread_id,
          );
          if (exists) return prev;
          return [...prev, latestThread];
        });
        setThreadId(latestThread.langgraph_thread_id);
        replaceChatUrlIfNeeded(projectId, latestThread.langgraph_thread_id);
        return;
      }

      setCurrentThread(null);
      setThreadId(null);
    };

    resolveThreadState();
  }, [
    agentRuntimeEnabled,
    currentProject,
    nextAuthSession?.user?.id,
    projectId,
    projectThreads,
    replaceChatUrlIfNeeded,
    threadIdParam,
    toProjectThread,
  ]);

  // When the threadId changes, fetch the thread state from the graph server
  useEffect(() => {
    const fetchThreadState = async () => {
      if (!agentRuntimeEnabled) {
        setTodos([])
        setFiles({})
        setAuthError(null)
        setIsLoadingThreadState(false)
        return
      }

      if (!threadId || !authSession?.accessToken) {
        setTodos([])
        setFiles({})
        setIsLoadingThreadState(false)
        return
      }
      
      setIsLoadingThreadState(true)
      try {
        const client = createClient(authSession.accessToken);
        // Get thread state with project_id in context
        const state = await client.threads.getState(threadId);

        if (state.values) {
          const currentState = state.values as {
            todos?: TodoItem[];
            files?: Record<string, string>;
          };
          setTodos(currentState.todos || []);
          setFiles(currentState.files || {});
        }
        console.log('Fetched thread state for:', threadId)
      } catch (error: any) {
        console.error("Failed to fetch thread state:", error)
        
        // Handle authentication errors
        if (error.status === 401 || error.message?.includes('auth')) {
          setAuthError("Authentication failed. Please refresh and try again.")
        } else if (error.status === 403) {
          setAuthError("Access denied. Please check your permissions.")
        } else {
          setAuthError("Failed to connect to the server.")
        }
        
        setTodos([])
        setFiles({})
      } finally {
        setIsLoadingThreadState(false)
      }
    }
    fetchThreadState()
  }, [threadId, authSession?.accessToken, agentRuntimeEnabled]);

  const pendingInitialPayload =
    threadId ? pendingInitialMessages[threadId] ?? null : null;

  const loadPendingPayloadFromSession = useCallback((targetThreadId: string) => {
    try {
      const raw = window.sessionStorage.getItem(buildPendingInitialStorageKey(targetThreadId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PendingInitialMessagePayload;
      if (!parsed?.threadId || !parsed?.message || !parsed?.messageHash) return null;
      if (parsed.threadId !== targetThreadId) return null;
      return parsed;
    } catch (error) {
      console.warn("Failed to parse pending initial payload from sessionStorage", error);
      return null;
    }
  }, []);

  const clearPendingPayload = useCallback((targetThreadId: string) => {
    clearPendingInitialMessage(targetThreadId);
    window.sessionStorage.removeItem(buildPendingInitialStorageKey(targetThreadId));
  }, [clearPendingInitialMessage]);

  const checkInitialMessagePersisted = useCallback(async (payload: PendingInitialMessagePayload) => {
    if (!authSession?.accessToken) return false;

    try {
      const client = createClient(authSession.accessToken);
      const state = await client.threads.getState(payload.threadId);
      const stateMessages = ((state.values as any)?.messages ?? []) as Array<{ type?: string; role?: string; content?: unknown }>;
      const targetHash = payload.messageHash;

      return stateMessages.some((message) => {
        const messageType = (message.type ?? message.role ?? "").toLowerCase();
        if (messageType !== "human") return false;
        const content =
          typeof message.content === "string"
            ? message.content
            : Array.isArray(message.content)
              ? message.content
                  .map((chunk: any) => (typeof chunk?.text === "string" ? chunk.text : ""))
                  .join("")
              : "";

        return hashInitialMessage(normalizeInitialMessage(content)) === targetHash;
      });
    } catch (error) {
      console.warn("Failed to reconcile initial message from thread state", error);
      return false;
    }
  }, [authSession?.accessToken]);

  useEffect(() => {
    if (!threadId) return;
    if (pendingInitialPayload) return;

    const sessionPayload = loadPendingPayloadFromSession(threadId);
    if (!sessionPayload) return;

    if (projectId && sessionPayload.projectId !== projectId) {
      window.sessionStorage.removeItem(buildPendingInitialStorageKey(threadId));
      return;
    }

    setPendingInitialMessage(sessionPayload);
  }, [
    loadPendingPayloadFromSession,
    pendingInitialPayload,
    projectId,
    setPendingInitialMessage,
    threadId,
  ]);

  useEffect(() => {
    const reconcilePendingInitial = async () => {
      if (!threadId || !pendingInitialPayload) return;

      const sentKey = buildInitialSentStorageKey(
        pendingInitialPayload.threadId,
        pendingInitialPayload.messageHash,
      );
      const alreadySentInSession = window.sessionStorage.getItem(sentKey) === "1";
      if (alreadySentInSession) {
        clearPendingPayload(threadId);
        return;
      }

      const persisted = await checkInitialMessagePersisted(pendingInitialPayload);
      if (!persisted) return;

      window.sessionStorage.setItem(sentKey, "1");
      clearPendingPayload(threadId);
    };

    void reconcilePendingInitial();
  }, [checkInitialMessagePersisted, clearPendingPayload, pendingInitialPayload, threadId]);

  const handleInitialDispatchSuccess = useCallback((payload: PendingInitialMessagePayload) => {
    const sentKey = buildInitialSentStorageKey(payload.threadId, payload.messageHash);
    window.sessionStorage.setItem(sentKey, "1");
    clearPendingPayload(payload.threadId);
  }, [clearPendingPayload]);

  const handleNewThread = useCallback(async () => {
    if (!agentRuntimeEnabled) {
      return;
    }

    if (!projectId || !nextAuthSession?.user?.id) {
      return;
    }

    try {
      // Create a new thread in LangGraph
      const langGraphClient = createClient(authSession?.accessToken || '');
      const newThread = await langGraphClient.threads.create();
      
      // Store the thread metadata in our database
      const result = await createThreadInProject(
        projectId,
        newThread.thread_id,
        parseInt(nextAuthSession.user.id),
        "New Thread"
      );

      if (result.success) {
        // Navigate to the new thread
        router.push(`/chat?projectId=${projectId}&threadId=${newThread.thread_id}`);
        
        // Reset state
        setSelectedSubAgent(null);
        setTodos([]);
        setFiles({});
        setAuthError(null);
      } else {
        console.error("Failed to create thread:", result.error);
      }
    } catch (error) {
      console.error("Error creating new thread:", error);
    }
  }, [
    projectId,
    nextAuthSession?.user?.id,
    authSession?.accessToken,
    router,
    agentRuntimeEnabled,
  ]);

  const handleThreadIdChange = useCallback((value: string | ((old: string | null) => string | null) | null) => {
    if (!agentRuntimeEnabled) return;
    if (!projectId) return;
    
    const currentThreadId = threadIdRef.current;
    const newThreadId = typeof value === 'function' ? value(currentThreadId) : value;
    
    if (!newThreadId) return;
    if (newThreadId === threadIdParam) return;

    setThreadId(newThreadId);
    replaceChatUrlIfNeeded(projectId, newThreadId, { scroll: false });
  }, [agentRuntimeEnabled, projectId, replaceChatUrlIfNeeded, threadIdParam]);

  const handleTodosUpdate = useCallback((newTodos: TodoItem[]) => {
    setTodos(newTodos)
  }, [])

  const handleFilesUpdate = useCallback((newFiles: Record<string, string>) => {
    setFiles(newFiles)
  }, [])

  // Show loading state while project is loading
  if (isLoadingProject) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-full">
          <div className="text-center">
            <div className="animate-spin h-8 w-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
            <p className="text-muted-foreground">
              Loading project...
            </p>
          </div>
        </div>
      </AppLayout>
    );
  }

  // Show onboarding if user has no projects
  if (noProjectsFound) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-full">
          <div className="text-center max-w-md">
            <div className="mb-6">
              <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                <Plus className="h-8 w-8 text-primary" />
              </div>
              <h2 className="text-2xl font-semibold mb-2">Create Your First Project</h2>
              <p className="text-muted-foreground mb-6">
                Projects help you organize your conversations and workflows. Start by creating your first project to begin chatting with Krum AI.
              </p>
            </div>
            <Button 
              onClick={() => router.push("/")}
              size="lg"
              className="w-full"
            >
              <Plus className="h-4 w-4 mr-2" />
              Create New Project
            </Button>
          </div>
        </div>
      </AppLayout>
    );
  }

  // Show message if no project is selected
  if (!projectId || !currentProject) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-full">
          <div className="text-center">
            <h2 className="text-xl font-semibold mb-2">No Project Selected</h2>
            <p className="text-muted-foreground">Please select a project from the sidebar to start chatting.</p>
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <ChatInterface 
        threadId={threadId}
        selectedSubAgent={selectedSubAgent}
        setThreadId={handleThreadIdChange}
        setSelectedSubAgent={setSelectedSubAgent}
        onTodosUpdate={handleTodosUpdate}
        onFilesUpdate={handleFilesUpdate}
        onNewThread={handleNewThread}
        isLoadingThreadState={isLoadingThreadState}
        todos={todos}
        files={files}
        authError={authError}
        currentProject={currentProject}
        currentThread={currentThread}
        pendingInitialPayload={pendingInitialPayload}
        checkInitialMessagePersisted={checkInitialMessagePersisted}
        onInitialDispatchSuccess={handleInitialDispatchSuccess}
        agentRuntimeEnabled={agentRuntimeEnabled}
      />
    </AppLayout>
  )
}

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <main className="p-6">
          <p className="text-sm text-muted-foreground">Loading chat...</p>
        </main>
      }
    >
      <ChatPageContent />
    </Suspense>
  )
}
