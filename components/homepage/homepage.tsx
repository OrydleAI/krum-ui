"use client"

import type React from "react"

import { useState, useRef, useEffect } from "react"
import { Plus, Send, Zap, Search, RefreshCw, ChevronLeft, ChevronRight, User, Settings, LogOut, Trash2, Loader2 } from "lucide-react"
import { DeleteProjectDialog } from "@/components/homepage/delete-project-dialog"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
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
import { cn } from "@/lib/utils"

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
  const [deleteProjectName, setDeleteProjectName] = useState<string>("")
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const setPendingInitialMessage = useProjectStore((state) => state.setPendingInitialMessage)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const isSubmittingRef = useRef(false)
  const hasNavigatedRef = useRef(false)

  const { projects, loading: projectsLoading, refetch: refetchProjects } = useProjects()

  const handleDeleteClick = (project: any) => {
    setDeleteProjectId(project.id)
    setDeleteProjectName(String(project.name || "Unnamed Project"))
    setShowDeleteDialog(true)
  }

  const handleDeleteSuccess = () => {
    refetchProjects()
    setDeleteProjectId(null)
    setDeleteProjectName("")
  }

  const adjustTextareaHeight = () => {
    const textarea = textareaRef.current
    if (textarea) {
      textarea.style.height = "auto"
      const newHeight = Math.min(textarea.scrollHeight, 180)
      textarea.style.height = `${newHeight}px`
    }
  }

  useEffect(() => {
    adjustTextareaHeight()
  }, [input])

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
  }

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      if (input.trim()) handleSubmit(e as any)
    }
  }

  const [currentPage, setCurrentPage] = useState(1)
  const [projectsPerPage, setProjectsPerPage] = useState(8)

  const totalProjects = projects.length
  const totalPages = Math.ceil(totalProjects / projectsPerPage)
  const startIndex = (currentPage - 1) * projectsPerPage
  const endIndex = Math.min(startIndex + projectsPerPage, totalProjects)
  const currentProjects = projects.slice(startIndex, endIndex)

  if (currentPage > totalPages && totalPages > 0) {
    setCurrentPage(1)
  }

  // ── Loading / unauthenticated states ──────────────────────────────────────
  if (status === "loading") {
    return (
      <div className="h-full bg-background flex items-center justify-center">
        <div className="flex items-center gap-2 text-muted-foreground text-xs font-mono">
          <div className="h-3.5 w-3.5 border border-primary border-t-transparent rounded-full animate-spin" />
          Loading...
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="h-full bg-background flex items-center justify-center p-6">
        <div className="w-full max-w-sm text-center">
          <div className="w-10 h-10 bg-primary rounded flex items-center justify-center font-bold text-white font-mono text-xl mx-auto mb-6">
            K
          </div>
          <h1 className="text-2xl font-bold font-display text-foreground mb-2 tracking-tight">
            Krum AI
          </h1>
          <p className="text-muted-foreground text-xs font-mono mb-8">
            Multi-agent software development platform
          </p>
          <div className="space-y-2">
            <Button asChild className="w-full">
              <Link href="/login">Sign In</Link>
            </Button>
            <Button asChild variant="outline" className="w-full">
              <Link href="/signup">Create Account</Link>
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (isSubmittingRef.current || hasNavigatedRef.current) return
    if (!input.trim() || !session?.user?.id) return
    if (agentRuntimeEnabled && !authSession?.accessToken) return

    isSubmittingRef.current = true
    setIsCreatingProject(true)

    try {
      const normalizedMessage = normalizeInitialMessage(input)
      if (!normalizedMessage) throw new Error("Initial message cannot be empty")

      const projectResult = await createProject(
        input.slice(0, 50) + (input.length > 50 ? "..." : ""),
        parseInt(session.user.id),
        input,
      )

      if (!projectResult.success || !projectResult.project) {
        throw new Error(projectResult.error || "Failed to create project")
      }

      const project = projectResult.project

      if (!hasNavigatedRef.current) {
        hasNavigatedRef.current = true
        if (!agentRuntimeEnabled) {
          router.push(`/chat?projectId=${project.id}`)
          return
        }
      }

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
          description: "Thread was created but metadata storage failed. Chat will still open for retry.",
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
      if (!hasNavigatedRef.current) hasNavigatedRef.current = true
      router.push(`/chat?projectId=${project.id}&threadId=${newThread.thread_id}`)
    } catch (error) {
      console.error("Error creating project:", error)
      toast({ title: "Error", description: "Failed to create project. Please try again.", variant: "destructive" })
      isSubmittingRef.current = false
      hasNavigatedRef.current = false
    } finally {
      setIsCreatingProject(false)
    }
  }

  const userInitial = session.user?.name?.charAt(0) || session.user?.email?.charAt(0) || "U"

  return (
    <div className="h-full flex flex-col bg-background">
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <header className="h-12 border-b border-border bg-panel/80 backdrop-blur shrink-0 flex items-center justify-between px-4 z-10">
        {/* Brand */}
        <button
          onClick={() => router.push("/")}
          className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
        >
          <div className="w-7 h-7 bg-primary rounded-sm flex items-center justify-center font-bold text-white text-sm font-mono">
            K
          </div>
          <span className="font-bold text-sm tracking-tight text-foreground">Krum</span>
        </button>

        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="w-8 h-8 rounded-none bg-muted border border-border flex items-center justify-center text-muted-foreground hover:border-primary transition-colors cursor-pointer">
              <User className="w-4 h-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={0} className="w-52 rounded-none">
            <DropdownMenuItem className="flex-col items-start gap-0.5 cursor-default select-none">
              <div className="font-medium text-sm text-foreground">{session?.user?.name}</div>
              <div className="text-xs text-muted-foreground">{session?.user?.email}</div>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-sm cursor-pointer">
              <Settings className="mr-2 h-4 w-4" />
              Settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => signOut()} className="text-sm cursor-pointer">
              <LogOut className="mr-2 h-4 w-4" />
              Sign Out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {/* ── Main ────────────────────────────────────────────────────────────── */}
      <main className="flex-1 overflow-y-auto">
        <div className="w-full max-w-3xl mx-auto px-4 pt-20 pb-24">

          {/* Prompt box */}
          <form onSubmit={handleSubmit} className="mb-6">
            <div className={cn(
              "bg-panel border border-border rounded-md overflow-hidden transition-colors duration-150",
              "focus-within:border-primary"
            )}>
              <Textarea
                ref={textareaRef}
                value={input}
                onChange={handleInputChange}
                onKeyDown={handleKeyPress}
                placeholder="Describe your software project..."
                className="w-full bg-transparent border-0 focus-visible:ring-0 px-4 pt-4 pb-2 resize-none min-h-[120px] max-h-[200px] overflow-y-auto font-mono text-sm placeholder:text-muted-foreground"
                rows={4}
              />
              <div className="flex items-center justify-between px-3 py-2 border-t border-border bg-muted/20">
                {/* Left – attach */}
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setShowUploadModal(true)}
                        disabled={isCreatingProject}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="text-xs">Upload files or connect GitHub</TooltipContent>
                  </Tooltip>
                </TooltipProvider>

                {/* Right – tools + send */}
                <div className="flex items-center gap-1.5">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        disabled={isCreatingProject}
                      >
                        <Zap className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onClick={() => setShowToolsModal(true)} className="text-sm cursor-pointer">
                        <Search className="mr-2 h-4 w-4" />
                        Market Research
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setShowToolsModal(true)} className="text-sm cursor-pointer">
                        <Zap className="mr-2 h-4 w-4" />
                        Brainstorm Ideas
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button
                    type="submit"
                    size="icon"
                    className="h-8 w-8 bg-primary hover:bg-primary/85"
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

          {/* Suggestion pills */}
          <div className="flex flex-wrap gap-2 mb-16">
            {[
              "Build a task management app",
              "Create an e-commerce platform",
              "Design a social media dashboard",
              "Develop a learning management system",
            ].map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setInput(suggestion)}
                disabled={isCreatingProject}
                className={cn(
                  "px-3 py-1.5 rounded-sm border border-border bg-panel text-xs font-mono text-muted-foreground",
                  "hover:border-primary hover:text-foreground transition-colors cursor-pointer",
                  "disabled:opacity-40 disabled:cursor-not-allowed",
                )}
              >
                {suggestion}
              </button>
            ))}
          </div>

          {/* Recent Projects table */}
          <div className="border border-border rounded-md overflow-hidden bg-panel">
            {/* Table header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-xs font-mono text-muted-foreground uppercase tracking-widest">
                Recent Projects
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={refetchProjects}
                disabled={projectsLoading}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", projectsLoading && "animate-spin")} />
              </Button>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead className="text-xs font-mono text-muted-foreground uppercase tracking-wide px-4 py-2 h-9">Name</TableHead>
                    <TableHead className="text-xs font-mono text-muted-foreground uppercase tracking-wide px-4 py-2 h-9">Description</TableHead>
                    <TableHead className="text-xs font-mono text-muted-foreground uppercase tracking-wide px-4 py-2 h-9">Threads</TableHead>
                    <TableHead className="text-xs font-mono text-muted-foreground uppercase tracking-wide px-4 py-2 h-9 text-right">Modified</TableHead>
                    <TableHead className="w-[40px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {projectsLoading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-10 text-muted-foreground text-sm font-mono">
                        <div className="flex items-center justify-center gap-2">
                          <div className="h-4 w-4 border border-primary border-t-transparent rounded-full animate-spin" />
                          Loading projects...
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : currentProjects.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-10 text-muted-foreground text-sm font-mono">
                        No projects yet — describe one above to get started.
                      </TableCell>
                    </TableRow>
                  ) : (
                    currentProjects.map((project) => (
                      <TableRow
                        key={project.id}
                        className="border-border hover:bg-muted/30 transition-colors group cursor-pointer"
                        onClick={() => router.push(`/chat?projectId=${project.id}`)}
                      >
                        <TableCell className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-foreground">{project.name}</span>
                            {project.sandbox_id && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-primary/10 text-primary border border-primary/20 font-mono uppercase tracking-wide">
                                Sandbox
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <span className="text-sm text-muted-foreground max-w-xs truncate block">
                            {project.description || "—"}
                          </span>
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <span className="text-sm font-mono text-muted-foreground">
                            {project.langgraph_thread_count || 0}
                          </span>
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right">
                          <span className="text-sm font-mono text-muted-foreground">
                            {project.updated_at
                              ? formatDistanceToNow(new Date(project.updated_at), { addSuffix: true })
                              : "—"}
                          </span>
                        </TableCell>
                        <TableCell className="px-2 py-3">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-destructive/10 hover:text-destructive"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteClick(project)
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                  {/* Empty row filler */}
                  {!projectsLoading &&
                    Array.from({ length: Math.max(0, projectsPerPage - currentProjects.length) }).map((_, i) => (
                      <TableRow key={`empty-${i}`} className="border-border pointer-events-none">
                        <TableCell className="px-4 py-3 h-[44px]" />
                        <TableCell className="px-4 py-3" />
                        <TableCell className="px-4 py-3" />
                        <TableCell className="px-4 py-3" />
                        <TableCell className="px-2 py-3" />
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-border">
              <span className="text-xs font-mono text-muted-foreground">
                {totalProjects === 0
                  ? "0 projects"
                  : `${startIndex + 1}–${endIndex} of ${totalProjects}`}
              </span>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => setCurrentPage((p) => p - 1)}
                    disabled={currentPage <= 1}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <span className="text-xs font-mono text-muted-foreground min-w-[24px] text-center">
                    {currentPage}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => setCurrentPage((p) => p + 1)}
                    disabled={currentPage >= totalPages}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-7 px-2 text-xs font-mono gap-1">
                      {projectsPerPage} / page
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {[8, 16, 32].map((size) => (
                      <DropdownMenuItem
                        key={size}
                        className={cn("text-sm font-mono cursor-pointer", size === projectsPerPage && "text-primary")}
                        onClick={() => { setProjectsPerPage(size); setCurrentPage(1) }}
                      >
                        {size}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </div>
        </div>
      </main>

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
