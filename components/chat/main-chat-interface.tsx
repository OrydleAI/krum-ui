"use client"

import React, { useState, useRef, useEffect, useMemo, useCallback, FormEvent } from "react"
import { Send, Plus, Zap, GripVertical, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ChatMessage } from "./chat-messages"
import { FileExplorer } from "./file-explorer"
import { TodoList } from "./todo-list"
import { SubAgentPanel } from "./sub-agent-panel"
import { ScrumTab } from "./scrum-tab"
import { useProjectStore, useUIStore, useAgentStore } from "@/lib/stores/app-store"
import type { AgentRole } from "@/lib/langgraph/types"
import type { TodoItem, SubAgent, ToolCall } from "@/lib/types/agent-state"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { Message } from "@langchain/langgraph-sdk"
import { extractStringFromMessageContent } from "@/lib/utils"
import { useChat } from "../../hooks/useChat"; //deep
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
  const { activeTab, setActiveTab, currentAgent, setCurrentAgent } = useUIStore()
  const { workflowStep, setWorkflowStep } = useAgentStore()
  const messagesEndRef = useRef<HTMLDivElement>(null) //deep
  const containerRef = useRef<HTMLDivElement>(null)

  // URL state management for thread persistence
  const [input, setInput] = useState("") //deep
  const [leftPanelWidth, setLeftPanelWidth] = useState(35)
  const [isDragging, setIsDragging] = useState(false)
  
  // Files and todos state from agent memory
  const [agentFiles, setAgentFiles] = useState<Record<string, string>>({})
  const [agentTodos, setAgentTodos] = useState<TodoItem[]>([])
  const [agentSubAgents, setAgentSubAgents] = useState<SubAgent[]>([])
  const [agentToolCalls, setAgentToolCalls] = useState<ToolCall[]>([])
  const [subAgentPanelOpen, setSubAgentPanelOpen] = useState(false)
  const [isThreadHistoryOpen, setIsThreadHistoryOpen] = useState(false); //deep

  const { messages, isLoading, sendMessage, stopStream, chatError, lastMessage, retryConnection, isRetrying } = useChat( //deep
      threadId,
      setThreadId,
      onTodosUpdate,
      onFilesUpdate,
    );

  // Auto-send initial message from homepage
  useEffect(() => {
    if (initialMessage && threadId && !isLoading && messages.length === 0) {
      const decodedMessage = decodeURIComponent(initialMessage);
      console.log("Auto-sending initial message:", decodedMessage);
      sendMessage(decodedMessage);
      
      // Remove the initialMessage from URL to prevent re-sending
      const url = new URL(window.location.href);
      url.searchParams.delete('initialMessage');
      window.history.replaceState({}, '', url.toString());
    }
  }, [initialMessage, threadId, isLoading, messages.length, sendMessage]);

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

  const agents = [
    { value: "analyst", label: "Analyst", color: "bg-blue-500" },
    { value: "pm", label: "Product Manager", color: "bg-green-500" },
    { value: "ux-expert", label: "UX Expert", color: "bg-pink-500" },
    { value: "architect", label: "Architect", color: "bg-purple-500" },
  ] as const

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
      {/* Header with project name, workflow progress, and thread controls */}
      <div className="border-b border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold">{currentProject?.name || "Project Chat"}</h1>
              {currentThread && (
                <>
                  <span className="text-muted-foreground">/</span>
                  <span className="text-sm text-muted-foreground">
                    {currentThread.title || `Thread ${currentThread.langgraph_thread_id.slice(0, 8)}`}
                  </span>
                  {currentThread.is_latest && (
                    <span className="text-xs bg-primary/10 text-primary px-2 py-1 rounded-full">
                      Latest
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {threadId && (
              <div className="text-xs text-muted-foreground">
                Thread: {threadId.slice(0, 8)}...
              </div>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleNewThread}
              className="text-xs"
              disabled={!currentProject}
            >
              <Plus className="h-3 w-3 mr-1" />
              New Thread
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div ref={containerRef} className="flex-1 flex overflow-hidden relative min-h-0">
        {/* Left Panel - Chat Area */}
        <div className="flex flex-col border-r border-border overflow-hidden" style={{ width: `${leftPanelWidth}%` }}>
          {/* Todo List - At top of chat area */}
          <TodoList 
            todos={todos}
            className=""
          />
          
          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 flex flex-col-reverse">
            <div ref={messagesEndRef} />
            {(isLoading || isRetrying) && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full" />
                <span className="text-sm">
                  {isRetrying 
                    ? "Reconnecting to LangGraph..." 
                    : `${agents.find((a) => a.value === currentAgent)?.label} is thinking...`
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
          </div>

          {activeTab === "files" && (
            <div className="flex-1 overflow-hidden min-h-0">
              <FileExplorer files={files} className="h-full" />
            </div>
          )}

          {activeTab === "scrum" && (
            <div className="flex-1 overflow-hidden min-h-0">
              <ScrumTab />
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
