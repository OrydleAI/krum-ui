"use client"

import type React from "react"

import { useState } from "react"
import { motion } from "framer-motion"
import { Plus, Send, Zap, Search, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { FileUploadModal } from "./file-upload-modal"
import { ToolsModal } from "./tools-modal"
import { ProjectCreationLoading } from "@/components/loading/project-creation-loading"
import { useProjectStore } from "@/lib/stores/app-store"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { useSession } from "next-auth/react"
import Link from "next/link"
import { createProject } from "@/lib/actions/projects"
import { createThreadInProject } from "@/lib/actions/threads"
import { createClient } from "@/lib/langgraph/client"
import { useAuthContext } from "@/providers/langgraph-auth"

export function Homepage() {
  const router = useRouter()
  const { toast } = useToast()
  const { data: session, status } = useSession()
  const { session: authSession } = useAuthContext()
  const [input, setInput] = useState("")
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [showToolsModal, setShowToolsModal] = useState(false)
  const [isCreatingProject, setIsCreatingProject] = useState(false)

  // Show loading state while checking authentication
  if (status === "loading") {
    return (
      <div className="h-full bg-gradient-to-br from-background to-muted flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  // Show sign in prompt for unauthenticated users
  if (!session) {
    return (
      <div className="h-full bg-gradient-to-br from-background to-muted flex items-center justify-center p-6">
        <div className="w-full max-w-md text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-4xl font-bold text-foreground mb-4 font-[family-name:var(--font-work-sans)]">
              Welcome to Krum AI
            </h1>
            <p className="text-xl text-muted-foreground mb-8 font-[family-name:var(--font-open-sans)]">
              Transform your ideas into fully-planned software projects with our multi-agent development team
            </p>
            <div className="space-y-3">
              <Button asChild className="w-full" size="lg">
                <Link href="/login">Sign In</Link>
              </Button>
              <Button asChild variant="outline" className="w-full" size="lg">
                <Link href="/signup">Create Account</Link>
              </Button>
            </div>
          </motion.div>
        </div>
      </div>
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || !session?.user?.id || !authSession?.accessToken) return

    setIsCreatingProject(true)
    
    try {
      // 1. Create project in database
      const projectResult = await createProject(
        input.slice(0, 50) + (input.length > 50 ? "..." : ""), // Project name (truncated)
        parseInt(session.user.id), // userId
        input // Project description (full message)
      )

      if (!projectResult.success || !projectResult.project) {
        throw new Error(projectResult.error || "Failed to create project")
      }

      const project = projectResult.project

      // 2. Create LangGraph thread
      const langGraphClient = createClient(authSession.accessToken)
      const thread = await langGraphClient.threads.create()

      // 3. Store thread metadata in database
      const threadResult = await createThreadInProject(
        project.id,
        thread.thread_id,
        parseInt(session.user.id),
        input.slice(0, 100) + (input.length > 100 ? "..." : "") // Thread title
      )

      if (!threadResult.success) {
        console.warn("Failed to store thread metadata:", threadResult.error)
        // Continue anyway - the LangGraph thread exists
      }

      // 4. Navigate to the chat interface with the message to be sent
      // The chat interface will handle sending the message to LangGraph
      router.push(`/chat?projectId=${project.id}&threadId=${thread.thread_id}&initialMessage=${encodeURIComponent(input)}`)

      toast({
        title: "Project Created",
        description: `"${project.name}" has been created successfully!`,
      })

    } catch (error) {
      console.error("Error creating project and thread:", error)
      toast({
        title: "Error",
        description: "Failed to create project. Please try again.",
        variant: "destructive",
      })
    } finally {
      setIsCreatingProject(false)
    }
  }

  const handleProjectCreationComplete = () => {
    // This function is no longer needed but kept for compatibility
    setIsCreatingProject(false)
  }

  if (isCreatingProject) {
    return <ProjectCreationLoading onComplete={handleProjectCreationComplete} />
  }

  return (
    <div className="h-full bg-gradient-to-br from-background to-muted flex items-center justify-center p-6">
      <div className="w-full max-w-4xl">
        {/* Welcome Section */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center mb-12"
        >
          <h1 className="text-4xl font-bold text-foreground mb-4 font-[family-name:var(--font-work-sans)]">
            Welcome back, {session.user?.name?.split(' ')[0] || 'there'}!
          </h1>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto font-[family-name:var(--font-open-sans)]">
            Ready to transform your next idea into a fully-planned software project?
          </p>
        </motion.div>

        {/* Chat Input Section */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="relative"
        >
          <form onSubmit={handleSubmit} className="relative">
            <div className="relative bg-card rounded-2xl shadow-lg border border-border focus-within:ring-2 focus-within:ring-ring focus-within:border-transparent transition-all duration-200">
              {/* Left side - Upload button */}
              <div className="absolute left-4 top-1/2 -translate-y-1/2 z-10">
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-10 w-10 p-0 hover:bg-accent hover:scale-105 transition-all duration-200"
                        onClick={() => setShowUploadModal(true)}
                      >
                        <Plus className="h-5 w-5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Upload files or connect GitHub</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>

              {/* Input field */}
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Describe your software project..."
                className="pl-16 pr-32 py-6 text-lg border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 font-[family-name:var(--font-open-sans)]"
              />

              {/* Right side - Tools and Send */}
              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-2">
                {/* Tools dropdown */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-10 w-10 p-0 hover:bg-accent hover:scale-105 transition-all duration-200"
                    >
                      <Zap className="h-5 w-5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem onClick={() => setShowToolsModal(true)}>
                      <Search className="mr-2 h-4 w-4" />
                      Market Research
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setShowToolsModal(true)}>
                      <Zap className="mr-2 h-4 w-4" />
                      Brainstorm Ideas
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* Send button */}
                <Button
                  type="submit"
                  size="sm"
                  className="h-10 w-10 p-0 hover:scale-105 transition-all duration-200"
                  disabled={!input.trim()}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </form>

          {/* Quick suggestions */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.4 }}
            className="mt-6 flex flex-wrap justify-center gap-3"
          >
            {[
              "Build a task management app",
              "Create an e-commerce platform",
              "Design a social media dashboard",
              "Develop a learning management system",
            ].map((suggestion, index) => (
              <Button
                key={index}
                variant="outline"
                size="sm"
                className="hover:scale-105 transition-all duration-200 bg-transparent"
                onClick={() => setInput(suggestion)}
              >
                {suggestion}
              </Button>
            ))}
          </motion.div>
        </motion.div>

        {/* Feature highlights */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.6 }}
          className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-6"
        >
          {[
            {
              icon: Search,
              title: "AI Analysis",
              description: "Our analyst agent researches and creates comprehensive project briefs",
            },
            {
              icon: Zap,
              title: "Smart Planning",
              description: "Product managers generate detailed requirements and user stories",
            },
            {
              icon: Upload,
              title: "Architecture Design",
              description: "Technical architects create scalable system designs and documentation",
            },
          ].map((feature, index) => (
            <div
              key={index}
              className="bg-card/60 backdrop-blur-sm rounded-xl p-6 border border-border hover:shadow-md transition-all duration-200"
            >
              <feature.icon className="h-8 w-8 text-primary mb-4" />
              <h3 className="font-semibold text-foreground mb-2 font-[family-name:var(--font-work-sans)]">
                {feature.title}
              </h3>
              <p className="text-sm text-muted-foreground font-[family-name:var(--font-open-sans)]">
                {feature.description}
              </p>
            </div>
          ))}
        </motion.div>
      </div>

      {/* Modals */}
      <FileUploadModal open={showUploadModal} onOpenChange={setShowUploadModal} />
      <ToolsModal open={showToolsModal} onOpenChange={setShowToolsModal} />
    </div>
  )
}
