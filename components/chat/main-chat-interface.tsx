"use client"

import type React from "react"
import { useState, useRef, useEffect } from "react"
import { Send, Plus, Zap, GripVertical, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ChatMessages } from "./chat-messages"
import { WorkflowProgress } from "../shared/workflow-progress"
import { CanvasTab } from "./canvas-tab"
import { ScrumTab } from "./scrum-tab"
import { useProjectStore, useUIStore, useAgentStore } from "@/lib/stores/app-store"
import { useLangGraphChat } from "@/hooks/use-langgraph-chat"
import { useLangGraphAuth } from "@/providers/langgraph-auth"
import type { AgentRole } from "@/lib/langgraph/types"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { parseAsString, useQueryState } from "nuqs"

export function MainChatInterface() {
  const router = useRouter()
  const { toast } = useToast()
  const { activeProject } = useProjectStore()
  const { activeTab, setActiveTab, currentAgent, setCurrentAgent } = useUIStore()
  const { workflowStep, setWorkflowStep } = useAgentStore()
  const { isConnected, error: authError } = useLangGraphAuth()
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // URL state management for thread persistence
  const [threadId, setThreadId] = useQueryState('thread', parseAsString)
  const [input, setInput] = useState("")
  const [leftPanelWidth, setLeftPanelWidth] = useState(35)
  const [isDragging, setIsDragging] = useState(false)

  // LangGraph chat integration
  const {
    messages,
    isStreaming,
    error: chatError,
    threadId: currentThreadId,
    sendMessage,
    createNewThread,
    clearMessages,
    retry,
  } = useLangGraphChat({
    agentRole: currentAgent as AgentRole,
    threadId: threadId || undefined,
    onStreamStart: () => {
      toast({
        title: "Agent Processing",
        description: `${currentAgent} is analyzing your request...`,
      })
    },
    onStreamEnd: () => {
      // Auto-advance workflow based on agent completion
      handleWorkflowAdvancement()
    },
    onError: (error) => {
      toast({
        title: "Chat Error",
        description: error.message,
        variant: "destructive",
      })
    },
  })

  // Handle workflow advancement based on current agent and step
  const handleWorkflowAdvancement = () => {
    if (currentAgent === "analyst" && workflowStep === "brief") {
      setWorkflowStep("prd")
      setCurrentAgent("pm")
      toast({
        title: "Workflow Advanced",
        description: "Moving to Product Requirements phase with PM agent.",
      })
    } else if (currentAgent === "pm" && workflowStep === "prd") {
      setWorkflowStep("architecture")
      setCurrentAgent("architect")
      toast({
        title: "Workflow Advanced",
        description: "Moving to Architecture phase with Architect agent.",
      })
    } else if (currentAgent === "architect" && workflowStep === "architecture") {
      setWorkflowStep("stories")
      setCurrentAgent("ux-expert") // Use ux-expert instead of sm
      setActiveTab("scrum")
      toast({
        title: "Workflow Advanced",
        description: "Moving to Stories phase. Check the Scrum board!",
      })
    }
  }

  // Sync thread ID with URL when it changes
  useEffect(() => {
    if (currentThreadId && currentThreadId !== threadId) {
      setThreadId(currentThreadId)
    }
  }, [currentThreadId, threadId, setThreadId])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInput(e.target.value)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || isStreaming || !isConnected) return

    try {
      await sendMessage(input)
      setInput("")
    } catch (error) {
      toast({
        title: "Send Error",
        description: "Failed to send message. Please try again.",
        variant: "destructive",
      })
    }
  }

  const handleNewChat = async () => {
    try {
      const newThreadId = await createNewThread()
      if (newThreadId) {
        setThreadId(newThreadId)
        clearMessages()
        toast({
          title: "New Chat Started",
          description: "Ready for a fresh conversation!",
        })
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to create new chat thread.",
        variant: "destructive",
      })
    }
  }

  const handleAgentChange = (agent: string) => {
    setCurrentAgent(agent as AgentRole)
    // Continue in same thread with new agent
    toast({
      title: "Agent Switched",
      description: `Now chatting with ${agent}. Context preserved.`,
    })
  }

  const handleRetry = async () => {
    try {
      await retry()
    } catch (error) {
      toast({
        title: "Retry Failed",
        description: "Could not retry the last message.",
        variant: "destructive",
      })
    }
  }

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const handleBackToHome = () => {
    router.push("/")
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

  // Show connection status
  if (!isConnected) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center space-y-4">
          <div className="text-lg font-medium">Connecting to LangGraph...</div>
          {authError && (
            <div className="text-red-500 text-sm">{authError}</div>
          )}
          <Button onClick={() => window.location.reload()}>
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
              onClick={handleNewChat}
              className="text-xs"
            >
              <Plus className="h-3 w-3 mr-1" />
              New Chat
            </Button>
            <WorkflowProgress currentStep={workflowStep} isProcessing={isStreaming} />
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
            {isStreaming && (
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
              <ChatMessages
                messages={messages.map((msg) => ({
                  id: msg.id,
                  content: msg.content,
                  sender: msg.sender === "user" ? "user" : currentAgent,
                  timestamp: msg.timestamp,
                  type: "message" as const,
                }))}
              />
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
                  placeholder={isConnected ? "Type your message..." : "Connecting..."}
                  className="pr-20"
                  disabled={isStreaming || !isConnected}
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
              <Button type="submit" disabled={!input.trim() || isStreaming || !isConnected}>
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
              <TabsTrigger value="canvas">Canvas</TabsTrigger>
              <TabsTrigger value="scrum">Scrum</TabsTrigger>
            </TabsList>

            <TabsContent value="canvas" className="flex-1 m-4 mt-2">
              <CanvasTab />
            </TabsContent>

            <TabsContent value="scrum" className="flex-1 m-4 mt-2">
              <ScrumTab />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}
