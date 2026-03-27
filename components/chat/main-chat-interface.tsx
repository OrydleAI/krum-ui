"use client"

import React, { useState, useRef, useEffect, useCallback, useMemo, FormEvent } from "react"
import {
  Plus,
  ChevronDown,
  User,
  Settings,
  LogOut,
  FolderOpen,
  AlertTriangle,
  PanelLeftClose,
  PanelLeftOpen,
  History,
  Terminal,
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
import { ChatMessageArea } from "./ChatMessageArea"
import { ChatInputBar } from "./ChatInputBar"
import { ArtifactsBar } from "./ArtifactsBar"
import { ChatConnectionError, ChatOfflineBanner } from "./ChatErrorBanner"
import { SandboxFileExplorer } from "@/components/file-system/sandbox-file-explorer"
import { PreviewTab } from "./preview-tab"
import { useProjectStore, useUIStore } from "@/lib/stores/app-store"
import { useFileSystemStore } from "@/lib/stores/file-system-store"
import { useTerminalStore } from "@/lib/stores/terminal-store"
import { useArtifactPanelStore } from "@/lib/stores/artifact-panel-store"
import { triggerLabel as artifactTriggerLabel } from "@/lib/utils/artifact-utils"
import type { TodoItem, SubAgent, MCQAnswer } from "@/lib/types/agent-state"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { useChat } from "../../hooks/useChat"
import { useAgentState } from "@/hooks/use-agent-state"
import { useProjects } from "@/hooks/use-projects"
import { useProjectThreads } from "@/hooks/use-project-threads"
import { useSession, signOut } from "next-auth/react"
import { formatDistanceToNow } from "date-fns"
import type { Project, ProjectThread } from "@/lib/types/database"
import { isFileOperationTool, parseFileOperation } from "@/lib/utils/file-tree-sync"
import type { PendingInitialMessagePayload } from "@/lib/utils/initial-message"
import { cn } from "@/lib/utils"
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable"
import { TerminalPanel } from "@/components/terminal/terminal-panel"
import { createTerminalSession } from "@/lib/actions/terminals"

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
)

interface ChatInterfaceProps {
  threadId: string | null
  selectedSubAgent: SubAgent | null
  setThreadId: (value: string | ((old: string | null) => string | null) | null) => void
  setSelectedSubAgent: (subAgent: SubAgent | null) => void
  onTodosUpdate: (todos: TodoItem[]) => void
  onFilesUpdate: (files: Record<string, string>) => void
  onNewThread: () => void
  isLoadingThreadState: boolean
  isCreatingThread?: boolean
  todos: TodoItem[]
  files: Record<string, string>
  authError?: string | null
  currentProject?: Project | null
  currentThread?: ProjectThread | null
  pendingInitialPayload?: PendingInitialMessagePayload | null
  checkInitialMessagePersisted?: (payload: PendingInitialMessagePayload) => Promise<boolean>
  onInitialDispatchSuccess?: (payload: PendingInitialMessagePayload) => void
  onInitialDispatchFailure?: (payload: PendingInitialMessagePayload) => void
  agentRuntimeEnabled: boolean
}

function buildInitialDispatchKey(payload: PendingInitialMessagePayload): string {
  return `${payload.threadId}:${payload.messageHash}`
}

export const ChatInterface = React.memo<ChatInterfaceProps>(({
  threadId, selectedSubAgent, setThreadId, setSelectedSubAgent,
  onTodosUpdate, onFilesUpdate, onNewThread, isLoadingThreadState,
  isCreatingThread = false,
  todos, files, authError, currentProject, currentThread,
  pendingInitialPayload, checkInitialMessagePersisted,
  onInitialDispatchSuccess, onInitialDispatchFailure, agentRuntimeEnabled,
}) => {
  const initialDispatchStateByKey = useProjectStore((s) => s.initialDispatchStateByKey)
  const claimInitialDispatch = useProjectStore((s) => s.claimInitialDispatch)
  const setInitialDispatchState = useProjectStore((s) => s.setInitialDispatchState)
  const clearInitialDispatchState = useProjectStore((s) => s.clearInitialDispatchState)
  const activeTab = useUIStore((s) => s.activeTab)
  const setActiveTab = useUIStore((s) => s.setActiveTab)
  const isChatPanelCollapsed = useUIStore((s) => s.isChatPanelCollapsed)
  const setIsChatPanelCollapsed = useUIStore((s) => s.setIsChatPanelCollapsed)
  const containerRef = useRef<HTMLDivElement>(null)
  const initialDispatchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const initialDispatchAttemptedHashRef = useRef<string | null>(null)
  const { data: session } = useSession()
  const router = useRouter()
  const { projects } = useProjects()
  const { threads, refetch: refetchThreads } = useProjectThreads(currentProject?.id || null)

  const [input, setInput] = useState("")
  const [initialDispatchError, setInitialDispatchError] = useState<string | null>(null)
  const [isThreadHistoryOpen, setIsThreadHistoryOpen] = useState(false)

  // Chat panel resize state (RIGHT panel, min 240 max 450, default 360)
  const [chatPanelWidth, setChatPanelWidth] = useState(360)
  const isResizingChatRef = useRef(false)
  const resizeChatStartX = useRef(0)
  const resizeChatStartWidth = useRef(0)

  // Textarea refs
  const floatingTextareaRef = useRef<HTMLTextAreaElement>(null)
  const sidebarTextareaRef = useRef<HTMLTextAreaElement>(null)

  const isRuntimeDisabled = !agentRuntimeEnabled

  const {
    messages, processedMessages, allToolCalls, isLoading, sendMessage, stopStream,
    resumeWorkflow, isStopped, chatError, lastMessage, retryConnection, isRetrying,
    pendingInterrupt, approvalCheckpoints, isWaitingApproval, approveInterrupt,
    rejectInterrupt, escalateInterrupt, resumeMCQAnswers, submitArtifactDecision, currentAgent: chatCurrentAgent, streamState,
    pendingToolCall, getMessagesMetadata, messageExecutionContexts, lastCreatedRun,
    isOffline, staleTimeRemaining,
  } = useChat(
    agentRuntimeEnabled ? threadId : null,
    agentRuntimeEnabled ? setThreadId : () => {},
    onTodosUpdate, onFilesUpdate,
    agentRuntimeEnabled ? currentProject?.id : null,
    agentRuntimeEnabled,
  )

  const agentState = useAgentState(streamState, isLoading, pendingInterrupt)

  // Dynamic review hint for ChatInputBar when artifact review is active
  const artifactIsOpen = useArtifactPanelStore((s) => s.isOpen)
  const artifactInterrupt = useArtifactPanelStore((s) => s.interrupt)
  const reviewHint = useMemo(() => {
    if (!artifactIsOpen || !artifactInterrupt) return null
    return `Type suggestions for this ${artifactTriggerLabel(artifactInterrupt.trigger).toLowerCase()}, or use the buttons above…`
  }, [artifactIsOpen, artifactInterrupt])

  // Detect [PREVIEW_PORT:XXXX] marker from agent messages for auto-preview
  const detectedPreviewPort = useMemo(() => {
    if (!messages?.length) return null
    const markerRe = /\[PREVIEW_PORT:(\d{2,5})\]/
    // Scan from newest to oldest, AI messages only
    for (let i = messages.length - 1; i >= Math.max(0, messages.length - 10); i--) {
      const msg = messages[i]
      if (msg.type !== "ai") continue
      const content = typeof msg.content === "string" ? msg.content : ""
      const match = content.match(markerRe)
      if (match) {
        const port = parseInt(match[1], 10)
        if (port >= 1 && port <= 65535) return port
      }
    }
    return null
  }, [messages])

  useEffect(() => { if (lastCreatedRun?.threadId) refetchThreads() }, [lastCreatedRun?.threadId, refetchThreads])

  const pendingCheckpoint = useMemo(
    () => approvalCheckpoints.find((cp) => cp.status === "pending") || null,
    [approvalCheckpoints],
  )

  /* ── Approval handlers ───────────────────────────────────────── */

  const handleApproveCheckpoint = useCallback(async (_: string, feedback?: string) => {
    try { await approveInterrupt(feedback); toast.success("Approved", { description: "Agent output approved. Continuing workflow..." }) }
    catch { toast.error("Error", { description: "Failed to approve. Please try again." }) }
  }, [approveInterrupt])

  const handleRejectCheckpoint = useCallback(async (checkpointId: string, feedback: string, target?: string) => {
    try { await rejectInterrupt(checkpointId, feedback, target); toast.success("Rejected", { description: "Agent will retry with your feedback." }) }
    catch { toast.error("Error", { description: "Failed to reject. Please try again." }) }
  }, [rejectInterrupt])

  const handleEscalateCheckpoint = useCallback(async (checkpointId: string, feedback?: string) => {
    try { await escalateInterrupt(checkpointId, feedback); toast.success("Escalated", { description: "Request escalated for manual review." }) }
    catch { toast.error("Error", { description: "Failed to escalate. Please try again." }) }
  }, [escalateInterrupt])

  const handleResumeMCQAnswers = useCallback(async (answers: import("@/lib/types/agent-state").MCQAnswer[], checkpointId: string) => {
    try {
      await resumeMCQAnswers(answers, checkpointId)
      toast.success("Answers submitted", { description: "Continuing workflow..." })
    } catch { toast.error("Error", { description: "Failed to submit answers. Please try again." }) }
  }, [resumeMCQAnswers])

  /* ── Initial dispatch logic ──────────────────────────────────── */

  const clearInitialDispatchTimer = useCallback(() => {
    if (initialDispatchTimeoutRef.current) { clearTimeout(initialDispatchTimeoutRef.current); initialDispatchTimeoutRef.current = null }
  }, [])

  const dispatchKey = useMemo(() => pendingInitialPayload ? buildInitialDispatchKey(pendingInitialPayload) : null, [pendingInitialPayload])
  const initialDispatchStatus = dispatchKey ? (initialDispatchStateByKey[dispatchKey] ?? "idle") : "idle"

  const markInitialDispatchSent = useCallback((payload: PendingInitialMessagePayload) => {
    clearInitialDispatchTimer()
    setInitialDispatchState(buildInitialDispatchKey(payload), "sent")
    setInitialDispatchError(null)
    onInitialDispatchSuccess?.(payload)
  }, [clearInitialDispatchTimer, onInitialDispatchSuccess, setInitialDispatchState])

  const dispatchPendingInitialMessage = useCallback(async () => {
    if (!agentRuntimeEnabled || !threadId || !pendingInitialPayload) return
    if (threadId !== pendingInitialPayload.threadId) return
    const pendingDispatchKey = buildInitialDispatchKey(pendingInitialPayload)
    if (!claimInitialDispatch(pendingDispatchKey)) return
    setInitialDispatchError(null)
    initialDispatchAttemptedHashRef.current = pendingInitialPayload.messageHash
    try {
      const persisted = await (checkInitialMessagePersisted?.(pendingInitialPayload) ?? Promise.resolve(false))
      if (persisted) { markInitialDispatchSent(pendingInitialPayload); return }
    } catch { /* ignore */ }
    sendMessage(pendingInitialPayload.message, { streamResumable: true })
    clearInitialDispatchTimer()
    initialDispatchTimeoutRef.current = setTimeout(async () => {
      if (initialDispatchAttemptedHashRef.current !== pendingInitialPayload.messageHash) return
      try {
        const persisted = await (checkInitialMessagePersisted?.(pendingInitialPayload) ?? Promise.resolve(false))
        if (persisted) { markInitialDispatchSent(pendingInitialPayload); return }
      } catch { /* ignore */ }
      setInitialDispatchState(pendingDispatchKey, "failed")
      setInitialDispatchError("Initial message dispatch timed out. Retry from chat.")
      onInitialDispatchFailure?.(pendingInitialPayload)
    }, 12000)
  }, [agentRuntimeEnabled, claimInitialDispatch, checkInitialMessagePersisted, clearInitialDispatchTimer, markInitialDispatchSent, onInitialDispatchFailure, pendingInitialPayload, sendMessage, setInitialDispatchState, threadId])

  const dispatchRef = React.useRef(dispatchPendingInitialMessage)
  React.useEffect(() => { dispatchRef.current = dispatchPendingInitialMessage }, [dispatchPendingInitialMessage])

  useEffect(() => {
    if (!pendingInitialPayload || !threadId || threadId !== pendingInitialPayload.threadId) {
      setInitialDispatchError(null); initialDispatchAttemptedHashRef.current = null; clearInitialDispatchTimer(); return
    }
    if (initialDispatchStatus === "idle") void dispatchRef.current()
  }, [clearInitialDispatchTimer, initialDispatchStatus, pendingInitialPayload, threadId])

  useEffect(() => {
    if (!pendingInitialPayload || !threadId || initialDispatchStatus !== "dispatching") return
    if (!lastCreatedRun || lastCreatedRun.threadId !== threadId) return
    if (initialDispatchAttemptedHashRef.current !== pendingInitialPayload.messageHash) return
    markInitialDispatchSent(pendingInitialPayload)
  }, [initialDispatchStatus, lastCreatedRun, markInitialDispatchSent, pendingInitialPayload, threadId])

  useEffect(() => () => { clearInitialDispatchTimer() }, [clearInitialDispatchTimer])

  /* ── Retry / navigation callbacks ────────────────────────────── */

  const handleRetry = useCallback(() => {
    if (chatError && /network|connection|deployment|fetch/i.test(chatError)) retryConnection()
    else if (lastMessage) sendMessage(lastMessage)
    else retryConnection()
  }, [chatError, lastMessage, sendMessage, retryConnection])

  const handleRetryInitialDispatch = useCallback(async () => {
    if (!pendingInitialPayload) return
    try {
      const persisted = await (checkInitialMessagePersisted?.(pendingInitialPayload) ?? Promise.resolve(false))
      if (persisted) { markInitialDispatchSent(pendingInitialPayload); return }
    } catch { /* ignore */ }
    clearInitialDispatchState(buildInitialDispatchKey(pendingInitialPayload))
    setInitialDispatchError(null)
  }, [checkInitialMessagePersisted, clearInitialDispatchState, markInitialDispatchSent, pendingInitialPayload])

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    e.target.style.height = "auto"
    e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`
  }, [])

  const handleSend = useCallback(() => {
    if (isRuntimeDisabled || !threadId) return
    const text = input.trim()
    if (!text || isLoading) return

    // When an artifact review is active, route text as review feedback
    const artifactState = useArtifactPanelStore.getState()
    if (artifactState.isOpen && artifactState.interrupt && artifactState.checkpointId) {
      const question = artifactState.interrupt.questions[0]
      if (question) {
        const answers: MCQAnswer[] = [{
          field: question.field,
          selected: [],
          customValue: text,
        }]
        submitArtifactDecision(answers, artifactState.checkpointId)
        setInput("")
        if (floatingTextareaRef.current) floatingTextareaRef.current.style.height = "auto"
        if (sidebarTextareaRef.current) sidebarTextareaRef.current.style.height = "auto"
        return
      }
    }

    sendMessage(text)
    setInput("")
    if (floatingTextareaRef.current) floatingTextareaRef.current.style.height = "auto"
    if (sidebarTextareaRef.current) sidebarTextareaRef.current.style.height = "auto"
  }, [input, isLoading, sendMessage, isRuntimeDisabled, threadId, submitArtifactDecision])

  const handleSubmit = useCallback((e: FormEvent) => {
    e.preventDefault()
    handleSend()
  }, [handleSend])

  const handleStopStream = useCallback(() => { stopStream(); toast.success("Agent Stopped", { description: "Workflow has been paused. Click Resume to continue." }) }, [stopStream])
  const handleResumeWorkflow = useCallback(() => { resumeWorkflow(); toast.success("Resuming Workflow", { description: "Continuing from where we left off..." }) }, [resumeWorkflow])
  const handleNewThread = useCallback(() => {
    if (isRuntimeDisabled) return
    if (isLoading) stopStream()
    setIsThreadHistoryOpen(false)
    onNewThread()
  }, [isLoading, stopStream, onNewThread, isRuntimeDisabled])
  const handleThreadSelect = useCallback((id: string) => {
    setThreadId(id)
    setIsThreadHistoryOpen(false)
  }, [setThreadId])
  const toggleChatPanel = useCallback(() => setIsChatPanelCollapsed(!isChatPanelCollapsed), [isChatPanelCollapsed, setIsChatPanelCollapsed])
  const toggleThreadHistory = useCallback(() => setIsThreadHistoryOpen((prev) => !prev), [])
  const handleSelectSubAgent = useCallback((s: SubAgent) => setSelectedSubAgent(s), [setSelectedSubAgent])
  const handleProjectSelect = useCallback((projectId: number) => router.push(`/chat?projectId=${projectId}`), [router])
  const handleNewProject = useCallback(() => router.push("/"), [router])

  /* ── File operation sync ─────────────────────────────────────── */

  const { queueFileOperation } = useFileSystemStore()
  const processedToolCallIdsRef = useRef<Set<string>>(new Set())
  const previousFilePathsRef = useRef<Set<string>>(new Set(Object.keys(files)))
  const previousFileContentsRef = useRef<Map<string, string>>(new Map(Object.entries(files)))

  useEffect(() => { processedToolCallIdsRef.current.clear(); previousFilePathsRef.current = new Set(Object.keys(files)); previousFileContentsRef.current = new Map(Object.entries(files)) }, [threadId])

  useEffect(() => {
    if (isRuntimeDisabled || !currentProject?.sandbox_id) return
    const sandboxId = currentProject.sandbox_id
    for (const tc of allToolCalls) {
      if (processedToolCallIdsRef.current.has(tc.id) || tc.status !== "completed") continue
      if (isFileOperationTool(tc.name)) {
        const op = parseFileOperation(tc.name, tc.args)
        queueFileOperation(op ? { ...op, sandboxId } : { type: "add", path: "/", nodeType: "folder", sandboxId })
      } else if (tc.name === "task") {
        queueFileOperation({ type: "add", path: "/", nodeType: "folder", sandboxId })
      }
      processedToolCallIdsRef.current.add(tc.id)
    }
  }, [allToolCalls, currentProject?.sandbox_id, queueFileOperation, isRuntimeDisabled])

  useEffect(() => {
    if (isRuntimeDisabled || !currentProject?.sandbox_id) return
    const sandboxId = currentProject.sandbox_id
    const curr = new Set(Object.keys(files)); const prev = previousFilePathsRef.current; const prevContents = previousFileContentsRef.current
    for (const fp of curr) { if (!prev.has(fp) || prevContents.get(fp) !== files[fp]) queueFileOperation({ type: "add", path: fp, nodeType: "file", sandboxId }) }
    for (const fp of prev) { if (!curr.has(fp)) queueFileOperation({ type: "delete", path: fp, nodeType: "file", sandboxId }) }
    previousFilePathsRef.current = curr; previousFileContentsRef.current = new Map(Object.entries(files))
  }, [files, currentProject?.sandbox_id, queueFileOperation, isRuntimeDisabled])

  /* ── Chat panel drag-to-resize ───────────────────────────────── */

  const handleResizeChatStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    isResizingChatRef.current = true
    resizeChatStartX.current = e.clientX
    resizeChatStartWidth.current = chatPanelWidth
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
  }, [chatPanelWidth])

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
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
    document.addEventListener("mousemove", handleMouseMove)
    document.addEventListener("mouseup", handleMouseUp)
    return () => {
      document.removeEventListener("mousemove", handleMouseMove)
      document.removeEventListener("mouseup", handleMouseUp)
    }
  }, [])

  /* ── Terminal ────────────────────────────────────────────────── */

  const terminalIsOpen = useTerminalStore((s) => s.isOpen)
  const terminalTabs = useTerminalStore((s) => s.tabs)
  const addTerminalTab = useTerminalStore((s) => s.addTab)
  const setTerminalOpen = useTerminalStore((s) => s.setOpen)

  const handleCreateTerminal = useCallback(async () => {
    if (!currentProject?.id) return
    const result = await createTerminalSession(currentProject.id)
    if (result.success) {
      addTerminalTab(result.session)
    } else {
      toast.error("Failed to create terminal", { description: result.error })
    }
  }, [currentProject?.id, addTerminalTab])

  const handleToggleTerminal = useCallback(async () => {
    if (terminalIsOpen) { setTerminalOpen(false); return }
    setTerminalOpen(true)
    if (Object.keys(terminalTabs).length === 0 && currentProject?.id) {
      const result = await createTerminalSession(currentProject.id)
      if (result.success) { addTerminalTab(result.session) }
      else { toast.error("Failed to create terminal", { description: result.error }) }
    }
  }, [terminalIsOpen, terminalTabs, currentProject?.id, addTerminalTab, setTerminalOpen])

  /* ── Derived flags ───────────────────────────────────────────── */

  const hasPendingInitialForThread = Boolean(pendingInitialPayload) && Boolean(threadId) && pendingInitialPayload?.threadId === threadId
  const showInitialDispatchLoader = hasPendingInitialForThread && initialDispatchStatus === "dispatching" && processedMessages.length === 0

  /* ── Full-page error (no messages yet) ───────────────────────── */

  if ((authError || chatError) && messages.length === 0 && !isRuntimeDisabled) {
    return <ChatConnectionError error={(authError || chatError)!} onRetry={handleRetry} isRetrying={isRetrying} />
  }

  /* ── Layout ──────────────────────────────────────────────────── */

  return (
    <div className="h-full flex flex-col">

      {/* ── Navbar: Logo | Files/Arch/Preview tabs | User menu ─────── */}
      <div className="border-b border-border bg-card h-12 px-3 grid grid-cols-[1fr_auto_1fr] items-center shrink-0">

        {/* Left — Logo + project selector */}
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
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

        {/* Center — Tab strip: Files / Arch / Preview (always centered) */}
        <nav className="flex h-full items-center gap-6">
          {(["files", "arch", "preview"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={cn(
                "relative h-12 flex items-center font-medium text-xs uppercase tracking-wide border-b-2 px-1 transition-colors whitespace-nowrap",
                activeTab === tab
                  ? "text-foreground border-primary"
                  : "text-muted-foreground hover:text-foreground border-transparent hover:border-border"
              )}
            >
              {tab === "files" ? "Files" : tab === "arch" ? "Architecture" : "Preview"}
            </button>
          ))}

        </nav>

        {/* Right — User menu */}
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={handleToggleTerminal}
            title={terminalIsOpen ? "Close terminal" : "Open terminal"}
            aria-label={terminalIsOpen ? "Close terminal" : "Open terminal"}
            className={terminalIsOpen ? "text-primary" : ""}
          >
            <Terminal className="h-4 w-4" />
          </Button>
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

      <div className="flex-1 min-h-0 overflow-hidden">

          {/* Main content row */}
          <div ref={containerRef} className="h-full flex overflow-hidden relative">

            {/* CENTER — Tab content (flex-1) */}
            <div className="flex-1 flex overflow-hidden min-w-0">

              {/* Tab panels */}
              <div className="flex-1 flex flex-col overflow-hidden min-w-0">

                {/* Files tab — always mounted, hidden when inactive (preserves state) */}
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
                      <ResizablePanelGroup direction="vertical">
                        <ResizablePanel defaultSize={terminalIsOpen ? 65 : 100} minSize={20}>
                          <SandboxFileExplorer
                            sandboxId={currentProject.sandbox_id}
                            className="h-full"
                            onSubmitArtifactDecision={submitArtifactDecision}
                          />
                        </ResizablePanel>
                        {terminalIsOpen && currentProject?.id && (
                          <>
                            <ResizableHandle withHandle />
                            <ResizablePanel defaultSize={35} minSize={10} maxSize={70}>
                              <TerminalPanel
                                projectId={currentProject.id}
                                onCreateTerminal={handleCreateTerminal}
                              />
                            </ResizablePanel>
                          </>
                        )}
                      </ResizablePanelGroup>
                    ) : (
                      <div className="flex items-center justify-center h-full">
                        <div className="text-center space-y-2">
                          <FolderOpen className="h-12 w-12 mx-auto text-muted-foreground/50" />
                          <p className="text-sm text-muted-foreground">No sandbox connected to this project</p>
                          <p className="text-xs text-muted-foreground/70">
                            Create a Daytona sandbox for this project to view files
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Terminal trigger — bottom of files tab */}
                  {!isRuntimeDisabled && currentProject?.sandbox_id && (
                    <div className="shrink-0 border-t border-border bg-panel flex items-center px-3 py-1.5">
                      <button
                        type="button"
                        onClick={handleToggleTerminal}
                        className={cn(
                          "flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider transition-colors",
                          terminalIsOpen
                            ? "text-primary"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <Terminal className="h-3.5 w-3.5 shrink-0" />
                        Terminal
                      </button>
                    </div>
                  )}
                </div>

                {/* Preview tab — always mounted, hidden when inactive */}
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
                      <PreviewTab sandboxId={currentProject?.sandbox_id} detectedPort={detectedPreviewPort} />
                    )}
                  </div>
                </div>

                {/* Arch tab — conditionally mounted (heavy) */}
                {activeTab === "arch" && (
                  <div className="flex-1 overflow-hidden min-h-0 h-full">
                    <LazyArchTab projectId={currentProject?.id ?? null} />
                  </div>
                )}
              </div>
            </div>

            {/* Floating input bar — shown at bottom-center when chat panel is collapsed */}
            {isChatPanelCollapsed && !isLoadingThreadState && (
              <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[1300] flex items-end gap-2 bg-card border border-border rounded-2xl shadow-[0_0_15px_rgba(255,255,255,0.05)] px-3 py-2 min-w-[480px] max-w-[640px] focus-within:border-primary transition-colors">
                <div className="flex items-center justify-center w-5 h-5 rounded-sm bg-primary shrink-0 mb-0.5">
                  <span className="text-[10px] font-bold text-white font-mono leading-none">K</span>
                </div>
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
                    !threadId ? "Select a thread first..." : reviewHint ? reviewHint : isLoading ? "Agent is responding..." : "Ask Krum..."
                  }
                  disabled={isLoading || isRuntimeDisabled || !threadId}
                  className="flex-1 bg-transparent font-mono text-[13px] text-foreground caret-primary placeholder:text-muted-foreground outline-none border-none resize-none overflow-hidden leading-5 py-0.5"
                  style={{ maxHeight: "200px", overflowY: "auto" }}
                />
                {input.trim() ? (
                  <button
                    type="button"
                    onClick={() => { handleSend(); setIsChatPanelCollapsed(false) }}
                    className="flex items-center justify-center w-6 h-6 rounded-sm bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 mb-0.5 transition-colors"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="22" y1="2" x2="11" y2="13" />
                      <polygon points="22 2 15 22 11 13 2 9 22 2" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsChatPanelCollapsed(false)}
                    className="flex items-center justify-center w-6 h-6 rounded-sm hover:bg-muted/60 text-muted-foreground hover:text-foreground shrink-0 mb-0.5 transition-colors"
                    title="Open chat panel"
                  >
                    <PanelLeftOpen className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            {/* Drag handle — between center panel and right chat panel */}
            {!isChatPanelCollapsed && (
              <div
                onMouseDown={handleResizeChatStart}
                className="w-1 shrink-0 cursor-col-resize bg-border hover:bg-primary/40 active:bg-primary/60 transition-colors"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize chat panel"
              />
            )}

            {/* RIGHT — Chat panel (collapsible, resizable) */}
            {!isChatPanelCollapsed && (
              <div
                className="relative flex flex-col overflow-hidden shrink-0 bg-muted"
                style={{ width: chatPanelWidth }}
              >
                {/* Thread heading bar */}
                <div className="flex items-center gap-1 px-3 py-2 border-b border-border bg-card/60 shrink-0">
                  <button
                    type="button"
                    onClick={toggleChatPanel}
                    className="flex items-center justify-center h-7 w-7 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors shrink-0"
                    title="Collapse chat"
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </button>
                  <span className="flex-1 text-sm font-medium truncate text-foreground min-w-0 px-1">
                    {currentThread?.title || (threadId ? "Thread" : "No thread")}
                  </span>
                  <button
                    type="button"
                    onClick={handleNewThread}
                    disabled={isRuntimeDisabled}
                    className="flex items-center justify-center h-7 w-7 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="New thread"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleThreadHistory}
                    className={cn(
                      "flex items-center justify-center h-7 w-7 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors shrink-0",
                      isThreadHistoryOpen && "bg-muted text-foreground"
                    )}
                    title="Thread history"
                  >
                    <History className="h-4 w-4" />
                  </button>
                </div>

                {/* Thread history dropdown */}
                {isThreadHistoryOpen && (
                  <div className="absolute top-10 right-0 z-50 bg-card border border-border shadow-lg max-h-64 overflow-y-auto"
                    style={{ width: chatPanelWidth }}
                  >
                    {threads.length === 0 ? (
                      <div className="px-3 py-4 text-xs text-muted-foreground text-center">No threads yet</div>
                    ) : (
                      threads.map((t) => (
                        <button
                          key={t.langgraph_thread_id}
                          type="button"
                          onClick={() => handleThreadSelect(t.langgraph_thread_id)}
                          className={cn(
                            "w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 hover:bg-muted/60 transition-colors",
                            t.langgraph_thread_id === threadId && "bg-primary/10 text-primary"
                          )}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="font-medium truncate text-xs">
                              {t.title || `Thread ${t.langgraph_thread_id.slice(0, 8)}`}
                            </div>
                            {t.last_message_at && (
                              <div className="text-[10px] text-muted-foreground">
                                {formatDistanceToNow(new Date(t.last_message_at), { addSuffix: true })}
                              </div>
                            )}
                          </div>
                          {t.is_latest && (
                            <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 shrink-0">
                              Latest
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                )}

                <ChatOfflineBanner
                  isOffline={isOffline}
                  staleTimeRemaining={staleTimeRemaining}
                  onRetry={handleRetry}
                  isRetrying={isRetrying}
                />

                <div className="flex flex-1 min-h-0 overflow-hidden">
                <ChatMessageArea
                  processedMessages={processedMessages} messages={messages}
                  messageExecutionContexts={messageExecutionContexts}
                  getMessagesMetadata={getMessagesMetadata} todos={todos}
                  threadId={threadId} isLoadingThreadState={isLoadingThreadState}
                  isCreatingThread={isCreatingThread}
                  chatCurrentAgent={chatCurrentAgent} agentCurrentAgent={agentState.currentAgent}
                  agentStatus={agentState.agentStatus} statusMessage={agentState.statusMessage}
                  pendingToolCall={pendingToolCall} agentRuntimeEnabled={agentRuntimeEnabled}
                  isRuntimeDisabled={isRuntimeDisabled} isLoading={isLoading}
                  isRetrying={isRetrying} isStopped={isStopped} isWaitingApproval={isWaitingApproval}
                  chatError={chatError} authError={authError}
                  pendingCheckpoints={pendingCheckpoint ? [pendingCheckpoint] : []}
                  onApproveCheckpoint={handleApproveCheckpoint} onRejectCheckpoint={handleRejectCheckpoint}
                  onEscalateCheckpoint={handleEscalateCheckpoint}
                  onResumeMCQAnswers={handleResumeMCQAnswers}
                  onSubmitArtifactDecision={submitArtifactDecision}
                  selectedSubAgent={selectedSubAgent} onSelectSubAgent={handleSelectSubAgent}
                  onNewThread={handleNewThread} onRetry={handleRetry}
                  hasPendingInitialForThread={hasPendingInitialForThread}
                  initialDispatchStatus={initialDispatchStatus}
                  initialDispatchError={initialDispatchError}
                  showInitialDispatchLoader={showInitialDispatchLoader}
                  onRetryInitialDispatch={handleRetryInitialDispatch}
                  currentProjectName={currentProject?.name}
                />
                </div>

                <ArtifactsBar />

                <ChatInputBar
                  ref={sidebarTextareaRef}
                  input={input} isLoading={isLoading} isRuntimeDisabled={isRuntimeDisabled}
                  threadId={threadId} isStopped={isStopped}
                  reviewHint={reviewHint}
                  onInputChange={handleInputChange}
                  onSubmit={handleSubmit}
                  onStopStream={handleStopStream}
                  onResumeWorkflow={handleResumeWorkflow}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault()
                      handleSend()
                    }
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
  )
})
