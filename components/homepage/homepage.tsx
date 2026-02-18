"use client"

import type React from "react"

import { useState, useRef, useEffect } from "react"
import { motion } from "framer-motion"
import { Plus, Send, Zap, Search, Upload, MoreHorizontal, RefreshCw, ChevronLeft, ChevronRight, User, Settings, LogOut, Trash2, Loader2 } from "lucide-react"
import { DeleteProjectDialog } from "@/components/homepage/delete-project-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FileUploadModal } from "./file-upload-modal"
import { ToolsModal } from "./tools-modal"
import { useProjectStore } from "@/lib/stores/app-store"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { useSession, signOut } from "next-auth/react"
import Link from "next/link"
import { createProject } from "@/lib/actions/projects"
import { createThreadInProject } from "@/lib/actions/threads"
import { createClient } from "@/lib/langgraph/client"
import { useAuthContext } from "@/providers/langgraph-auth"
import { useProjects } from "@/hooks/use-projects"
import { formatDistanceToNow } from "date-fns"
import { isAgentRuntimeEnabled } from "@/lib/config/runtime-flags"
import {
  hashInitialMessage,
  normalizeInitialMessage,
  type PendingInitialMessagePayload,
} from "@/lib/utils/initial-message"

export function Homepage() {
  const router = useRouter()
  const { toast } = useToast()
  const { data: session, status } = useSession()
  const { session: authSession } = useAuthContext()
  const agentRuntimeEnabled = isAgentRuntimeEnabled
  const [input, setInput] = useState("")
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [showToolsModal, setShowToolsModal] = useState(false)
  const [isCreatingProject, setIsCreatingProject] = useState(false)
  const [deleteProjectId, setDeleteProjectId] = useState<number | null>(null)
  const [deleteProjectName, setDeleteProjectName] = useState<string>('')
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const setPendingInitialMessage = useProjectStore((state) => state.setPendingInitialMessage)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  
  // Request locking to prevent double submissions
  const isSubmittingRef = useRef(false)
  const hasNavigatedRef = useRef(false)

  // Fetch projects data
  const { projects, loading: projectsLoading, refetch: refetchProjects } = useProjects()

  // Handle delete project
  const handleDeleteClick = (project: any) => {
    setDeleteProjectId(project.id)
    // Ensure project.name is converted to string
    setDeleteProjectName(String(project.name || 'Unnamed Project'))
    setShowDeleteDialog(true)
  }

  const handleDeleteSuccess = () => {
    refetchProjects()
    setDeleteProjectId(null)
    setDeleteProjectName('')
  }

  // Auto-resize textarea function
  const adjustTextareaHeight = () => {
    const textarea = textareaRef.current
    if (textarea) {
      textarea.style.height = 'auto'
      const newHeight = Math.min(textarea.scrollHeight, 200) // Max height of 200px
      textarea.style.height = `${newHeight}px`
    }
  }

  // Auto-resize on input change
  useEffect(() => {
    adjustTextareaHeight()
  }, [input])

  // Handle input change
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
  }

  // Handle key press for submission
  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (input.trim()) {
        handleSubmit(e as any)
      }
    }
  }

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1)
  const [projectsPerPage, setProjectsPerPage] = useState(8)

  // Calculate pagination
  const totalProjects = projects.length
  const totalPages = Math.ceil(totalProjects / projectsPerPage)
  const startIndex = (currentPage - 1) * projectsPerPage
  const endIndex = Math.min(startIndex + projectsPerPage, totalProjects)
  const currentProjects = projects.slice(startIndex, endIndex)
  
  // Reset to page 1 if current page is out of bounds
  if (currentPage > totalPages && totalPages > 0) {
    setCurrentPage(1)
  }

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
    
    // Prevent double submissions with ref-based locking
    if (isSubmittingRef.current || hasNavigatedRef.current) return
    if (!input.trim() || !session?.user?.id) return
    if (agentRuntimeEnabled && !authSession?.accessToken) return

    isSubmittingRef.current = true
    setIsCreatingProject(true)
    
    try {
      const normalizedMessage = normalizeInitialMessage(input)
      if (!normalizedMessage) {
        throw new Error("Initial message cannot be empty")
      }

      // Step 1: Create project in database (this is the critical path)
      const projectResult = await createProject(
        input.slice(0, 50) + (input.length > 50 ? "..." : ""), // Project name (truncated)
        parseInt(session.user.id), // userId
        input // Project description (full message)
      )

      if (!projectResult.success || !projectResult.project) {
        throw new Error(projectResult.error || "Failed to create project")
      }

      const project = projectResult.project

      // Step 2: If runtime is disabled, navigate project-only (no LangGraph thread/bootstrap).
      if (!hasNavigatedRef.current) {
        hasNavigatedRef.current = true
        if (!agentRuntimeEnabled) {
          router.push(`/chat?projectId=${project.id}`)
          return
        }
      }

      // Step 3: Runtime enabled path - create thread and bootstrap payload.
      const langGraphClient = createClient(authSession!.accessToken)
      const newThread = await langGraphClient.threads.create()
      const threadTitle = normalizedMessage.slice(0, 100)
      const threadResult = await createThreadInProject(
        project.id,
        newThread.thread_id,
        parseInt(session.user.id),
        threadTitle + (normalizedMessage.length > 100 ? "..." : ""),
      )

      if (!threadResult.success) {
        toast({
          title: "Thread Metadata Warning",
          description:
            "Thread was created but metadata storage failed. Chat will still open for retry.",
          variant: "destructive",
        })
      }

      const pendingPayload: PendingInitialMessagePayload = {
        projectId: project.id,
        threadId: newThread.thread_id,
        message: normalizedMessage,
        messageHash: hashInitialMessage(normalizedMessage),
        createdAt: Date.now(),
      }

      setPendingInitialMessage(pendingPayload)

      if (!hasNavigatedRef.current) {
        hasNavigatedRef.current = true
      }
      router.push(`/chat?projectId=${project.id}&threadId=${newThread.thread_id}`)

    } catch (error) {
      console.error("Error creating project:", error)
      toast({
        title: "Error",
        description: "Failed to create project. Please try again.",
        variant: "destructive",
      })
      // Reset refs on error to allow retry
      isSubmittingRef.current = false
      hasNavigatedRef.current = false
    } finally {
    setIsCreatingProject(false)
    }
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
      <div className="flex-1 bg-gradient-to-br from-background to-muted overflow-y-auto p-6">
        <div className="w-full max-w-4xl mx-auto">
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
              {/* Textarea field - full width */}
              <Textarea
                ref={textareaRef}
                value={input}
                onChange={handleInputChange}
                onKeyDown={handleKeyPress}
                placeholder="Describe your software project..."
                className="w-full px-6 pt-6 pb-2 text-lg border-0 bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 font-[family-name:var(--font-open-sans)] resize-none min-h-[6rem] max-h-[12rem] overflow-y-auto"
                rows={3}
              />

              {/* Bottom row with icons */}
              <div className="flex items-center justify-between px-4 pb-4">
                {/* Left side - Upload button */}
                <div className="flex items-center gap-2">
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

                {/* Right side - Tools and Send */}
                <div className="flex items-center gap-2">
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

                {/* Send button with inline loading */}
                <Button
                  type="submit"
                  size="sm"
                  className="h-10 w-10 p-0 hover:scale-105 transition-all duration-200"
                  disabled={!input.trim() || isCreatingProject}
                >
                  {isCreatingProject ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
                </div>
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
                disabled={isCreatingProject}
              >
                {suggestion}
              </Button>
            ))}
          </motion.div>
        </motion.div>

        {/* Recent Projects Section */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.6 }}
          className="mt-16 bg-card rounded-xl border border-border overflow-hidden"
        >
          <Tabs defaultValue="recent-projects" className="w-full">
            <div className="flex items-center justify-between p-6 border-b border-border">
              <div className="grid w-fit grid-cols-1">
                  Recent Projects
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={refetchProjects}
                disabled={projectsLoading}
              >
                <RefreshCw className={`h-4 w-4 ${projectsLoading ? 'animate-spin' : ''}`} />
              </Button>
            </div>

            <TabsContent value="recent-projects" className="m-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border">
                      <TableHead className="text-left font-medium text-muted-foreground/70 px-6 py-3">
                        Name
                      </TableHead>
                      <TableHead className="text-left font-medium text-muted-foreground/70 px-6 py-3">
                        Description
                      </TableHead>
                      <TableHead className="text-left font-medium text-muted-foreground/70 px-6 py-3">
                        Threads count
                      </TableHead>
                      <TableHead className="text-right font-medium text-muted-foreground/70 px-6 py-3">
                        Last modified
                      </TableHead>
                      <TableHead className="w-[50px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {projectsLoading ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                          <div className="flex items-center justify-center gap-2">
                            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary"></div>
                            Loading projects...
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : currentProjects.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                          No projects found. Create your first project above to get started.
                        </TableCell>
                      </TableRow>
                    ) : (
                      // Render current page projects
                      currentProjects.map((project) => (
                        <TableRow 
                          key={project.id} 
                          className="border-border hover:bg-muted/50 transition-colors group"
                        >
                          <TableCell 
                            className="px-6 py-4 cursor-pointer" 
                            onClick={() => router.push(`/chat?projectId=${project.id}`)}
                          >
                            <div className="flex items-center gap-2">
                              <div className="font-medium text-foreground">{project.name}</div>
                              {project.sandbox_id ? (
                                <span className="text-xs px-2 py-0.5 rounded-full bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/20">
                                  🚀 Sandbox
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell 
                            className="px-6 py-4 cursor-pointer" 
                            onClick={() => router.push(`/chat?projectId=${project.id}`)}
                          >
                            <div className="text-sm text-muted-foreground max-w-md truncate">
                              {project.description || "No description"}
                            </div>
                          </TableCell>
                          <TableCell 
                            className="px-6 py-4 cursor-pointer" 
                            onClick={() => router.push(`/chat?projectId=${project.id}`)}
                          >
                            <div className="text-sm text-foreground">
                              {project.langgraph_thread_count || 0}
                            </div>
                          </TableCell>
                          <TableCell 
                            className="px-6 py-4 text-right cursor-pointer" 
                            onClick={() => router.push(`/chat?projectId=${project.id}`)}
                          >
                            <div className="text-sm text-muted-foreground">
                              {project.updated_at 
                                ? formatDistanceToNow(new Date(project.updated_at), { addSuffix: true })
                                : 'Never'
                              }
                            </div>
                          </TableCell>
                          <TableCell className="px-2 py-4">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleDeleteClick(project)
                              }}
                              className="h-8 w-8 p-0 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                    
                    {/* Fill empty rows to maintain fixed height for 8 projects */}
                    {!projectsLoading && Array.from({ length: projectsPerPage - currentProjects.length }).map((_, index) => (
                      <TableRow key={`empty-${index}`} className="border-border pointer-events-none">
                        <TableCell className="px-6 py-4">&nbsp;</TableCell>
                        <TableCell className="px-6 py-4">&nbsp;</TableCell>
                        <TableCell className="px-6 py-4">&nbsp;</TableCell>
                        <TableCell className="px-6 py-4">&nbsp;</TableCell>
                        <TableCell className="px-2 py-4">&nbsp;</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              
              {/* Pagination Footer */}
              <div className="flex items-center justify-between px-6 py-3 border-t border-border">
                <div className="text-sm text-muted-foreground/70">
                  {totalProjects === 0 
                    ? "Showing 0 projects"
                    : `Showing ${startIndex + 1}-${endIndex} out of ${totalProjects}`
                  }
                </div>
                
                {/* Pagination Controls */}
                <div className="flex items-center gap-4">
                  {/* Previous/Next Buttons */}
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setCurrentPage(currentPage - 1)}
                      disabled={currentPage <= 1}
                      className="h-8 w-8 p-0"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <div className="flex items-center justify-center min-w-[32px] h-8 px-2 text-sm border border-border rounded bg-background">
                      {currentPage}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setCurrentPage(currentPage + 1)}
                      disabled={currentPage >= totalPages}
                      className="h-8 w-8 p-0"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                  
                  {/* Projects per page selector */}
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground/70">Projects per page:</span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm" className="h-8 px-3">
                          {projectsPerPage}
                          <ChevronRight className="h-3 w-3 ml-1 rotate-90" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {[8, 16, 32].map((size) => (
                          <DropdownMenuItem
                            key={size}
                            onClick={() => {
                              setProjectsPerPage(size)
                              setCurrentPage(1) // Reset to first page when changing page size
                            }}
                            className={size === projectsPerPage ? "bg-muted" : ""}
                          >
                            {size}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </motion.div>
      </div>
      </div>

      {/* Modals */}
      <FileUploadModal open={showUploadModal} onOpenChange={setShowUploadModal} />
      <ToolsModal open={showToolsModal} onOpenChange={setShowToolsModal} />
      {deleteProjectId !== null && deleteProjectName && (
        <DeleteProjectDialog 
          isOpen={showDeleteDialog}
          onClose={() => setShowDeleteDialog(false)}
          projectId={deleteProjectId}
          projectName={deleteProjectName}
          onSuccess={handleDeleteSuccess}
        />
      )}
    </div>
  )
}
