"use client"

import "@xyflow/react/dist/style.css"
import "@krum/archboard/styles/reactflow-overrides.css"

import React, { Suspense, useState, useCallback, useEffect, useRef } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { Plus, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/langgraph/client";
import { AppLayout } from "@/components/layout/app-layout"
import { ChatInterface } from "@/components/chat/main-chat-interface"
import { useAuthContext } from "@/providers/langgraph-auth"
import { getProject } from "@/lib/actions/projects"
import { getLatestThreadForProject, createThreadInProject } from "@/lib/actions/threads"
import { isAgentRuntimeEnabled } from "@/lib/config/runtime-flags"
import type { SubAgent, TodoItem } from "@/lib/types/agent-state"
import type { Project, ProjectThread } from "@/lib/types/database"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

function ChatPageContent() {
  const { session: authSession } = useAuthContext();
  const { data: nextAuthSession } = useSession();
  const searchParams = useSearchParams();
  const router = useRouter();
  
  const projectId = searchParams.get("projectId") ? parseInt(searchParams.get("projectId")!) : null;
  const threadIdParam = searchParams.get("threadId");
  const initialMessage = searchParams.get("initialMessage");
  const agentRuntimeEnabled = isAgentRuntimeEnabled;
  
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [currentThread, setCurrentThread] = useState<ProjectThread | null>(null);
  const [threadId, setThreadId] = useState<string | null>(threadIdParam);
  const [selectedSubAgent, setSelectedSubAgent] = useState<SubAgent | null>(null);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [files, setFiles] = useState<Record<string, string>>({});
  const [isLoadingThreadState, setIsLoadingThreadState] = useState(false);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [isCreatingThread, setIsCreatingThread] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [noProjectsFound, setNoProjectsFound] = useState(false);
  
  // Background error modal state
  const [bgError, setBgError] = useState<{ title: string; message: string } | null>(null);
  
  // Idempotency: prevent double thread creation
  const isCreatingThreadRef = useRef(false);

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
        return;
      }

      setIsLoadingProject(true);
      try {
        const projectResult = await getProject(projectId, parseInt(nextAuthSession.user.id));
        
        if (projectResult.success && projectResult.project) {
          // Transform to match our expected Project type
          const project: Project = {
            id: projectResult.project.id,
            user_id: projectResult.project.user_id,
            name: projectResult.project.name,
            description: projectResult.project.description,
            status: projectResult.project.status,
            created_at: projectResult.project.created_at,
            updated_at: projectResult.project.updated_at,
            latest_thread_id: (projectResult.project as any).project_threads?.[0]?.langgraph_thread_id || null,
            langgraph_thread_count: (projectResult.project as any).project_threads?.length || 0,
            sandbox_id: projectResult.project.sandbox_id,
          };
          
          setCurrentProject(project);

          if (!agentRuntimeEnabled) {
            setCurrentThread(null);
            setThreadId(null);

            if (threadIdParam) {
              router.replace(`/chat?projectId=${projectId}`);
            }
            return;
          }
          
          // If no specific thread is requested, get the latest thread or create one
          if (!threadIdParam) {
            const latestThreadResult = await getLatestThreadForProject(projectId, parseInt(nextAuthSession.user.id));
            
            if (latestThreadResult.success && latestThreadResult.thread) {
              setCurrentThread(latestThreadResult.thread);
              setThreadId(latestThreadResult.thread.langgraph_thread_id);
              // Update URL to include the thread (preserve initialMessage if present)
              const newUrl = initialMessage 
                ? `/chat?projectId=${projectId}&threadId=${latestThreadResult.thread.langgraph_thread_id}&initialMessage=${encodeURIComponent(initialMessage)}`
                : `/chat?projectId=${projectId}&threadId=${latestThreadResult.thread.langgraph_thread_id}`;
              router.replace(newUrl);
            } else {
              // No threads exist - create one if we have an initial message (new project flow)
              // Otherwise set null and let user start fresh
              if (
                agentRuntimeEnabled &&
                initialMessage &&
                authSession?.accessToken &&
                !isCreatingThreadRef.current
              ) {
                isCreatingThreadRef.current = true;
                setIsCreatingThread(true);
                
                try {
                  // Create LangGraph thread with project_id in context
                  const langGraphClient = createClient(authSession.accessToken);
                  const newThread = await langGraphClient.threads.create();
                  
                  // Store thread metadata in database
                  const threadResult = await createThreadInProject(
                    projectId,
                    newThread.thread_id,
                    parseInt(nextAuthSession.user.id),
                    decodeURIComponent(initialMessage).slice(0, 100) + (initialMessage.length > 100 ? "..." : "")
                  );
                  
                  if (!threadResult.success) {
                    console.warn("Failed to store thread metadata:", threadResult.error);
                    // Show non-blocking error modal
                    setBgError({
                      title: "Thread Metadata Warning",
                      message: "Thread was created but metadata storage failed. Chat will work normally."
                    });
                  }
                  
                  // Update state and URL with the new thread
                  setThreadId(newThread.thread_id);
                  router.replace(`/chat?projectId=${projectId}&threadId=${newThread.thread_id}&initialMessage=${encodeURIComponent(initialMessage)}`);
                  
                } catch (error) {
                  console.error("Failed to create thread:", error);
                  setBgError({
                    title: "Thread Creation Failed",
                    message: "Could not create a conversation thread. Please try refreshing the page."
                  });
                } finally {
                  setIsCreatingThread(false);
                  isCreatingThreadRef.current = false;
                }
              } else {
                setCurrentThread(null);
                setThreadId(null);
              }
            }
          } else {
            // Find the specific thread in the project
            const thread = (projectResult.project as any).project_threads?.find(
              (t: any) => t.langgraph_thread_id === threadIdParam
            );
            
            if (thread) {
              setCurrentThread(thread);
              setThreadId(threadIdParam);
            } else {
              // Thread not found, redirect to project without thread
              router.replace(`/chat?projectId=${projectId}`);
              setCurrentThread(null);
              setThreadId(null);
            }
          }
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
    threadIdParam,
    initialMessage,
    authSession?.accessToken,
    router,
    agentRuntimeEnabled,
  ]);

  // Handle thread parameter changes separately (without reloading project)
  // Only sync from URL to state when user navigates (not during streaming)
  useEffect(() => {
    if (!agentRuntimeEnabled) return;
    if (!currentProject || !threadIdParam) return;
    
    // Skip if threadId already matches URL param (avoid loops during streaming)
    if (threadId === threadIdParam) return;
    
    // Just update the local thread state based on URL parameter
    const thread = (currentProject as any).project_threads?.find(
      (t: any) => t.langgraph_thread_id === threadIdParam
    );
    
    if (thread) {
      setCurrentThread(thread);
      setThreadId(threadIdParam);
    }
  }, [threadIdParam, currentProject, threadId, agentRuntimeEnabled]);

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
    
    // Don't use threadId in closure to keep callback stable during streaming
    const newThreadId = typeof value === 'function' ? value(null) : value;
    
    if (newThreadId) {
      // Use replace to avoid history spam, scroll: false to prevent jumps
      router.replace(`/chat?projectId=${projectId}&threadId=${newThreadId}`, { scroll: false });
    }
  }, [projectId, router, agentRuntimeEnabled]);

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

  // Show thread creation loading state
  if (isCreatingThread) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-full">
          <div className="text-center">
            <div className="animate-spin h-8 w-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-4"></div>
            <p className="text-muted-foreground">Setting up conversation...</p>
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
      {/* Background Error Modal - non-blocking */}
      <Dialog open={!!bgError} onOpenChange={() => setBgError(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-yellow-500" />
              {bgError?.title}
            </DialogTitle>
            <DialogDescription>
              {bgError?.message}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setBgError(null)}>
              Dismiss
            </Button>
          </div>
        </DialogContent>
      </Dialog>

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
        initialMessage={initialMessage}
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
