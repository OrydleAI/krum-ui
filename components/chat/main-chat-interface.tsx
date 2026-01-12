"use client"

import React, { useState, useRef, useEffect, useMemo, useCallback, FormEvent } from "react"
import { Send, Plus, Zap, GripVertical, RotateCcw, ChevronDown, User, Settings, LogOut, FolderOpen, PauseCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
import { SubAgentPanel } from "./sub-agent-panel"
import { ScrumTab } from "./scrum-tab"
import { PreviewTab } from "./preview-tab"
import { CurrentAgentIndicator } from "./current-agent-indicator"
import { ApprovalCheckpointCard } from "./approval-checkpoint"
import { EnhancedWorkflowProgress } from "./enhanced-workflow-progress"
import { useProjectStore, useUIStore, useAgentStore } from "@/lib/stores/app-store"
import type { TodoItem, SubAgent, ToolCall, ApprovalCheckpoint } from "@/lib/types/agent-state"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { Message } from "@langchain/langgraph-sdk"
import { extractStringFromMessageContent } from "@/lib/utils"
import { useChat } from "../../hooks/useChat";
import { useAgentState, mapWorkflowStatus } from "@/hooks/use-agent-state"
import { useProjects } from "@/hooks/use-projects"
import { useProjectThreads } from "@/hooks/use-project-threads"
import { useSession, signOut } from "next-auth/react"
import { formatDistanceToNow } from "date-fns"
import type { Project, ProjectThread } from "@/lib/types/database";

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
  initialMessage?: string | null;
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
    initialMessage,
  }) => {
  const { toast } = useToast()
  const { activeProject } = useProjectStore()
  const { activeTab, setActiveTab } = useUIStore()
  const { workflowStep, setWorkflowStep } = useAgentStore()
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const hasAutoSentRef = useRef(false);
  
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
  
  // Files and todos state from agent memory
  const [agentFiles, setAgentFiles] = useState<Record<string, string>>({})
  const [agentTodos, setAgentTodos] = useState<TodoItem[]>([])
  const [agentSubAgents, setAgentSubAgents] = useState<SubAgent[]>([])
  const [agentToolCalls, setAgentToolCalls] = useState<ToolCall[]>([])
  const [subAgentPanelOpen, setSubAgentPanelOpen] = useState(false)
  const [isThreadHistoryOpen, setIsThreadHistoryOpen] = useState(false);

  // Enhanced useChat hook with interrupt support
  const { 
    messages, 
    isLoading, 
    sendMessage, 
    stopStream, 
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
    workflowStatus: chatWorkflowStatus,
    streamState,
  } = useChat(
      threadId,
      setThreadId,
      onTodosUpdate,
      onFilesUpdate,
      currentProject?.sandbox_id,
    );
  
  // Use agent state hook for additional state extraction
  const agentState = useAgentState(
    streamState,
    isLoading,
    pendingInterrupt
  );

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

  // Auto-send initial message from homepage
  useEffect(() => {
    if (initialMessage && !isLoading && messages.length === 0 && !hasAutoSentRef.current) {
      const decodedMessage = decodeURIComponent(initialMessage);
      hasAutoSentRef.current = true;
      sendMessage(decodedMessage);
      
      // Remove the initialMessage from URL to prevent re-sending
      const url = new URL(window.location.href);
      url.searchParams.delete('initialMessage');
      window.history.replaceState({}, '', url.toString());
    }
  }, [initialMessage, isLoading, messages.length]);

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

  // Handle sub-agent selection and panel opening
  const handleSelectSubAgent = useCallback((subAgent: SubAgent) => {
    setSelectedSubAgent(subAgent);
    setSubAgentPanelOpen(true);
  }, [setSelectedSubAgent]);

  // Navigation handlers
  const handleNewProject = () => {
    router.push("/")
  }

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
        const messageText = input.trim();
        if (!messageText || isLoading) return;
        sendMessage(messageText);
        setInput("");
      },
      [input, isLoading, sendMessage],
    );

  const handleNewThread = useCallback(() => {
      // Cancel any ongoing thread when creating new thread
      if (isLoading) {
        stopStream();
      }
      setIsThreadHistoryOpen(false);
      onNewThread();
    }, [isLoading, stopStream, onNewThread]);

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

    const processedMessages = useMemo(() => {
      /* 
    1. Loop through all messages
    2. For each AI message, add the AI message, and any tool calls to the messageMap
    3. For each tool message, find the corresponding tool call in the messageMap and update the status and output
    */
      const messageMap = new Map<string, any>();
      messages.forEach((message: Message) => {
        if (message.type === "ai") {
          const toolCallsInMessage: any[] = [];
          if (
            message.additional_kwargs?.tool_calls &&
            Array.isArray(message.additional_kwargs.tool_calls)
          ) {
            toolCallsInMessage.push(...message.additional_kwargs.tool_calls);
          } else if (message.tool_calls && Array.isArray(message.tool_calls)) {
            toolCallsInMessage.push(
              ...message.tool_calls.filter(
                (toolCall: any) => toolCall.name !== "",
              ),
            );
          } else if (Array.isArray(message.content)) {
            const toolUseBlocks = message.content.filter(
              (block: any) => block.type === "tool_use",
            );
            toolCallsInMessage.push(...toolUseBlocks);
          }
          const toolCallsWithStatus = toolCallsInMessage.map(
            (toolCall: any) => {
              const name =
                toolCall.function?.name ||
                toolCall.name ||
                toolCall.type ||
                "unknown";
              const args =
                toolCall.function?.arguments ||
                toolCall.args ||
                toolCall.input ||
                {};
              return {
                id: toolCall.id || `tool-${Math.random()}`,
                name,
                args,
                status: "pending" as const,
              } as ToolCall;
            },
          );
          messageMap.set(message.id!, {
            message,
            toolCalls: toolCallsWithStatus,
          });
        } else if (message.type === "tool") {
          const toolCallId = message.tool_call_id;
          if (!toolCallId) {
            return;
          }
          for (const [, data] of messageMap.entries()) {
            const toolCallIndex = data.toolCalls.findIndex(
              (tc: any) => tc.id === toolCallId,
            );
            if (toolCallIndex === -1) {
              continue;
            }
            data.toolCalls[toolCallIndex] = {
              ...data.toolCalls[toolCallIndex],
              status: "completed" as const,
              // TODO: Make this nicer
              result: extractStringFromMessageContent(message),
            };
            break;
          }
        } else if (message.type === "human") {
          messageMap.set(message.id!, {
            message,
            toolCalls: [],
          });
        }
      });
      const processedArray = Array.from(messageMap.values());
      return processedArray.map((data, index) => {
        const prevMessage =
          index > 0 ? processedArray[index - 1].message : null;
        return {
          ...data,
          showAvatar: data.message.type !== prevMessage?.type,
        };
      });
    }, [messages]);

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

  // Agent display mapping for labels
  const agentLabels: Record<string, string> = {
    manager: "Manager",
    analyst: "Business Analyst",
    pm: "Product Manager",
    ux_expert: "UX Expert",
    architect: "Architect",
    planner: "Planner",
    scrum_master: "Scrum Master",
    po: "Product Owner",
    programmer: "Programmer",
    qa: "QA Engineer",
  }

  // Get current agent label for display
  const currentAgentLabel = chatCurrentAgent ? agentLabels[chatCurrentAgent] : null

  // Show connection status or authentication errors only if no messages exist yet
  // If there are messages, show errors in-chat instead of full-page overlay
  if ((authError || chatError) && messages.length === 0) {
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
                    <DropdownMenuItem onClick={handleNewThread}>
                      <Plus className="mr-2 h-4 w-4" />
                      New Thread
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
        {/* Left Panel - Chat Area */}
        <div className="flex flex-col border-r border-border overflow-hidden" style={{ width: `${leftPanelWidth}%` }}>
          {/* Current Agent Indicator + Workflow Progress */}
          {(chatCurrentAgent || isLoading || isWaitingApproval) && (
            <div className="border-b border-border p-3 space-y-2">
              <CurrentAgentIndicator
                currentAgent={chatCurrentAgent || agentState.currentAgent}
                status={isWaitingApproval ? "waiting_approval" : (isLoading ? "working" : agentState.agentStatus)}
                workflowStatus={chatWorkflowStatus || agentState.workflowStatus}
                statusMessage={agentState.statusMessage || undefined}
              />
              {chatWorkflowStatus && (
                <EnhancedWorkflowProgress
                  currentStep={mapWorkflowStatus(chatWorkflowStatus)}
                  isProcessing={isLoading}
                  showLabels={true}
                  size="sm"
                />
              )}
            </div>
          )}
          
          {/* Todo List - At top of chat area */}
          <TodoList 
            todos={todos}
            className=""
          />
          
          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 flex flex-col-reverse">
            <div ref={messagesEndRef} />
            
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
            <div className="space-y-4 flex flex-col">
              {processedMessages.length === 0 && !isLoading && !isLoadingThreadState ? (
                <div className="text-center text-muted-foreground py-12">
                  {!threadId ? (
                    // No thread selected - project has no threads
                    <div>
                      <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Plus className="h-6 w-6 text-primary" />
                      </div>
                      <div className="text-lg font-medium mb-2">Start Your First Conversation</div>
                      <div className="text-sm mb-4">
                        This project doesn't have any threads yet. Click "New Thread" to start your first conversation with Krum AI.
                      </div>
                      <Button 
                        onClick={handleNewThread} 
                        className="mx-auto"
                        disabled={!currentProject}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Start New Thread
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
                processedMessages.map((data) => (
                  <ChatMessage
                    key={data.message.id}
                    message={data.message}
                    toolCalls={data.toolCalls}
                    showAvatar={data.showAvatar}
                    onSelectSubAgent={handleSelectSubAgent}
                    selectedSubAgent={selectedSubAgent}
                  />
                ))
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
                  placeholder={isLoading ? "Agent is responding..." : "Type your message..."}
                  className="pr-20"
                  disabled={isLoading} //conecting also later
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1">
                  <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0">
                    <Plus className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0">
                    <Zap className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Send Button */}
              <Button type="submit" disabled={!input.trim() || isLoading}> {/*conected also later*/}
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </div>

        <div
          className="w-1 bg-border hover:bg-primary/20 cursor-col-resize flex items-center justify-center group shrink-0"
          onMouseDown={handleMouseDown}
        >
          <GripVertical className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
        </div>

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
            <div className="flex-1 overflow-hidden min-h-0">
              {currentProject?.sandbox_id ? (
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
          )}

          {activeTab === "scrum" && (
            <div className="flex-1 overflow-hidden min-h-0">
              <ScrumTab />
            </div>
          )}

          {activeTab === "preview" && (
            <div className="flex-1 overflow-hidden min-h-0">
              <PreviewTab sandboxId={currentProject?.sandbox_id} />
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
