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

export function Homepage() {
  const router = useRouter()
  const { toast } = useToast()
  const [input, setInput] = useState("")
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [showToolsModal, setShowToolsModal] = useState(false)
  const [isCreatingProject, setIsCreatingProject] = useState(false)
  const { addProject, setActiveProject } = useProjectStore()

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim()) return

    setIsCreatingProject(true)
  }

  const handleProjectCreationComplete = () => {
    // Create new project
    const newProject = {
      id: crypto.randomUUID(),
      name: input.slice(0, 50) + (input.length > 50 ? "..." : ""),
      description: input,
      lastActivity: new Date(),
      status: "active" as const,
      workflowStep: "brief" as const,
    }

    addProject(newProject)
    setActiveProject(newProject)
    setIsCreatingProject(false)
    setInput("") // Clear input after project creation

    toast({
      title: "Project Created",
      description: "Your project has been created successfully!",
    })

    router.push("/chat")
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
            Welcome to Krum AI
          </h1>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto font-[family-name:var(--font-open-sans)]">
            Transform your ideas into fully-planned software projects with our multi-agent development team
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
