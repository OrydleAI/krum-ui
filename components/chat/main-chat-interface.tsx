"use client"

import React, { useState, useRef, useEffect, useCallback, useMemo, FormEvent } from "react"
import { PanelLeftClose, PanelLeftOpen, History, Plus } from "lucide-react"
import { ChatHeader } from "./ChatHeader"
import { ChatMessageArea } from "./ChatMessageArea"
import { ChatInputBar } from "./ChatInputBar"
import { ChatRightPanel } from "./ChatRightPanel"
import { ChatConnectionError, ChatOfflineBanner } from "./ChatErrorBanner"
import { useProjectStore, useUIStore } from "@/lib/stores/app-store"
import { useFileSystemStore } from "@/lib/stores/file-system-store"
import { useTerminalStore } from "@/lib/stores/terminal-store"
import type { TodoItem, SubAgent } from "@/lib/types/agent-state"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { useChat } from "../../hooks/useChat"
import { useAgentState } from "@/hooks/use-agent-state"
import { useProjects } from "@/hooks/use-projects"
import { useProjectThreads } from "@/hooks/use-project-threads"
import { useSession, signOut } from "next-auth/react"
import type { Project, ProjectThread } from "@/lib/types/database"
import { isFileOperationTool, parseFileOperation } from "@/lib/utils/file-tree-sync"
import type { PendingInitialMessagePayload } from "@/lib/utils/initial-message"
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable"
import { TerminalPanel } from "@/components/terminal/terminal-panel"
import { createTerminalSession } from "@/lib/actions/terminals"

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
    rejectInterrupt, currentAgent: chatCurrentAgent, streamState,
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

  const handleRejectCheckpoint = useCallback(async (_: string, feedback: string) => {
    try { await rejectInterrupt(feedback); toast.success("Rejected", { description: "Agent will retry with your feedback." }) }
    catch { toast.error("Error", { description: "Failed to reject. Please try again." }) }
  }, [rejectInterrupt])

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

  useEffect(() => {
    if (!pendingInitialPayload || !threadId || threadId !== pendingInitialPayload.threadId) {
      setInitialDispatchError(null); initialDispatchAttemptedHashRef.current = null; clearInitialDispatchTimer(); return
    }
    if (initialDispatchStatus === "idle") void dispatchPendingInitialMessage()
  }, [clearInitialDispatchTimer, dispatchPendingInitialMessage, initialDispatchStatus, pendingInitialPayload, threadId])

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
    // Auto-grow
    e.target.style.height = "auto"
    e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`
  }, [])

  const handleSend = useCallback(() => {
    if (isRuntimeDisabled || !threadId) return
    const text = input.trim()
    if (!text || isLoading) return
    sendMessage(text)
    setInput("")
    // Reset textarea heights
    if (floatingTextareaRef.current) floatingTextareaRef.current.style.height = "auto"
    if (sidebarTextareaRef.current) sidebarTextareaRef.current.style.height = "auto"
  }, [input, isLoading, sendMessage, isRuntimeDisabled, threadId])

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
      // Dragging LEFT edge: moving left = wider panel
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
    if (terminalIsOpen) {
      setTerminalOpen(false)
      return
    }
    // Open the panel
    setTerminalOpen(true)
    // Auto-create the first terminal if none exist
    if (Object.keys(terminalTabs).length === 0 && currentProject?.id) {
      const result = await createTerminalSession(currentProject.id)
      if (result.success) {
        addTerminalTab(result.session)
      } else {
        toast.error("Failed to create terminal", { description: result.error })
      }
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
      <ChatHeader
        currentProject={currentProject} currentThread={currentThread}
        projects={projects} threads={threads} session={session}
        isChatPanelCollapsed={isChatPanelCollapsed} isRuntimeDisabled={isRuntimeDisabled}
        terminalIsOpen={terminalIsOpen}
        onToggleChatPanel={toggleChatPanel}
        onToggleTerminal={handleToggleTerminal}
        onProjectSelect={(pid) => router.push(`/chat?projectId=${pid}`)}
        onThreadSelect={handleThreadSelect} onNewThread={handleNewThread}
        onNewProject={() => router.push("/")} onSignOut={() => signOut()}
        onLogoClick={() => router.push("/")}
      />

      <ResizablePanelGroup direction="vertical" className="flex-1 min-h-0">
        <ResizablePanel defaultSize={terminalIsOpen ? 65 : 100} minSize={30}>
          <div ref={containerRef} className="h-full flex overflow-hidden relative">

            {/* LEFT — Files / Tabs panel (ChatRightPanel takes flex-1) */}
            <ChatRightPanel
              activeTab={activeTab} setActiveTab={setActiveTab}
              isRuntimeDisabled={isRuntimeDisabled}
              sandboxId={currentProject?.sandbox_id} projectId={currentProject?.id}
            />

            {/* Floating input bar — shown at bottom-center when chat panel is collapsed */}
            {isChatPanelCollapsed && !isLoadingThreadState && (
              <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[1300] flex items-end gap-2 bg-card border border-border rounded-2xl shadow-[0_0_15px_rgba(255,255,255,0.05)] px-3 py-2 min-w-[480px] max-w-[640px] focus-within:border-primary transition-colors">
                {/* Krum mark */}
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
                    !threadId
                      ? "Select a thread first..."
                      : isLoading
                        ? "Agent is responding..."
                        : "Ask Krum..."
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

            {/* RIGHT — Chat panel (collapsible, resizable from left edge) */}
            {!isChatPanelCollapsed && (
              <div
                className="flex flex-col border-l border-border overflow-hidden shrink-0 relative"
                style={{ width: chatPanelWidth }}
              >
                {/* Drag handle on left edge */}
                <div
                  className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/30 z-10 transition-colors"
                  onMouseDown={handleResizeChatStart}
                />

                {/* Thread heading bar */}
                <div className="flex items-center gap-1 px-2 h-10 border-b border-border shrink-0">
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
                    className="flex items-center justify-center h-7 w-7 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-colors shrink-0"
                    title="Thread history"
                  >
                    <History className="h-4 w-4" />
                  </button>
                </div>

                {/* Thread history dropdown */}
                {isThreadHistoryOpen && (
                  <div className="absolute top-10 left-0 right-0 z-50 bg-card border border-border shadow-lg max-h-64 overflow-y-auto">
                    {threads.length === 0 ? (
                      <div className="px-3 py-4 text-sm text-muted-foreground text-center">No threads yet</div>
                    ) : (
                      threads.map((t) => (
                        <button
                          key={t.langgraph_thread_id}
                          type="button"
                          onClick={() => handleThreadSelect(t.langgraph_thread_id)}
                          className={`w-full text-left px-3 py-2 text-sm hover:bg-muted/60 transition-colors ${t.langgraph_thread_id === threadId ? "bg-muted/40 text-foreground font-medium" : "text-muted-foreground"}`}
                        >
                          <div className="truncate">{t.title || t.langgraph_thread_id}</div>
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

                {/* Runtime disabled banner */}
                {isRuntimeDisabled && (
                  <div className="mx-2 mt-2 rounded-sm border border-amber-600/30 bg-amber-950/10 px-3 py-2 text-xs text-amber-400">
                    <div className="flex items-center gap-2">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                      </svg>
                      <span>LangGraph runtime disabled. Chat is read-only.</span>
                    </div>
                  </div>
                )}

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
                  pendingCheckpoint={pendingCheckpoint}
                  onApproveCheckpoint={handleApproveCheckpoint} onRejectCheckpoint={handleRejectCheckpoint}
                  selectedSubAgent={selectedSubAgent} onSelectSubAgent={handleSelectSubAgent}
                  onNewThread={handleNewThread} onRetry={handleRetry}
                  hasPendingInitialForThread={hasPendingInitialForThread}
                  initialDispatchStatus={initialDispatchStatus}
                  initialDispatchError={initialDispatchError}
                  showInitialDispatchLoader={showInitialDispatchLoader}
                  onRetryInitialDispatch={handleRetryInitialDispatch}
                  currentProjectName={currentProject?.name}
                />

                <ChatInputBar
                  ref={sidebarTextareaRef}
                  input={input} isLoading={isLoading} isRuntimeDisabled={isRuntimeDisabled}
                  threadId={threadId} isStopped={isStopped}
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
        </ResizablePanel>

        {terminalIsOpen && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={35} minSize={10} maxSize={70}>
              {currentProject?.id && (
                <TerminalPanel
                  projectId={currentProject.id}
                  onCreateTerminal={handleCreateTerminal}
                />
              )}
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </div>
  )
})
