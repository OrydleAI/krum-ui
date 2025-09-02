"use client"

import React, { useState, useRef, useEffect, useMemo, useCallback, FormEvent } from "react"
import { Send, Plus, Zap, GripVertical, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ChatMessage } from "./chat-messages"
import { FileTree } from "./file-tree"
import { FileViewer } from "./file-viewer"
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
  const [selectedFile, setSelectedFile] = useState<string>("")
  const [fileViewerOpen, setFileViewerOpen] = useState(false)
  const [fileViewerContent, setFileViewerContent] = useState("")
  const [subAgentPanelOpen, setSubAgentPanelOpen] = useState(false)
  const [isThreadHistoryOpen, setIsThreadHistoryOpen] = useState(false); //deep

  const { messages, isLoading, sendMessage, stopStream, chatError, lastMessage } = useChat( //deep
      threadId,
      setThreadId,
      onTodosUpdate,
      onFilesUpdate,
    );

  // Add handleRetry function
  const handleRetry = useCallback(() => {
    if (lastMessage) {
      sendMessage(lastMessage);
    }
  }, [lastMessage, sendMessage]);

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

  const handleFileSelect = (fileName: string, content: string) => {
    setSelectedFile(fileName)
    setFileViewerContent(content)
    setFileViewerOpen(true)
  }

  const handleCloseFileViewer = () => {
    setFileViewerOpen(false)
    setSelectedFile("")
    setFileViewerContent("")
  }

  const handleCloseSubAgentPanel = () => {
    setSubAgentPanelOpen(false)
    setSelectedSubAgent(null)
  }

  const handleAgentChange = (agent: string) => {
    setCurrentAgent(agent as AgentRole)
    // Continue in same thread with new agent
    toast({
      title: "Agent Switched",
      description: `Now chatting with ${agent}. Context preserved.`,
    })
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

  // Show connection status or authentication errors
  if (authError || chatError) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center space-y-4">
          <div className="text-lg font-medium">Connection Issue</div>
          <div className="text-red-500 text-sm">
            {authError || chatError}
          </div>
          <Button onClick={handleRetry}>
            <RotateCcw className="w-4 h-4 mr-2" />
            Retry Connection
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
            <h1 className="text-lg font-semibold">{activeProject?.name || "Project Chat"}</h1>
            {threadId && (
              <div className="text-xs text-muted-foreground">
                Thread: {threadId.slice(0, 8)}...
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleNewThread}
              className="text-xs"
            >
              <Plus className="h-3 w-3 mr-1" />
              New Thread
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div ref={containerRef} className="flex-1 flex overflow-hidden relative">
        {/* Left Panel - Chat Area */}
        <div className="flex flex-col border-r border-border" style={{ width: `${leftPanelWidth}%` }}>
          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 flex flex-col-reverse">
            <div ref={messagesEndRef} />
            {isLoading && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full" />
                <span className="text-sm">{agents.find((a) => a.value === currentAgent)?.label} is thinking...</span>
              </div>
            )}
            {chatError && (
              <div className="bg-red-50 border border-red-200 p-3 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="text-red-700 text-sm">{chatError}</div>
                  <Button variant="ghost" size="sm" onClick={handleRetry}>
                    <RotateCcw className="h-3 w-3 mr-1" />
                    Retry
                  </Button>
                </div>
              </div>
            )}
            <div className="space-y-4 flex flex-col">
              {processedMessages.length === 0 && !isLoading && !isLoadingThreadState ? (
                <div className="text-center text-muted-foreground py-8">
                  <div className="text-lg font-medium mb-2">Welcome to Krum AI</div>
                  <div className="text-sm">Start a conversation with your AI assistant. Select an agent and type your message below.</div>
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
              {/* Agent Selector */}
              <Select value={currentAgent} onValueChange={handleAgentChange}>
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {agents.map((agent) => (
                    <SelectItem key={agent.value} value={agent.value}>
                      <div className="flex items-center gap-2">
                        <div className={`w-3 h-3 rounded-full ${agent.color}`} />
                        {agent.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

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
          className="w-1 bg-border hover:bg-primary/20 cursor-col-resize flex items-center justify-center group"
          onMouseDown={handleMouseDown}
        >
          <GripVertical className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
        </div>

        {/* Right Panel - Tabbed Content */}
        <div className="flex flex-col" style={{ width: `${100 - leftPanelWidth}%` }}>
          <Tabs value={activeTab} onValueChange={(value: any) => setActiveTab(value)} className="flex-1 flex flex-col">
            <TabsList className="grid w-full grid-cols-2 m-4 mb-0">
              <TabsTrigger value="files">Files</TabsTrigger>
              <TabsTrigger value="scrum">Scrum</TabsTrigger>
            </TabsList>

            <TabsContent value="files" className="flex-1 m-4 mt-2">
              <div className="flex flex-col h-full border rounded-lg bg-card">
                <div className="p-4 border-b bg-muted/50">
                  <h3 className="text-sm font-medium">Agent Generated Files</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Files created by agents from memory state
                  </p>
                </div>
                <FileTree
                  files={files}
                  onFileSelect={handleFileSelect}
                  selectedFile={selectedFile}
                />
              </div>
            </TabsContent>

            <TabsContent value="scrum" className="flex-1 m-4 mt-2">
              <ScrumTab />
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* Bottom Todo List - Following Deep Agents pattern */}
      <TodoList 
        todos={todos}
        className="border-t"
      />

      {/* File Viewer Modal */}
      <FileViewer
        fileName={selectedFile}
        content={fileViewerContent}
        isOpen={fileViewerOpen}
        onClose={handleCloseFileViewer}
      />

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
