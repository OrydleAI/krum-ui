"use client"

import React, { useState, useRef, useEffect, useCallback, useMemo, FormEvent } from "react"
import {
  Send,
  Plus,
  Zap,
  GripVertical,
  RotateCcw,
  ChevronDown,
  User,
  Settings,
  LogOut,
  FolderOpen,
  PauseCircle,
  AlertTriangle,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react"
import dynamic from "next/dynamic"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ChatMessage } from "./chat-messages"
import { SandboxFileExplorer } from "@/components/file-system/sandbox-file-explorer"
import { TodoList } from "./todo-list"
import { TodoPanel } from "./todo-panel"
import { SubAgentPanel } from "./sub-agent-panel"
import { ScrumTab } from "./scrum-tab"
import { PreviewTab } from "./preview-tab"
import { CurrentAgentIndicator } from "./current-agent-indicator"
import { ApprovalCheckpointCard } from "./approval-checkpoint"
import { useProjectStore, useUIStore, useAgentStore } from "@/lib/stores/app-store"
import { useFileSystemStore } from "@/lib/stores/file-system-store"
import type { TodoItem, SubAgent, ApprovalCheckpoint, ToolCall } from "@/lib/types/agent-state"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { useChat } from "../../hooks/useChat";
import { useAgentState } from "@/hooks/use-agent-state"
import { useProjects } from "@/hooks/use-projects"
import { useProjectThreads } from "@/hooks/use-project-threads"
import { useSession, signOut } from "next-auth/react"
import { formatDistanceToNow } from "date-fns"
import type { Project, ProjectThread } from "@/lib/types/database";
import { isFileOperationTool, parseFileOperation } from "@/lib/utils/file-tree-sync";
import {
  type PendingInitialMessagePayload,
} from "@/lib/utils/initial-message";

const LazyArchTab = dynamic(
  () => import("./arch-tab").then((mod) => mod.ArchTab),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Loading Arch tab...
      </div>
    ),
  }
);

interface ChatInterfaceProps {
  threadId: string | null;
  selectedSubAgent: SubAgent | null;
  setThreadId: (
    value: string | ((old: string | null) => string | null) | null,
  ) => void;
  setSelectedSubAgent: (subAgent: SubAgent | null) => void;
  onTodosUpdate: (todos: TodoItem[]) => void;
  onFilesUpdate: (files: Record<string, string>) => void;
  onNewThread: () => void;
  isLoadingThreadState: boolean;
  todos: TodoItem[];
  files: Record<string, string>;
  authError?: string | null;
  currentProject?: Project | null;
  currentThread?: ProjectThread | null;
  pendingInitialPayload?: PendingInitialMessagePayload | null;
  checkInitialMessagePersisted?: (payload: PendingInitialMessagePayload) => Promise<boolean>;
  onInitialDispatchSuccess?: (payload: PendingInitialMessagePayload) => void;
  onInitialDispatchFailure?: (payload: PendingInitialMessagePayload) => void;
  agentRuntimeEnabled: boolean;
}

function buildInitialDispatchKey(payload: PendingInitialMessagePayload): string {
  return `${payload.threadId}:${payload.messageHash}`;
}

export const ChatInterface = React.memo<ChatInterfaceProps>(
  ({
    threadId,
    selectedSubAgent,
    setThreadId,
    setSelectedSubAgent,
    onTodosUpdate,
    onFilesUpdate,
    onNewThread,
    isLoadingThreadState,
    todos,
    files,
    authError,
    currentProject,
    currentThread,
    pendingInitialPayload,
    checkInitialMessagePersisted,
    onInitialDispatchSuccess,
    onInitialDispatchFailure,
    agentRuntimeEnabled,
  }) => {
  const { toast } = useToast()
  const { activeProject } = useProjectStore()
  const initialDispatchStateByKey = useProjectStore((state) => state.initialDispatchStateByKey)
  const claimInitialDispatch = useProjectStore((state) => state.claimInitialDispatch)
  const setInitialDispatchState = useProjectStore((state) => state.setInitialDispatchState)
  const clearInitialDispatchState = useProjectStore((state) => state.clearInitialDispatchState)
  const { activeTab, setActiveTab } = useUIStore()
  const { workflowStep, setWorkflowStep } = useAgentStore()
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const initialDispatchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialDispatchAttemptedHashRef = useRef<string | null>(null);
  
  // Session and navigation
  const { data: session } = useSession()
  const router = useRouter()
  
  // Projects and threads data
  const { projects, loading: projectsLoading, refetch: refetchProjects } = useProjects()
  const { threads, loading: threadsLoading } = useProjectThreads(currentProject?.id || null)

  // URL state management for thread persistence
  const [input, setInput] = useState("")
  const [leftPanelWidth, setLeftPanelWidth] = useState(35)
  const [isDragging, setIsDragging] = useState(false)
  const [isChatPanelCollapsed, setIsChatPanelCollapsed] = useState(false)
  const [initialDispatchError, setInitialDispatchError] = useState<string | null>(null)
  
  // Files and todos state from agent memory
  const [agentFiles, setAgentFiles] = useState<Record<string, string>>({})
  const [agentTodos, setAgentTodos] = useState<TodoItem[]>([])
  const [agentSubAgents, setAgentSubAgents] = useState<SubAgent[]>([])
  const [agentToolCalls, setAgentToolCalls] = useState<ToolCall[]>([])
  const [subAgentPanelOpen, setSubAgentPanelOpen] = useState(false)
  const [isThreadHistoryOpen, setIsThreadHistoryOpen] = useState(false);

  // Enhanced useChat hook with interrupt support and processed tool calls
  const {
    messages, 
    processedMessages,
    allToolCalls,
    isLoading, 
    sendMessage, 
    stopStream,
    resumeWorkflow,
    isStopped,
    chatError, 
    lastMessage, 
    retryConnection, 
    isRetrying,
    // Interrupt/Approval state
    pendingInterrupt,
    approvalCheckpoints,
    isWaitingApproval,
    approveInterrupt,
    rejectInterrupt,
    getPendingCheckpoint,
    // Agent state
    currentAgent: chatCurrentAgent,
    streamState,
    // Single tool call pattern - current file being worked on
    pendingToolCall,
    lastCreatedRun,
  } = useChat(
      agentRuntimeEnabled ? threadId : null,
      agentRuntimeEnabled ? setThreadId : () => {},
      onTodosUpdate,
      onFilesUpdate,
      agentRuntimeEnabled ? currentProject?.id : null, // Pass project_id for sandbox tools
      agentRuntimeEnabled,
    );
  
  // Use agent state hook for additional state extraction
  const agentState = useAgentState(
    streamState,
    isLoading,
    pendingInterrupt
  );
  const isRuntimeDisabled = !agentRuntimeEnabled;

  // Get pending approval checkpoint for display
  const pendingCheckpoint = useMemo(() => {
    return approvalCheckpoints.find(cp => cp.status === "pending") || null;
  }, [approvalCheckpoints]);

  // Handle approval of checkpoint
  const handleApproveCheckpoint = useCallback(async (checkpointId: string, feedback?: string) => {
    try {
      await approveInterrupt(feedback);
      toast({
        title: "Approved",
        description: "Agent output approved. Continuing workflow...",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to approve. Please try again.",
        variant: "destructive",
      });
    }
  }, [approveInterrupt, toast]);

  // Handle rejection of checkpoint
  const handleRejectCheckpoint = useCallback(async (checkpointId: string, feedback: string) => {
    try {
      await rejectInterrupt(feedback);
      toast({
        title: "Rejected",
        description: "Agent will retry with your feedback.",
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to reject. Please try again.",
        variant: "destructive",
      });
    }
  }, [rejectInterrupt, toast]);

  const clearInitialDispatchTimer = useCallback(() => {
    if (initialDispatchTimeoutRef.current) {
      clearTimeout(initialDispatchTimeoutRef.current)
      initialDispatchTimeoutRef.current = null
    }
  }, [])

  const dispatchKey = useMemo(
    () => (pendingInitialPayload ? buildInitialDispatchKey(pendingInitialPayload) : null),
    [pendingInitialPayload],
  )
  const initialDispatchStatus = dispatchKey
    ? (initialDispatchStateByKey[dispatchKey] ?? "idle")
    : "idle"

  const markInitialDispatchSent = useCallback((payload: PendingInitialMessagePayload) => {
    clearInitialDispatchTimer()
    setInitialDispatchState(buildInitialDispatchKey(payload), "sent")
    setInitialDispatchError(null)
    onInitialDispatchSuccess?.(payload)
  }, [clearInitialDispatchTimer, onInitialDispatchSuccess, setInitialDispatchState])

  const dispatchPendingInitialMessage = useCallback(async () => {
    if (!agentRuntimeEnabled || !threadId || !pendingInitialPayload) return
    if (threadId !== pendingInitialPayload.threadId) return

    const pendingDispatchKey = buildInitialDispatchKey(pendingInitialPayload);
    if (!claimInitialDispatch(pendingDispatchKey)) return

    setInitialDispatchError(null)
    initialDispatchAttemptedHashRef.current = pendingInitialPayload.messageHash

    try {
      const persisted = await (checkInitialMessagePersisted?.(pendingInitialPayload) ?? Promise.resolve(false))
      if (persisted) {
        markInitialDispatchSent(pendingInitialPayload)
        return
      }
    } catch (error) {
      console.warn("Initial dispatch preflight reconciliation failed:", error)
    }

    sendMessage(pendingInitialPayload.message, { streamResumable: true })

    clearInitialDispatchTimer()
    initialDispatchTimeoutRef.current = setTimeout(async () => {
      const stillPending = initialDispatchAttemptedHashRef.current === pendingInitialPayload.messageHash
      if (!stillPending) return

      try {
        const persisted = await (checkInitialMessagePersisted?.(pendingInitialPayload) ?? Promise.resolve(false))
        if (persisted) {
          markInitialDispatchSent(pendingInitialPayload)
          return
        }
      } catch (error) {
        console.warn("Initial dispatch timeout reconciliation failed:", error)
      }

      setInitialDispatchState(pendingDispatchKey, "failed")
      setInitialDispatchError("Initial message dispatch timed out. Retry from chat.")
      onInitialDispatchFailure?.(pendingInitialPayload)
    }, 12000)
  }, [
    agentRuntimeEnabled,
    claimInitialDispatch,
    checkInitialMessagePersisted,
    clearInitialDispatchTimer,
    markInitialDispatchSent,
    onInitialDispatchFailure,
    pendingInitialPayload,
    sendMessage,
    setInitialDispatchState,
    threadId,
  ])

  useEffect(() => {
    if (!pendingInitialPayload || !threadId || threadId !== pendingInitialPayload.threadId) {
      setInitialDispatchError(null)
      initialDispatchAttemptedHashRef.current = null
      clearInitialDispatchTimer()
      return
    }

    if (initialDispatchStatus === "idle") {
      void dispatchPendingInitialMessage()
    }
  }, [clearInitialDispatchTimer, dispatchPendingInitialMessage, initialDispatchStatus, pendingInitialPayload, threadId])

  useEffect(() => {
    if (!pendingInitialPayload || !threadId) return
    if (initialDispatchStatus !== "dispatching") return
    if (!lastCreatedRun) return
    if (lastCreatedRun.threadId !== threadId) return
    if (initialDispatchAttemptedHashRef.current !== pendingInitialPayload.messageHash) return

    markInitialDispatchSent(pendingInitialPayload)
  }, [initialDispatchStatus, lastCreatedRun, markInitialDispatchSent, pendingInitialPayload, threadId])

  useEffect(() => {
    return () => {
      clearInitialDispatchTimer()
    }
  }, [clearInitialDispatchTimer])

  // Update handleRetry function to use connection retry for connection errors, message retry for message errors
  const handleRetry = useCallback(() => {
    if (chatError && (
      chatError.includes('network') || 
      chatError.includes('Network') ||
      chatError.includes('connection') ||
      chatError.includes('deployment') ||
      chatError.includes('fetch')
    )) {
      // Connection error - retry connection
      retryConnection();
    } else if (lastMessage) {
      // Message error - retry last message
      sendMessage(lastMessage);
    } else {
      // Generic retry - try connection retry
      retryConnection();
    }
  }, [chatError, lastMessage, sendMessage, retryConnection]);

  const handleRetryInitialDispatch = useCallback(async () => {
    if (!pendingInitialPayload) return

    try {
      const persisted = await (checkInitialMessagePersisted?.(pendingInitialPayload) ?? Promise.resolve(false))
      if (persisted) {
        markInitialDispatchSent(pendingInitialPayload)
        return
      }
    } catch (error) {
      console.warn("Initial dispatch retry reconciliation failed:", error)
    }

    clearInitialDispatchState(buildInitialDispatchKey(pendingInitialPayload))
    setInitialDispatchError(null)
  }, [
    checkInitialMessagePersisted,
    clearInitialDispatchState,
    markInitialDispatchSent,
    pendingInitialPayload,
  ])

  // Handle sub-agent selection and panel opening
  const handleSelectSubAgent = useCallback((subAgent: SubAgent) => {
    setSelectedSubAgent(subAgent);
    setSubAgentPanelOpen(true);
  }, [setSelectedSubAgent]);

  // Navigation handlers
  const handleNewProject = () => {
    router.push("/")
  }

  const toggleChatPanel = useCallback(() => {
    setIsChatPanelCollapsed((prev) => !prev);
  }, []);

  const handleProjectSelect = (projectId: number) => {
    router.push(`/chat?projectId=${projectId}`)
  }

  useEffect(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInput(e.target.value)
  }

  const handleSubmit = useCallback(
      (e: FormEvent) => {
        e.preventDefault();
        if (isRuntimeDisabled) return;
        if (!threadId) return;
        const messageText = input.trim();
        if (!messageText || isLoading) return;
        sendMessage(messageText);
        setInput("");
      },
      [input, isLoading, sendMessage, isRuntimeDisabled, threadId],
    );

  const handleStopStream = useCallback(() => {
    stopStream();
    toast({
      title: "Agent Stopped",
      description: "Workflow has been paused. Click Resume to continue.",
    });
  }, [stopStream, toast]);

  const handleResumeWorkflow = useCallback(() => {
    resumeWorkflow();
    toast({
      title: "Resuming Workflow",
      description: "Continuing from where we left off...",
    });
  }, [resumeWorkflow, toast]);

  const handleNewThread = useCallback(() => {
      if (isRuntimeDisabled) {
        return;
      }
      // Cancel any ongoing thread when creating new thread
      if (isLoading) {
        stopStream();
      }
      setIsThreadHistoryOpen(false);
      onNewThread();
    }, [isLoading, stopStream, onNewThread, isRuntimeDisabled]);

    const handleThreadSelect = useCallback(
      (id: string) => {
        setThreadId(id);
        setIsThreadHistoryOpen(false);
      },
      [setThreadId],
    );

    const toggleThreadHistory = useCallback(() => {
      setIsThreadHistoryOpen((prev) => !prev);
    }, []);

    const hasMessages = messages.length > 0;
    const hasPendingInitialForThread =
      Boolean(pendingInitialPayload) &&
      Boolean(threadId) &&
      pendingInitialPayload?.threadId === threadId;
    const showInitialDispatchLoader =
      hasPendingInitialForThread &&
      initialDispatchStatus === "dispatching" &&
      processedMessages.length === 0;

  // File operation queue for optimistic tree updates
  const { queueFileOperation, clearFileOperations } = useFileSystemStore();
  const processedToolCallIdsRef = useRef<Set<string>>(new Set());

  // Watch for completed file operation tool calls and queue updates
  // Uses allToolCalls from useChat which properly tracks tool call status
  useEffect(() => {
    if (isRuntimeDisabled) return;
    if (!currentProject?.sandbox_id) return;
    
    const sandboxId = currentProject.sandbox_id;
    
    // Process all tool calls from the hook
    for (const toolCall of allToolCalls) {
      // Skip if already processed
      if (processedToolCallIdsRef.current.has(toolCall.id)) continue;
      
      // Skip if not completed (only trigger on completion)
      if (toolCall.status !== 'completed') continue;
      
      // Check if it's a file operation tool
      if (!isFileOperationTool(toolCall.name)) continue;
      
      // Parse the operation
      const operation = parseFileOperation(toolCall.name, toolCall.args);
      
      if (operation) {
        queueFileOperation({
          ...operation,
          sandboxId,
        });
      }
      
      // Mark as processed
      processedToolCallIdsRef.current.add(toolCall.id);
    }
  }, [allToolCalls, currentProject?.sandbox_id, queueFileOperation, isRuntimeDisabled]);

  const handleCloseSubAgentPanel = () => {
    setSubAgentPanelOpen(false)
    setSelectedSubAgent(null)
  }

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true)
    e.preventDefault()
  }

  const handleMouseMove = (e: MouseEvent) => {
    if (!isDragging || !containerRef.current) return

    const containerRect = containerRef.current.getBoundingClientRect()
    const newWidth = ((e.clientX - containerRect.left) / containerRect.width) * 100

    // Constrain between 30% and 70%
    const constrainedWidth = Math.min(Math.max(newWidth, 30), 70)
    setLeftPanelWidth(constrainedWidth)
  }

  const handleMouseUp = () => {
    setIsDragging(false)
  }

  useEffect(() => {
    if (isDragging) {
      document.addEventListener("mousemove", handleMouseMove)
      document.addEventListener("mouseup", handleMouseUp)

      return () => {
        document.removeEventListener("mousemove", handleMouseMove)
        document.removeEventListener("mouseup", handleMouseUp)
      }
    }
  }, [isDragging])

  // Agent display mapping for labels (krum-langgraph: 4 agents)
  const agentLabels: Record<string, string> = {
    supervisor: "Supervisor",
    pm: "Product Manager",
    architect: "Architect",
    engineer: "Engineer",
  }

  // Get current agent label for display
  const currentAgentLabel = chatCurrentAgent ? agentLabels[chatCurrentAgent] : null

  // Show connection status or authentication errors only if no messages exist yet
  // If there are messages, show errors in-chat instead of full-page overlay
  if ((authError || chatError) && messages.length === 0 && !isRuntimeDisabled) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center space-y-4">
          <div className="text-lg font-medium">Connection Issue</div>
          <div className="text-red-500 text-sm">
            {authError || chatError}
          </div>
          <Button onClick={handleRetry} disabled={isRetrying}>
            <RotateCcw className={`w-4 h-4 mr-2 ${isRetrying ? 'animate-spin' : ''}`} />
            {isRetrying ? 'Retrying...' : 'Retry Connection'}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header Navbar */}
      <div className="border-b border-border bg-card p-4">
        <div className="flex items-center justify-between">
          {/* Left Side - Krum Logo/Brand */}
          <div className="flex items-center gap-4">
            <Button 
              variant="ghost" 
              onClick={() => router.push("/")}
              className="flex items-center gap-2 text-xl font-bold hover:bg-transparent"
            >
              <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center text-primary-foreground font-bold">
                K
              </div>
              Krum
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleChatPanel}
              title={isChatPanelCollapsed ? "Open chat panel" : "Collapse chat panel"}
              aria-label={isChatPanelCollapsed ? "Open chat panel" : "Collapse chat panel"}
            >
              {isChatPanelCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>
          </div>

          {/* Center - Project and Thread Selectors */}
          <div className="flex items-center gap-2">
            {/* Project Selector */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2 text-lg font-semibold">
                  {currentProject?.name || "Select Project"}
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="center" className="w-64">
                {projects.map((project) => (
                  <DropdownMenuItem
                    key={project.id}
                    onClick={() => handleProjectSelect(project.id)}
                    className="flex items-center gap-2"
                  >
                    <FolderOpen className="h-4 w-4" />
                    <div className="flex-1">
                      <div className="font-medium">{project.name}</div>
                      {project.project_threads?.[0]?.last_message_at && (
                        <div className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(project.project_threads[0].last_message_at), { addSuffix: true })}
                        </div>
                      )}
                    </div>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleNewProject}>
                  <Plus className="mr-2 h-4 w-4" />
                  New Project
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Thread Selector */}
            {currentProject && (
              <>
                <span className="text-muted-foreground">/</span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="flex items-center gap-2">
                      {currentThread?.title || "Select Thread"}
                      <ChevronDown className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="center" className="w-64">
                    {threads.map((thread) => (
                      <DropdownMenuItem
                        key={thread.langgraph_thread_id}
                        onClick={() => handleThreadSelect(thread.langgraph_thread_id)}
                        className="flex items-center justify-between"
                      >
                        <div className="flex-1">
                          <div className="font-medium">{thread.title || `Thread ${thread.langgraph_thread_id.slice(0, 8)}`}</div>
                          {thread.last_message_at && (
                            <div className="text-xs text-muted-foreground">
                              {formatDistanceToNow(new Date(thread.last_message_at), { addSuffix: true })}
                            </div>
                          )}
                        </div>
                        {thread.is_latest && (
                          <span className="text-xs bg-primary/10 text-primary px-2 py-1 rounded-full">
                            Latest
                          </span>
                        )}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={handleNewThread}
                      disabled={isRuntimeDisabled}
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      {isRuntimeDisabled ? "New Thread (disabled)" : "New Thread"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>

          {/* Right Side - Profile */}
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-8 w-8 rounded-full">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={session?.user?.image || ""} alt={session?.user?.name || ""} />
                    <AvatarFallback>
                      {session?.user?.name?.charAt(0) || session?.user?.email?.charAt(0) || "U"}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem className="flex-col items-start">
                  <div className="font-medium">{session?.user?.name}</div>
                  <div className="text-sm text-muted-foreground">{session?.user?.email}</div>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem>
                  <Settings className="mr-2 h-4 w-4" />
                  Settings
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => signOut()}>
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div ref={containerRef} className="flex-1 flex overflow-hidden relative min-h-0">
        {!isChatPanelCollapsed && (
          <>
        {/* Left Panel - Chat Area */}
        <div className="flex flex-col border-r border-border overflow-hidden" style={{ width: `${leftPanelWidth}%` }}>
          {isRuntimeDisabled && (
            <div className="border-b border-amber-500/40 bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-center gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>LangGraph runtime is disabled in this environment. Chat execution is read-only.</span>
              </div>
            </div>
          )}

          {/* Current Agent Indicator */}
          {agentRuntimeEnabled && (chatCurrentAgent || isLoading) && (
            <div className="border-b border-border p-3">
              <CurrentAgentIndicator
                currentAgent={chatCurrentAgent || agentState.currentAgent}
                status={isWaitingApproval ? "waiting_approval" : (isLoading ? "working" : agentState.agentStatus)}
                statusMessage={agentState.statusMessage || undefined}
                workingOnFile={pendingToolCall?.file_path}
              />
            </div>
          )}
          
          {/* New DeepAgents Todo Panel - Replaces old TodoList */}
          {todos && todos.length > 0 && (
            <TodoPanel todos={todos} />
          )}
          
          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 flex flex-col-reverse">
            <div ref={messagesEndRef} />
            
            {/* Resume Workflow Button - shown when stopped */}
            {isStopped && !isLoading && (
              <div className="mb-4 p-4 bg-orange-50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-800 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <PauseCircle className="h-5 w-5 text-orange-600" />
                    <div>
                      <div className="font-medium text-orange-900 dark:text-orange-100">
                        Workflow Paused
                      </div>
                      <div className="text-sm text-orange-700 dark:text-orange-300">
                        The agent workflow was stopped. Resume to continue from the last checkpoint.
                      </div>
                    </div>
                  </div>
                  <Button
                    onClick={handleResumeWorkflow}
                    className="bg-orange-600 hover:bg-orange-700 text-white"
                  >
                    <RotateCcw className="h-4 w-4 mr-2" />
                    Resume Workflow
                  </Button>
                </div>
              </div>
            )}
            
            {/* Pending Approval Checkpoint */}
            {pendingCheckpoint && (
              <div className="mb-4">
                <ApprovalCheckpointCard
                  checkpoint={pendingCheckpoint}
                  onApprove={handleApproveCheckpoint}
                  onReject={handleRejectCheckpoint}
                />
              </div>
            )}
            
            {/* Waiting for Approval Indicator */}
            {isWaitingApproval && !pendingCheckpoint && (
              <div className="flex items-center gap-2 text-yellow-600 bg-yellow-50 dark:bg-yellow-950/20 p-3 rounded-lg border border-yellow-200 dark:border-yellow-800">
                <PauseCircle className="h-5 w-5" />
                <span className="text-sm font-medium">
                  Workflow paused - awaiting your approval
                </span>
              </div>
            )}
            
            {/* Loading Indicator */}
            {(isLoading || isRetrying) && !isWaitingApproval && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full" />
                <span className="text-sm">
                  {isRetrying 
                    ? "Reconnecting to LangGraph..." 
                    : `${currentAgentLabel || "Agent"} is thinking...`
                  }
                </span>
              </div>
            )}
            {(chatError || (authError && messages.length > 0)) && (
              <div className="bg-red-50 border border-red-200 p-3 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="text-red-700 text-sm">{chatError || authError}</div>
                  <Button variant="ghost" size="sm" onClick={handleRetry} disabled={isRetrying}>
                    <RotateCcw className={`h-3 w-3 mr-1 ${isRetrying ? 'animate-spin' : ''}`} />
                    {isRetrying ? 'Retrying...' : 'Retry'}
                  </Button>
                </div>
              </div>
            )}
            {hasPendingInitialForThread && initialDispatchStatus === "failed" && (
              <div className="bg-card border border-border p-3 rounded-lg">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      Initial message was not confirmed
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {initialDispatchError ?? "Retry to send the first message for this thread."}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={handleRetryInitialDispatch}>
                    Retry
                  </Button>
                </div>
              </div>
            )}
            <div className="space-y-4 flex flex-col">
              {showInitialDispatchLoader ? (
                <div className="text-center text-muted-foreground py-12">
                  <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                    <div className="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full" />
                  </div>
                  <div className="text-lg font-medium mb-2">Sending initial message...</div>
                  <div className="text-sm">
                    Your thread is ready. Dispatching the first message now.
                  </div>
                </div>
              ) : processedMessages.length === 0 && !isLoading && !isLoadingThreadState ? (
                <div className="text-center text-muted-foreground py-12">
                  {!threadId ? (
                    // No thread selected - project has no threads
                    <div>
                      <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Plus className="h-6 w-6 text-primary" />
                      </div>
                      <div className="text-lg font-medium mb-2">Start Your First Conversation</div>
                      <div className="text-sm mb-4">
                        {isRuntimeDisabled
                          ? "Agent runtime is disabled, so new threads cannot be created in this environment."
                          : "This project doesn't have any threads yet. Click \"New Thread\" to start your first conversation with Krum AI."}
                      </div>
                      <Button 
                        onClick={handleNewThread} 
                        className="mx-auto"
                        disabled={!currentProject || isRuntimeDisabled}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        {isRuntimeDisabled ? "Thread Creation Disabled" : "Start New Thread"}
                      </Button>
                    </div>
                  ) : (
                    // Thread selected but no messages
                    <div>
                      <div className="text-lg font-medium mb-2">Welcome to Krum AI</div>
                      <div className="text-sm">
                        Start a conversation with your AI assistant in "{currentProject?.name}". 
                        Select an agent and type your message below.
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {processedMessages.map((data) => (
                    <ChatMessage
                      key={data.message.id}
                      message={data.message}
                      toolCalls={data.toolCalls}
                      showAvatar={data.showAvatar ?? true}
                      onSelectSubAgent={handleSelectSubAgent}
                      selectedSubAgent={selectedSubAgent}
                    />
                  ))}
                </>
              )}
            </div>
          </div>

          {/* Chat Input */}
          <div className="border-t border-border p-4">
            <form onSubmit={handleSubmit} className="flex gap-2">
              {/* Input Field */}
              <div className="flex-1 relative">
                <Input
                  value={input}
                  onChange={handleInputChange}
                  placeholder={
                    isRuntimeDisabled
                      ? "Agent runtime disabled in this environment"
                      : !threadId
                        ? "Select or create a thread to start chatting"
                      : isLoading
                        ? "Agent is responding..."
                        : "Type your message..."
                  }
                  className="pr-20"
                  disabled={isLoading || isRuntimeDisabled || !threadId}
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0"
                    disabled={isRuntimeDisabled}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0"
                    disabled={isRuntimeDisabled}
                  >
                    <Zap className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Stop/Send Button */}
              {isLoading ? (
                <Button 
                  type="button" 
                  size="default"
                  variant="destructive"
                  onClick={handleStopStream}
                  disabled={isStopped}
                  className="min-w-[90px]"
                >
                  <PauseCircle className="h-4 w-4 mr-2" />
                  {isStopped ? "Stopping..." : "Stop"}
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="default"
                  disabled={!input.trim() || isRuntimeDisabled || !threadId}
                >
                  <Send className="h-4 w-4" />
                </Button>
              )}
            </form>
          </div>
        </div>

        <div
          className="w-1 bg-border hover:bg-primary/20 cursor-col-resize flex items-center justify-center group shrink-0"
          onMouseDown={handleMouseDown}
        >
          <GripVertical className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
        </div>
          </>
        )}

        {/* Right Panel - Tabbed Content */}
        <div className="flex flex-col overflow-hidden border-l border-border flex-1 min-w-0 p-2">
          <div className="flex w-full bg-muted text-muted-foreground h-9 items-center justify-center rounded-lg p-[3px] shrink-0 mb-2">
            <button
              className={`flex-1 h-[calc(100%-1px)] items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] disabled:pointer-events-none disabled:opacity-50 inline-flex ${
                activeTab === "files" 
                  ? "bg-background text-foreground shadow-sm" 
                  : "text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setActiveTab("files")}
            >
              Files
            </button>
            <button
              className={`flex-1 h-[calc(100%-1px)] items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] disabled:pointer-events-none disabled:opacity-50 inline-flex ${
                activeTab === "scrum" 
                  ? "bg-background text-foreground shadow-sm" 
                  : "text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setActiveTab("scrum")}
            >
              Scrum
            </button>
            <button
              className={`flex-1 h-[calc(100%-1px)] items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] disabled:pointer-events-none disabled:opacity-50 inline-flex ${
                activeTab === "arch" 
                  ? "bg-background text-foreground shadow-sm" 
                  : "text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setActiveTab("arch")}
            >
              Arch
            </button>
            <button
              className={`flex-1 h-[calc(100%-1px)] items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] disabled:pointer-events-none disabled:opacity-50 inline-flex ${
                activeTab === "preview" 
                  ? "bg-background text-foreground shadow-sm" 
                  : "text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setActiveTab("preview")}
            >
              Preview
            </button>
          </div>

          {activeTab === "files" && (
            <div className="flex h-full min-h-0 flex-col">
              {isRuntimeDisabled && (
                <div className="mb-2 rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Sandbox-dependent features are disabled in this environment.</span>
                  </div>
                </div>
              )}
              <div className="flex-1 overflow-hidden min-h-0">
              {isRuntimeDisabled ? (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center space-y-2 max-w-sm">
                    <FolderOpen className="h-12 w-12 mx-auto text-muted-foreground/50" />
                    <p className="text-sm text-muted-foreground">
                      Files view is disabled because sandbox runtime is turned off.
                    </p>
                  </div>
                </div>
              ) : currentProject?.sandbox_id ? (
                <SandboxFileExplorer 
                  sandboxId={currentProject.sandbox_id} 
                  className="h-full" 
                />
              ) : (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center space-y-2">
                    <FolderOpen className="h-12 w-12 mx-auto text-muted-foreground/50" />
                    <p className="text-sm text-muted-foreground">
                      No sandbox connected to this project
                    </p>
                    <p className="text-xs text-muted-foreground/70">
                      Create a Daytona sandbox for this project to view files
                    </p>
                    {/* Debug info */}
                    {process.env.NODE_ENV === 'development' && (
                      <p className="text-xs text-muted-foreground/50 mt-4">
                        Debug: sandbox_id = {JSON.stringify(currentProject?.sandbox_id)}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
            </div>
          )}

          {activeTab === "scrum" && (
            <div className="flex h-full min-h-0 flex-col">
              {isRuntimeDisabled && (
                <div className="mb-2 rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Sandbox-dependent features are disabled in this environment.</span>
                  </div>
                </div>
              )}
              <div className="flex-1 overflow-hidden min-h-0">
              <ScrumTab />
              </div>
            </div>
          )}

          {activeTab === "preview" && (
            <div className="flex h-full min-h-0 flex-col">
              {isRuntimeDisabled && (
                <div className="mb-2 rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Sandbox-dependent features are disabled in this environment.</span>
                  </div>
                </div>
              )}
              <div className="flex-1 overflow-hidden min-h-0">
              {isRuntimeDisabled ? (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center space-y-2 max-w-sm">
                    <p className="text-sm text-muted-foreground">
                      Preview is unavailable while sandbox runtime is disabled.
                    </p>
                  </div>
                </div>
              ) : (
                <PreviewTab sandboxId={currentProject?.sandbox_id} />
              )}
              </div>
            </div>
          )}

          {activeTab === "arch" && (
            <div className="flex-1 overflow-hidden min-h-0">
              <LazyArchTab projectId={currentProject?.id ?? null} />
            </div>
          )}
        </div>
      </div>

      {/* Sub Agent Panel */}
      {selectedSubAgent && subAgentPanelOpen && (
        <SubAgentPanel
          subAgent={selectedSubAgent}
          onClose={handleCloseSubAgentPanel}
        />
      )}
    </div>
  )
}
)
