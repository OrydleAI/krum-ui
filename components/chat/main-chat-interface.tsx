"use client"

import React, { useState, useRef, useEffect, useCallback, useMemo, FormEvent } from "react"
import {
  Send,
  Plus,
  Zap,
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
  History,
} from "lucide-react"
import dynamic from "next/dynamic"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ChatMessage } from "./chat-messages"
import { SandboxFileExplorer } from "@/components/file-system/sandbox-file-explorer"

import { TodoPanel } from "./todo-panel"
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
import { isTaskToolCall, normalizeNodeName } from "@/lib/utils/subagent-events";
import type { PendingInitialMessagePayload } from "@/lib/utils/initial-message";
import { cn } from "@/lib/utils";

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
  isCreatingThread?: boolean;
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
    isCreatingThread = false,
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
  const activeTab = useUIStore((state) => state.activeTab)
  const setActiveTab = useUIStore((state) => state.setActiveTab)
  const isChatPanelCollapsed = useUIStore((state) => state.isChatPanelCollapsed)
  const setIsChatPanelCollapsed = useUIStore((state) => state.setIsChatPanelCollapsed)
  const { workflowStep, setWorkflowStep } = useAgentStore()
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesScrollRef = useRef<HTMLDivElement>(null)
  const shouldAutoScrollRef = useRef(true)
  const initialThreadScrollDoneRef = useRef<string | null>(null)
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
  const [initialDispatchError, setInitialDispatchError] = useState<string | null>(null)
  
  // Files and todos state from agent memory
  const [agentFiles, setAgentFiles] = useState<Record<string, string>>({})
  const [agentTodos, setAgentTodos] = useState<TodoItem[]>([])
  const [agentSubAgents, setAgentSubAgents] = useState<SubAgent[]>([])
  const [agentToolCalls, setAgentToolCalls] = useState<ToolCall[]>([])
  const [isThreadHistoryOpen, setIsThreadHistoryOpen] = useState(false);

  // Chat panel resize state
  const [chatPanelWidth, setChatPanelWidth] = useState(360)
  const isResizingChatRef = useRef(false)
  const resizeChatStartX = useRef(0)
  const resizeChatStartWidth = useRef(0)

  const taskHistoryRef = useRef<Map<string, Array<{
    id: string;
    content: string;
    sourceNode?: string;
    parentTaskId?: string;
    toolCalls: ToolCall[];
  }>>>(new Map());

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
    getMessagesMetadata,
    messageExecutionContexts,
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

  // Handle sub-agent selection in-chat only.
  const handleSelectSubAgent = useCallback((subAgent: SubAgent) => {
    setSelectedSubAgent(subAgent);
  }, [setSelectedSubAgent]);

  const handleMessagesScroll = useCallback(() => {
    const node = messagesScrollRef.current;
    if (!node) return;
    if (!threadId) return;
    if (initialThreadScrollDoneRef.current !== threadId) return;
    const distanceFromBottom = node.scrollHeight - node.scrollTop - node.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom < 120;
  }, [threadId]);

  const scrollMessagesToBottom = useCallback(() => {
    const scrollNode = messagesScrollRef.current;
    const endNode = messagesEndRef.current;
    if (!scrollNode) return;
    scrollNode.scrollTop = scrollNode.scrollHeight;
    if (endNode) {
      endNode.scrollIntoView({ behavior: "auto", block: "end" });
    }
  }, []);

  // Navigation handlers
  const handleNewProject = () => {
    router.push("/")
  }

  const toggleChatPanel = useCallback(() => {
    setIsChatPanelCollapsed(!isChatPanelCollapsed);
  }, [isChatPanelCollapsed, setIsChatPanelCollapsed]);

  const handleResizeChatStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    isResizingChatRef.current = true
    resizeChatStartX.current = e.clientX
    resizeChatStartWidth.current = chatPanelWidth
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [chatPanelWidth])

  const handleProjectSelect = (projectId: number) => {
    router.push(`/chat?projectId=${projectId}`)
  }

  useEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    if (!messagesScrollRef.current) return;
    requestAnimationFrame(() => {
      if (!shouldAutoScrollRef.current) return;
      scrollMessagesToBottom();
    });
  }, [processedMessages, isLoading, scrollMessagesToBottom]);

  const floatingTextareaRef = useRef<HTMLTextAreaElement>(null);
  const sidebarTextareaRef = useRef<HTMLTextAreaElement>(null);

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    // Auto-grow
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`;
  }

  const handleSend = useCallback(() => {
    if (isRuntimeDisabled || !threadId) return;
    const messageText = input.trim();
    if (!messageText || isLoading) return;
    shouldAutoScrollRef.current = true;
    sendMessage(messageText);
    setInput("");
    // Reset textarea heights
    if (floatingTextareaRef.current) floatingTextareaRef.current.style.height = 'auto';
    if (sidebarTextareaRef.current) sidebarTextareaRef.current.style.height = 'auto';
  }, [input, isLoading, sendMessage, isRuntimeDisabled, threadId]);

  const handleSubmit = useCallback(
      (e: FormEvent) => {
        e.preventDefault();
        handleSend();
      },
      [handleSend],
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
  const { queueFileOperation } = useFileSystemStore();
  const processedToolCallIdsRef = useRef<Set<string>>(new Set());
  const previousFilePathsRef = useRef<Set<string>>(new Set(Object.keys(files)));
  const previousFileContentsRef = useRef<Map<string, string>>(
    new Map(Object.entries(files)),
  );

  useEffect(() => {
    processedToolCallIdsRef.current.clear();
    previousFilePathsRef.current = new Set(Object.keys(files));
    previousFileContentsRef.current = new Map(Object.entries(files));
    taskHistoryRef.current.clear();
    shouldAutoScrollRef.current = true;
    initialThreadScrollDoneRef.current = null;
  }, [threadId]);

  useEffect(() => {
    if (!threadId) return;
    if (processedMessages.length === 0 && !isLoadingThreadState) return;
    if (initialThreadScrollDoneRef.current === threadId) return;
    shouldAutoScrollRef.current = true;
    let attempts = 0;
    let intervalId: number | null = null;
    const tick = () => {
      scrollMessagesToBottom();
      attempts += 1;
      const scrollNode = messagesScrollRef.current;
      const atBottom =
        scrollNode
          ? scrollNode.scrollHeight - scrollNode.scrollTop - scrollNode.clientHeight <= 8
          : false;
      if ((atBottom && attempts >= 3) || attempts >= 40) {
        scrollMessagesToBottom();
        initialThreadScrollDoneRef.current = threadId;
        if (intervalId != null) {
          window.clearInterval(intervalId);
        }
      }
    };

    requestAnimationFrame(tick);
    intervalId = window.setInterval(tick, 80);
    return () => {
      if (intervalId != null) {
        window.clearInterval(intervalId);
      }
    };
  }, [threadId, processedMessages.length, scrollMessagesToBottom, isLoadingThreadState]);

  // Chat panel drag-to-resize mouse event handlers
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingChatRef.current) return
      const delta = resizeChatStartX.current - e.clientX
      const newWidth = Math.min(450, Math.max(240, resizeChatStartWidth.current + delta))
      setChatPanelWidth(newWidth)
    }
    const handleMouseUp = () => {
      if (!isResizingChatRef.current) return
      isResizingChatRef.current = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [])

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
      if (isFileOperationTool(toolCall.name)) {
        // Parse the operation
        const operation = parseFileOperation(toolCall.name, toolCall.args);
        
        if (operation) {
          queueFileOperation({
            ...operation,
            sandboxId,
          });
        } else {
          // Fallback: still trigger tree refresh for unknown/new tool arg shapes.
          queueFileOperation({
            type: "add",
            path: "/",
            nodeType: "folder",
            sandboxId,
          });
        }
      } else if (toolCall.name === "task") {
        // Fallback: a completed subagent task may have changed files even when
        // internal tool events are not surfaced as explicit file operations.
        queueFileOperation({
          type: "add",
          path: "/",
          nodeType: "folder",
          sandboxId,
        });
      }
      
      // Mark as processed
      processedToolCallIdsRef.current.add(toolCall.id);
    }
  }, [allToolCalls, currentProject?.sandbox_id, queueFileOperation, isRuntimeDisabled]);

  // Fallback sync path: when stream state files map changes but tool name parsing misses it
  useEffect(() => {
    if (isRuntimeDisabled) return;
    if (!currentProject?.sandbox_id) return;

    const sandboxId = currentProject.sandbox_id;
    const currentFilePaths = new Set(Object.keys(files));
    const previousFilePaths = previousFilePathsRef.current;
    const previousFileContents = previousFileContentsRef.current;

    for (const filePath of currentFilePaths) {
      if (!previousFilePaths.has(filePath)) {
        queueFileOperation({
          type: "add",
          path: filePath,
          nodeType: "file",
          sandboxId,
        });
      } else if (previousFileContents.get(filePath) !== files[filePath]) {
        // Content-only mutation (edit/replace) should also trigger sync.
        queueFileOperation({
          type: "add",
          path: filePath,
          nodeType: "file",
          sandboxId,
        });
      }
    }

    for (const filePath of previousFilePaths) {
      if (!currentFilePaths.has(filePath)) {
        queueFileOperation({
          type: "delete",
          path: filePath,
          nodeType: "file",
          sandboxId,
        });
      }
    }

    previousFilePathsRef.current = currentFilePaths;
    previousFileContentsRef.current = new Map(Object.entries(files));
  }, [files, currentProject?.sandbox_id, queueFileOperation, isRuntimeDisabled]);

  // Agent display mapping for labels (krum-langgraph: 4 agents)
  const agentLabels: Record<string, string> = {
    supervisor: "Supervisor",
    pm: "Product Manager",
    architect: "Architect",
    engineer: "Engineer",
  }

  // Get current agent label for display
  const currentAgentLabel = chatCurrentAgent ? agentLabels[chatCurrentAgent] : null

  const messagesForRender = useMemo(() => {
    type NestedMessage = {
      id: string;
      content: string;
      sourceNode?: string;
      parentTaskId?: string;
      toolCalls: ToolCall[];
    };
    type MessageForRender = {
      messageId: string;
      message: (typeof processedMessages)[number]["message"];
      toolCalls: (typeof processedMessages)[number]["toolCalls"];
      showAvatar?: boolean;
      showAgentLabel?: boolean;
      messageMetadata?: { streamMetadata?: Record<string, unknown> };
      executionContext?: ReturnType<typeof messageExecutionContexts.get>;
      nestedMessages: NestedMessage[];
    };

    const rendered: MessageForRender[] = [];
    const renderIndexByTaskId = new Map<string, number>();
    const latestTaskBySubagentType = new Map<string, string>();
    const persistedHistory = new Map(taskHistoryRef.current);

    const extractText = (content: unknown): string => {
      if (typeof content === "string") return content;
      if (Array.isArray(content)) {
        return content
          .map((block: any) => (typeof block === "string" ? block : block?.text || ""))
          .join("");
      }
      return "";
    };

    const getTaskSubagentType = (toolCall: ToolCall): string | undefined => {
      const args =
        toolCall.args && typeof toolCall.args === "object"
          ? (toolCall.args as Record<string, unknown>)
          : undefined;
      const rawSubagent =
        (typeof args?.subagent_type === "string" && args.subagent_type) ||
        (typeof args?.agent === "string" && args.agent) ||
        (typeof args?.name === "string" && args.name) ||
        undefined;
      if (!rawSubagent) return undefined;
      return normalizeNodeName(rawSubagent) || rawSubagent.toLowerCase();
    };

    const mergeToolCallLists = (existing: ToolCall[], incoming: ToolCall[]): ToolCall[] => {
      const order: string[] = [];
      const map = new Map<string, ToolCall>();
      const statusRank: Record<ToolCall["status"], number> = {
        pending: 0,
        interrupted: 1,
        completed: 2,
        error: 3,
      };

      const upsert = (call: ToolCall) => {
        const existingCall = map.get(call.id);
        if (!existingCall) {
          map.set(call.id, call);
          order.push(call.id);
          return;
        }
        const incomingHasArgs =
          call.args != null && (typeof call.args !== "object" || Object.keys(call.args).length > 0);
        const existingHasArgs =
          existingCall.args != null &&
          (typeof existingCall.args !== "object" || Object.keys(existingCall.args).length > 0);
        map.set(call.id, {
          ...existingCall,
          ...call,
          name: call.name || existingCall.name,
          args: incomingHasArgs ? call.args : (existingHasArgs ? existingCall.args : call.args),
          result:
            typeof call.result === "string" && call.result.trim().length > 0
              ? call.result
              : existingCall.result,
          status:
            statusRank[call.status] >= statusRank[existingCall.status]
              ? call.status
              : existingCall.status,
          metadata: {
            ...existingCall.metadata,
            ...call.metadata,
          },
        });
      };

      for (const call of existing) upsert(call);
      for (const call of incoming) upsert(call);

      return order.map((id) => map.get(id)!).filter(Boolean);
    };

    const mergeNestedMessages = (messages: NestedMessage[]): NestedMessage[] => {
      const order: string[] = [];
      const map = new Map<string, NestedMessage>();
      for (const nested of messages) {
        const existingNested = map.get(nested.id);
        if (!existingNested) {
          map.set(nested.id, nested);
          order.push(nested.id);
          continue;
        }
        map.set(nested.id, {
          ...existingNested,
          ...nested,
          content:
            nested.content.trim().length > 0 ? nested.content : existingNested.content,
          sourceNode: nested.sourceNode || existingNested.sourceNode,
          parentTaskId: nested.parentTaskId || existingNested.parentTaskId,
          toolCalls: mergeToolCallLists(existingNested.toolCalls, nested.toolCalls),
        });
      }
      return order.map((id) => map.get(id)!).filter(Boolean);
    };

    for (let index = 0; index < processedMessages.length; index += 1) {
      const data = processedMessages[index];
      const messageId = data.message.id ?? `${data.message.type}-${index}`;
      const executionContext = messageExecutionContexts.get(messageId);
      const messageMetadata = getMessagesMetadata?.(data.message, index);
      const taskCalls = data.toolCalls.filter(isTaskToolCall);

      if (taskCalls.length > 0) {
        const historyMessages: NestedMessage[] = [];
        for (const taskCall of taskCalls) {
          if (!persistedHistory.has(taskCall.id)) {
            persistedHistory.set(taskCall.id, []);
          }
          const taskSubagentType = getTaskSubagentType(taskCall);
          if (taskSubagentType) {
            latestTaskBySubagentType.set(taskSubagentType, taskCall.id);
          }
          const existingHistory = persistedHistory.get(taskCall.id) || [];
          historyMessages.push(...existingHistory);
        }

        rendered.push({
          messageId,
          message: data.message,
          toolCalls: data.toolCalls,
          showAvatar: data.showAvatar ?? true,
          messageMetadata,
          executionContext,
          nestedMessages: mergeNestedMessages(historyMessages),
        });
        const parentIndex = rendered.length - 1;
        for (const taskCall of taskCalls) {
          renderIndexByTaskId.set(taskCall.id, parentIndex);
        }
        continue;
      }

      let parentTaskId = executionContext?.parentTaskId;
      if (!parentTaskId) {
        const sourceNode = executionContext?.sourceNode;
        if (sourceNode) {
          parentTaskId = latestTaskBySubagentType.get(sourceNode);
        }
      }
      if (!parentTaskId) {
        const metadataNode =
          typeof messageMetadata?.streamMetadata?.langgraph_node === "string"
            ? normalizeNodeName(messageMetadata.streamMetadata.langgraph_node)
            : undefined;
        if (metadataNode) {
          parentTaskId = latestTaskBySubagentType.get(metadataNode);
        }
      }
      if (!parentTaskId) {
        const messageNode =
          normalizeNodeName((data.message as any)?.name as string | undefined) ||
          normalizeNodeName((data.message as any)?.agent as string | undefined) ||
          normalizeNodeName(
            typeof (data.message as any)?.additional_kwargs?.langgraph_node === "string"
              ? (data.message as any).additional_kwargs.langgraph_node
              : undefined,
          );
        if (messageNode && latestTaskBySubagentType.has(messageNode)) {
          parentTaskId = latestTaskBySubagentType.get(messageNode);
        }
      }
      if (!parentTaskId) {
        for (const toolCall of data.toolCalls) {
          const toolNode = normalizeNodeName(toolCall.metadata?.langgraph_node);
          if (toolNode && latestTaskBySubagentType.has(toolNode)) {
            parentTaskId = latestTaskBySubagentType.get(toolNode);
            break;
          }
        }
      }
      const parentIndex = parentTaskId != null ? renderIndexByTaskId.get(parentTaskId) : undefined;
      if (data.message.type === "ai" && parentTaskId != null) {
        const metadataNode =
          typeof messageMetadata?.streamMetadata?.langgraph_node === "string"
            ? normalizeNodeName(messageMetadata.streamMetadata.langgraph_node)
            : undefined;
        const nestedMessage: NestedMessage = {
          id: messageId,
          content: extractText(data.message.content),
          sourceNode:
            executionContext?.sourceNode ||
            metadataNode ||
            executionContext?.parentSubagentType,
          parentTaskId,
          toolCalls: data.toolCalls,
        };
        persistedHistory.set(
          parentTaskId,
          mergeNestedMessages([...(persistedHistory.get(parentTaskId) || []), nestedMessage]),
        );
        if (parentIndex != null) {
          rendered[parentIndex].nestedMessages = mergeNestedMessages([
            ...rendered[parentIndex].nestedMessages,
            nestedMessage,
          ]);
          continue;
        }
      }

      rendered.push({
        messageId,
        message: data.message,
        toolCalls: data.toolCalls,
        showAvatar: data.showAvatar ?? true,
        messageMetadata,
        executionContext,
        nestedMessages: [],
      });
    }

    if (!isLoading) {
      const representedToolKeys = new Set<string>();
      for (const messageForRender of rendered) {
        for (const toolCall of messageForRender.toolCalls) {
          representedToolKeys.add(toolCall.metadata?.tool_call_id || toolCall.id);
        }
        for (const nestedMessage of messageForRender.nestedMessages) {
          for (const toolCall of nestedMessage.toolCalls) {
            representedToolKeys.add(toolCall.metadata?.tool_call_id || toolCall.id);
          }
        }
      }

      for (let rawIndex = 0; rawIndex < messages.length; rawIndex += 1) {
        const rawMessage = messages[rawIndex] as any;
        if (rawMessage?.type !== "tool") continue;

        const rawToolCallId =
          typeof rawMessage.tool_call_id === "string" && rawMessage.tool_call_id.trim().length > 0
            ? rawMessage.tool_call_id.trim()
            : undefined;
        const syntheticKey = rawToolCallId || `${rawMessage.name || "tool"}:${rawMessage.id || rawIndex}`;
        if (representedToolKeys.has(syntheticKey)) continue;

        let parentTaskId: string | undefined;
        const toolNode = normalizeNodeName(
          typeof rawMessage.additional_kwargs?.langgraph_node === "string"
            ? rawMessage.additional_kwargs.langgraph_node
            : undefined,
        );
        if (toolNode && latestTaskBySubagentType.has(toolNode)) {
          parentTaskId = latestTaskBySubagentType.get(toolNode);
        }
        if (!parentTaskId) continue;

        const rawStatus = rawMessage.status;
        const isError =
          rawStatus === "error" ||
          rawStatus === "failed" ||
          rawMessage.is_error === true ||
          rawMessage.additional_kwargs?.is_error === true;

        const fallbackToolCallId = rawToolCallId || `tool-msg-${rawMessage.id || rawIndex}`;
        const fallbackToolCall: ToolCall = {
          id: fallbackToolCallId,
          name:
            typeof rawMessage.name === "string" && rawMessage.name.trim().length > 0
              ? rawMessage.name
              : "tool",
          args: {},
          status: isError ? "error" : "completed",
          result: extractText(rawMessage.content),
          metadata: {
            langgraph_node: toolNode,
            langgraph_path: Array.isArray(rawMessage.additional_kwargs?.langgraph_path)
              ? rawMessage.additional_kwargs.langgraph_path.filter(
                  (value: unknown): value is string => typeof value === "string",
                )
              : undefined,
            run_id:
              typeof rawMessage.additional_kwargs?.run_id === "string"
                ? rawMessage.additional_kwargs.run_id
                : undefined,
            tool_call_id: rawToolCallId,
          },
        };

        const fallbackNestedMessage: NestedMessage = {
          id: `tool-message-${rawMessage.id || rawIndex}`,
          content: "",
          sourceNode: toolNode,
          parentTaskId,
          toolCalls: [fallbackToolCall],
        };

        persistedHistory.set(
          parentTaskId,
          mergeNestedMessages([
            ...(persistedHistory.get(parentTaskId) || []),
            fallbackNestedMessage,
          ]),
        );
        const parentIndex = renderIndexByTaskId.get(parentTaskId);
        if (parentIndex != null) {
          rendered[parentIndex].nestedMessages = mergeNestedMessages([
            ...rendered[parentIndex].nestedMessages,
            fallbackNestedMessage,
          ]);
        }
        representedToolKeys.add(syntheticKey);
      }
    }

    taskHistoryRef.current = new Map(persistedHistory);

    return rendered;
  }, [processedMessages, messageExecutionContexts, getMessagesMetadata, messages, isLoading]);

  const orderedMessagesForRender = useMemo(() => {
    const sorted = messagesForRender
      .map((item, index) => ({ item, index }))
      .sort((left, right) => {
        const leftRaw = (left.item.message as any)?.created_at;
        const rightRaw = (right.item.message as any)?.created_at;
        const leftTs = typeof leftRaw === "string" ? Date.parse(leftRaw) : NaN;
        const rightTs = typeof rightRaw === "string" ? Date.parse(rightRaw) : NaN;
        const leftHasTs = Number.isFinite(leftTs);
        const rightHasTs = Number.isFinite(rightTs);

        if (leftHasTs && rightHasTs && leftTs !== rightTs) {
          return leftTs - rightTs;
        }
        if (leftHasTs && !rightHasTs) return -1;
        if (!leftHasTs && rightHasTs) return 1;
        return left.index - right.index;
      })
      .map(({ item }) => item);

    // Post-process: compute showAgentLabel (true only when agent type changes from previous AI message)
    let lastAgentType: string | null = null;
    return sorted.map((item) => {
      if (item.message.type === "human") {
        return { ...item, showAgentLabel: false };
      }
      const streamNode = item.messageMetadata?.streamMetadata?.langgraph_node;
      const rawAgentName =
        (typeof streamNode === "string" && streamNode) ||
        item.executionContext?.sourceNode ||
        ((item.message as any).name as string | undefined) ||
        ((item.message as any).agent as string | undefined) ||
        "supervisor";
      const agentType = normalizeNodeName(rawAgentName) || "supervisor";
      const showAgentLabel = agentType !== lastAgentType;
      lastAgentType = agentType;
      return { ...item, showAgentLabel };
    });
  }, [messagesForRender]);

  useEffect(() => {
    if (!threadId) return;
    if (initialThreadScrollDoneRef.current === threadId) return;
    shouldAutoScrollRef.current = true;
    scrollMessagesToBottom();
  }, [
    threadId,
    orderedMessagesForRender.length,
    isStopped,
    isWaitingApproval,
    Boolean(pendingCheckpoint),
    scrollMessagesToBottom,
  ]);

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
      {/* ── Header Navbar ─────────────────────────────────────────────────────── */}
      <div className="border-b border-border bg-panel h-12 px-3 grid grid-cols-[1fr_auto_1fr] items-center shrink-0">

        {/* Left — Logo + project selector */}
        <div className="flex items-center gap-2 xl:gap-40 min-w-0 overflow-hidden">
          <Button
            variant="ghost"
            onClick={() => router.push("/")}
            className="flex items-center gap-2 h-8 px-2 text-sm font-semibold hover:bg-muted/40 shrink-0"
          >
            <div className="w-7 h-7 bg-primary rounded-sm flex items-center justify-center text-primary-foreground font-bold text-sm">
              K
            </div>
            Krum
          </Button>

          {/* Project Selector */}
          <div className="min-w-0 shrink">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-8 px-2 text-sm gap-1 font-medium max-w-52 min-w-0 overflow-hidden">
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{currentProject?.name || "Select Project"}</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={0} className="w-60 rounded-none">
                {projects.map((project) => (
                  <DropdownMenuItem
                    key={project.id}
                    onClick={() => handleProjectSelect(project.id)}
                    className="flex items-center gap-2 text-sm"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{project.name}</div>
                      {project.project_threads?.[0]?.last_message_at && (
                        <div className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(project.project_threads[0].last_message_at), { addSuffix: true })}
                        </div>
                      )}
                    </div>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleNewProject} className="text-sm">
                  <Plus className="mr-2 h-3.5 w-3.5" />
                  New Project
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Center — Tab strip: Files / Arch / Preview (grid center column, always centered) */}
        <nav className="flex h-full items-center gap-6">
          {(["files", "arch", "preview"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`relative h-12 flex items-center font-medium text-xs uppercase tracking-wide border-b-2 px-1 transition-colors whitespace-nowrap ${
                activeTab === tab
                  ? "text-white border-primary"
                  : "text-muted-foreground hover:text-white border-transparent hover:border-border"
              }`}
            >
              {tab === "files" ? "Files" : tab === "arch" ? "Architecture" : "Preview"}
            </button>
          ))}
        </nav>

        {/* Right — User menu */}
        <div className="flex items-center justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-8 w-8 p-0 rounded-sm">
                <div className="h-7 w-7 rounded-sm bg-muted flex items-center justify-center">
                  <User className="h-4 w-4 text-muted-foreground" />
                </div>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem className="flex-col items-start text-sm">
                <div className="font-medium">{session?.user?.name}</div>
                <div className="text-xs text-muted-foreground">{session?.user?.email}</div>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-sm">
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => signOut()} className="text-sm">
                <LogOut className="mr-2 h-4 w-4" />
                Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* ── Main Content ──────────────────────────────────────────────────────── */}
      <div ref={containerRef} className="flex-1 flex overflow-hidden relative min-h-0">

        {/* Persistent File Tree Sidebar — always visible across all tabs */}
        {!isRuntimeDisabled && currentProject?.sandbox_id && (
          <div className="flex shrink-0 border-r border-border h-full">
            <SandboxFileExplorer
              sandboxId={currentProject.sandbox_id}
              sidebarOnly
              className="h-full"
            />
          </div>
        )}

        {/* Center Panel — Canvas (flex-1) */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          {/* Files tab — always mounted, hidden when inactive to preserve tab state */}
          <div className={cn("flex h-full min-h-0 flex-col", activeTab !== "files" && "hidden")}>
            {isRuntimeDisabled && (
              <div className="m-2 rounded-sm border border-amber-600/30 bg-amber-950/10 px-3 py-2 text-xs text-amber-400">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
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
                  hideSidebar
                  className="h-full"
                />
              ) : (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center space-y-2">
                    <FolderOpen className="h-12 w-12 mx-auto text-muted-foreground/50" />
                    <p className="text-sm text-muted-foreground">No sandbox connected to this project</p>
                    <p className="text-xs text-muted-foreground/70">
                      Create a Daytona sandbox for this project to view files
                    </p>
                    {process.env.NODE_ENV === "development" && (
                      <p className="text-xs text-muted-foreground/50 mt-4">
                        Debug: sandbox_id = {JSON.stringify(currentProject?.sandbox_id)}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className={cn("flex h-full min-h-0 flex-col", activeTab !== "preview" && "hidden")}>
              {isRuntimeDisabled && (
                <div className="m-2 rounded-sm border border-amber-600/30 bg-amber-950/10 px-3 py-2 text-xs text-amber-400">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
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

          {activeTab === "arch" && (
            <div className="flex-1 overflow-hidden min-h-0 h-full">
              <LazyArchTab projectId={currentProject?.id ?? null} />
            </div>
          )}
        </div>

        {/* Floating Chat Bar — visible only when chat panel is collapsed */}
        {isChatPanelCollapsed && !isLoadingThreadState && (
           <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[1300] flex items-end gap-2 bg-card border border-border rounded-2xl shadow-[0_0_15px_rgba(255,255,255,0.05)] px-3 py-2 min-w-[480px] max-w-[640px] focus-within:border-primary transition-colors">
            {/* Krum mark — sits at bottom */}
            <div className="flex items-center justify-center w-5 h-5 rounded-sm bg-primary shrink-0 mb-0.5">
              <span className="text-[10px] font-bold text-white font-mono leading-none">K</span>
            </div>

            {/* Input */}
            <textarea
              ref={floatingTextareaRef}
              rows={1}
              value={input}
              onChange={handleInputChange}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  handleSend()
                  setIsChatPanelCollapsed(false)
                }
              }}
              placeholder={
                !threadId
                  ? "Select a thread first..."
                  : isLoading
                    ? "Agent is responding..."
                    : "Ask Krum..."
              }
              disabled={isLoading || isRuntimeDisabled || !threadId}
              className="flex-1 bg-transparent font-mono text-[13px] text-foreground caret-primary placeholder:text-muted-foreground outline-none border-none resize-none overflow-hidden leading-5 py-0.5"
              style={{ maxHeight: '200px', overflowY: 'auto' }}
            />

            {/* Right action: panel-open icon when empty, send button when typing */}
            {input.trim() ? (
              <button
                type="button"
                onClick={() => {
                  handleSend()
                  setIsChatPanelCollapsed(false)
                }}
                disabled={isLoading || isRuntimeDisabled || !threadId}
                className={cn(
                  "flex items-center justify-center w-7 h-7 rounded-lg transition-colors shrink-0 mb-0.5",
                  !isLoading && !!threadId
                    ? "bg-primary hover:bg-[#137fec] text-white"
                    : "bg-[#262626] text-muted-foreground cursor-not-allowed"
                )}
                aria-label="Send message"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={toggleChatPanel}
                title="Open chat panel"
                aria-label="Open chat panel"
                className="flex items-center justify-center w-7 h-7 rounded-lg transition-colors shrink-0 mb-0.5 text-muted-foreground hover:text-foreground hover:bg-muted/40"
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Drag handle — grab left edge to resize chat panel */}
        {!isChatPanelCollapsed && (
          <div
            onMouseDown={handleResizeChatStart}
            className="w-1 shrink-0 cursor-col-resize bg-border hover:bg-primary/40 active:bg-primary/60 transition-colors"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize chat panel"
            title="Drag to resize"
          />
        )}

        {/* Right Column — Chat panel (resizable, collapsible) */}
        {!isChatPanelCollapsed && (
          <div
            className="shrink-0 flex flex-col overflow-hidden bg-muted"
            style={{ width: chatPanelWidth }}
          >

            {/* Thread heading bar */}
            {currentProject && (
              <div className="relative shrink-0">
                <div className="border-b border-border bg-card/60 px-3 py-2 flex items-center gap-1">
                  {/* Panel-close toggle */}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={toggleChatPanel}
                    title="Collapse chat panel"
                    aria-label="Collapse chat panel"
                    className="h-7 w-7 shrink-0"
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </Button>

                  {/* Thread title — plain text, not a button */}
                  <span className="flex-1 truncate text-sm font-medium text-foreground min-w-0 px-1">
                    {currentThread?.title || "Chat"}
                  </span>

                  {/* New thread button */}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleNewThread}
                    disabled={isRuntimeDisabled}
                    title={isRuntimeDisabled ? "New thread (disabled)" : "New thread"}
                    aria-label="New thread"
                    className="h-7 w-7 shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>

                  {/* Thread history toggle */}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={toggleThreadHistory}
                    title="Thread history"
                    aria-label="Thread history"
                    aria-pressed={isThreadHistoryOpen}
                    className={cn("h-7 w-7 shrink-0", isThreadHistoryOpen && "bg-muted text-foreground")}
                  >
                    <History className="h-4 w-4" />
                  </Button>
                </div>

                {/* Floating thread history panel */}
                {isThreadHistoryOpen && (
                  <div className="absolute top-full left-0 right-0 z-50 border-x border-b border-border bg-card shadow-lg max-h-48 overflow-y-auto">
                    {threads.length === 0 ? (
                      <div className="px-3 py-4 text-xs text-muted-foreground text-center">No threads yet</div>
                    ) : (
                      threads.map((thread) => (
                        <button
                          key={thread.langgraph_thread_id}
                          onClick={() => handleThreadSelect(thread.langgraph_thread_id)}
                          className={cn(
                            "w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 transition-colors hover:bg-muted/60",
                            thread.langgraph_thread_id === threadId && "bg-primary/10 text-primary"
                          )}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="font-medium truncate text-xs">
                              {thread.title || `Thread ${thread.langgraph_thread_id.slice(0, 8)}`}
                            </div>
                            {thread.last_message_at && (
                              <div className="text-[10px] text-muted-foreground">
                                {formatDistanceToNow(new Date(thread.last_message_at), { addSuffix: true })}
                              </div>
                            )}
                          </div>
                          {thread.is_latest && (
                            <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 shrink-0">
                              Latest
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Runtime disabled banner */}
            {isRuntimeDisabled && (
              <div className="border-b border-amber-600/30 bg-amber-950/10 px-3 py-2 text-amber-400 shrink-0">
                <div className="flex items-center gap-2 text-xs">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>LangGraph runtime is disabled. Chat is read-only.</span>
                </div>
              </div>
            )}

            {/* Current Agent Indicator */}
            {agentRuntimeEnabled && (chatCurrentAgent || isLoading) && (
              <div className="border-b border-border p-3 shrink-0">
                <CurrentAgentIndicator
                  currentAgent={chatCurrentAgent || agentState.currentAgent}
                  status={isWaitingApproval ? "waiting_approval" : (isLoading ? "working" : agentState.agentStatus)}
                  statusMessage={agentState.statusMessage || undefined}
                  workingOnFile={pendingToolCall?.file_path}
                />
              </div>
            )}

            {/* Todo Panel */}
            {todos && todos.length > 0 && (
              <TodoPanel todos={todos} />
            )}

            {/* Chat Messages */}
            <div
              ref={messagesScrollRef}
              onScroll={handleMessagesScroll}
              className="flex-1 overflow-y-auto p-3 space-y-3"
            >
              {(chatError || (authError && messages.length > 0)) && (
                <div className="bg-red-950/10 border border-red-700/30 p-3 rounded-sm">
                  <div className="flex items-center justify-between">
                    <div className="text-red-400 text-xs">{chatError || authError}</div>
                    <Button variant="ghost" size="sm" onClick={handleRetry} disabled={isRetrying}>
                      <RotateCcw className={`h-3 w-3 mr-1 ${isRetrying ? "animate-spin" : ""}`} />
                      {isRetrying ? "Retrying..." : "Retry"}
                    </Button>
                  </div>
                </div>
              )}

              {hasPendingInitialForThread && initialDispatchStatus === "failed" && (
                <div className="bg-card border border-border p-3 rounded-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-foreground">Initial message not confirmed</div>
                      <div className="text-xs text-muted-foreground">
                        {initialDispatchError ?? "Retry to send the first message for this thread."}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={handleRetryInitialDispatch}>
                      Retry
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-2 flex flex-col">
                {showInitialDispatchLoader ? (
                  <div className="text-center text-muted-foreground py-8">
                    <div className="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full mx-auto mb-3" />
                    <div className="text-sm font-medium mb-1">Sending initial message...</div>
                    <div className="text-xs text-muted-foreground">Dispatching the first message now.</div>
                  </div>
                ) : processedMessages.length === 0 && !isLoading && !isLoadingThreadState ? (
                  <div className="text-center text-muted-foreground py-8">
                    {!threadId ? (
                      isCreatingThread ? (
                        <div>
                          <div className="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full mx-auto mb-3" />
                          <div className="text-sm font-medium text-foreground">Hey, how may I help you?</div>
                        </div>
                      ) : (
                        <div>
                          <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-3">
                            <Plus className="h-5 w-5 text-primary" />
                          </div>
                          <div className="text-sm font-medium mb-2">Start Your First Conversation</div>
                          <div className="text-xs mb-4">
                            {isRuntimeDisabled
                              ? "Agent runtime is disabled."
                              : "No threads yet. Create one to start chatting."}
                          </div>
                          <Button
                            onClick={handleNewThread}
                            size="sm"
                            className="mx-auto"
                            disabled={!currentProject || isRuntimeDisabled}
                          >
                            <Plus className="h-3.5 w-3.5 mr-1.5" />
                            {isRuntimeDisabled ? "Disabled" : "New Thread"}
                          </Button>
                        </div>
                      )
                    ) : (
                      <div>
                        <div className="text-sm font-medium text-foreground">Hey, how may I help you?</div>
                        <div className="text-xs mt-1">Type a message below to begin.</div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {orderedMessagesForRender.map((data) => (
                      <ChatMessage
                        key={data.messageId}
                        message={data.message}
                        toolCalls={data.toolCalls}
                        nestedMessages={data.nestedMessages}
                        messageMetadata={data.messageMetadata}
                        executionContext={data.executionContext}
                        showAvatar={data.showAvatar ?? true}
                        showAgentLabel={data.showAgentLabel ?? true}
                        onSelectSubAgent={handleSelectSubAgent}
                        selectedSubAgent={selectedSubAgent}
                      />
                    ))}

                    {(isLoading || isRetrying) && !isWaitingApproval && (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <div className="animate-spin h-3.5 w-3.5 border-2 border-primary border-t-transparent rounded-full" />
                        <span className="text-xs">
                          {isRetrying ? "Reconnecting..." : `${currentAgentLabel || "Agent"} is thinking...`}
                        </span>
                      </div>
                    )}
                  </>
                )}

                {pendingCheckpoint && (
                  <div className="mb-3">
                    <ApprovalCheckpointCard
                      checkpoint={pendingCheckpoint}
                      onApprove={handleApproveCheckpoint}
                      onReject={handleRejectCheckpoint}
                    />
                  </div>
                )}

                {isWaitingApproval && !pendingCheckpoint && (
                  <div className="flex items-center gap-2 text-yellow-500 bg-yellow-950/10 px-3 py-2 rounded-sm border border-yellow-700/30">
                    <PauseCircle className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-medium">Awaiting your approval</span>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Chat Input */}
            <div className="border-t border-border bg-panel shrink-0">
              {isStopped && !isLoading && (
                <div className="px-3 py-2 border-b border-border bg-muted/30">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 text-xs text-foreground">
                      <PauseCircle className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="font-medium">Paused.</span>
                      <span className="text-muted-foreground">Resume to continue.</span>
                    </div>
                    <Button onClick={handleResumeWorkflow} variant="outline" size="sm" className="h-7 text-xs px-2">
                      <RotateCcw className="h-3 w-3 mr-1" />
                      Resume
                    </Button>
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="flex gap-2 p-3 items-end">
                <div className="flex-1 relative">
                  <textarea
                    ref={sidebarTextareaRef}
                    rows={1}
                    value={input}
                    onChange={handleInputChange}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={
                      isRuntimeDisabled
                        ? "Runtime disabled"
                        : !threadId
                          ? "Select a thread..."
                          : isLoading
                            ? "Agent responding..."
                            : "Type a message..."
                    }
                    className="w-full bg-background border border-border rounded-md px-3 py-2 pr-16 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary resize-none overflow-hidden leading-5 transition-colors"
                    style={{ minHeight: '36px', maxHeight: '200px', overflowY: 'auto' }}
                    disabled={isLoading || isRuntimeDisabled || !threadId}
                  />
                  <div className="absolute right-1.5 bottom-1.5 flex gap-0.5">
                    <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" disabled={isRuntimeDisabled}>
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" disabled={isRuntimeDisabled}>
                      <Zap className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {isLoading ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={handleStopStream}
                    disabled={isStopped}
                    className="h-9 text-xs px-3"
                  >
                    <PauseCircle className="h-3.5 w-3.5 mr-1" />
                    {isStopped ? "Stopping..." : "Stop"}
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    size="sm"
                    className="h-9 w-9 p-0"
                    disabled={!input.trim() || isRuntimeDisabled || !threadId}
                  >
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                )}
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
)
