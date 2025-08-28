"use client"

import type React from "react"
import { useState, useRef, useEffect } from "react"
import { Send, Plus, Zap, GripVertical } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ChatMessages } from "./chat-messages"
import { WorkflowProgress } from "../shared/workflow-progress"
import { CanvasTab } from "./canvas-tab"
import { ScrumTab } from "./scrum-tab"
import { useProjectStore, useUIStore, useAgentStore } from "@/lib/stores/app-store"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"

interface ChatMessage {
  id: string
  content: string
  role: "user" | "assistant"
  createdAt: Date
}

export function MainChatInterface() {
  const router = useRouter()
  const { toast } = useToast()
  const { activeProject } = useProjectStore()
  const { activeTab, setActiveTab, currentAgent, setCurrentAgent } = useUIStore()
  const { workflowStep, setWorkflowStep } = useAgentStore()
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [leftPanelWidth, setLeftPanelWidth] = useState(35)
  const [isDragging, setIsDragging] = useState(false)

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInput(e.target.value)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || isLoading) return

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      content: input,
      role: "user",
      createdAt: new Date(),
    }

    setMessages((prev) => [...prev, userMessage])
    setInput("")
    setIsLoading(true)

    try {
      setTimeout(() => {
        const agentResponses = {
          analyst:
            "I'll analyze your requirements and create a comprehensive project brief. Let me break down the key components and user needs...",
          pm: "Based on the analysis, I'll create a detailed Product Requirements Document with user stories, acceptance criteria, and technical specifications...",
          architect:
            "I'll design the system architecture, including database schema, API endpoints, and component structure for optimal scalability...",
          sm: "I'll break this down into manageable user stories and create a sprint backlog. Let me organize these into actionable tasks...",
        }

        const assistantMessage: ChatMessage = {
          id: (Date.now() + 1).toString(),
          content: agentResponses[currentAgent as keyof typeof agentResponses] || "I'm here to help with your project!",
          role: "assistant",
          createdAt: new Date(),
        }

        setMessages((prev) => [...prev, assistantMessage])
        setIsLoading(false)

        // Auto-advance workflow step based on agent responses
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
          setCurrentAgent("sm")
          setActiveTab("scrum")
          toast({
            title: "Workflow Advanced",
            description: "Moving to Stories phase. Check the Scrum board!",
          })
        }
      }, 1500)
    } catch (error) {
      setIsLoading(false)
      toast({
        title: "Error",
        description: "Failed to send message. Please try again.",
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
    { value: "architect", label: "Architect", color: "bg-purple-500" },
    { value: "sm", label: "Scrum Master", color: "bg-orange-500" },
  ] as const

  return (
    <div className="h-full flex flex-col">
      {/* Header with project name and workflow progress */}
      <div className="border-b border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">{activeProject?.name || "Project Chat"}</h1>
          <WorkflowProgress currentStep={workflowStep} isProcessing={isLoading} />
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
            <div className="space-y-4 flex flex-col">
              <ChatMessages
                messages={messages.map((msg) => ({
                  id: msg.id,
                  content: msg.content,
                  sender: msg.role === "user" ? "user" : currentAgent,
                  timestamp: msg.createdAt,
                  type: "message" as const,
                }))}
              />
            </div>
          </div>

          {/* Chat Input */}
          <div className="border-t border-border p-4">
            <form onSubmit={handleSubmit} className="flex gap-2">
              {/* Agent Selector */}
              <Select value={currentAgent} onValueChange={(value: any) => setCurrentAgent(value)}>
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
                  placeholder="Type your message..."
                  className="pr-20"
                  disabled={isLoading}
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
              <Button type="submit" disabled={!input.trim() || isLoading}>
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
