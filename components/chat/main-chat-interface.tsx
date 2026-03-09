"use client"

import React, { useState, useRef, useEffect, useCallback, useMemo, FormEvent } from "react"
import { GripVertical } from "lucide-react"
import { ChatHeader } from "./ChatHeader"
import { ChatMessageArea } from "./ChatMessageArea"
import { ChatInputBar } from "./ChatInputBar"
import { ChatRightPanel } from "./ChatRightPanel"
import { ChatConnectionError, ChatOfflineBanner } from "./ChatErrorBanner"
import { useProjectStore, useUIStore, useAgentStore } from "@/lib/stores/app-store"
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
import { createTerminalSession, closeTerminalSession } from "@/lib/actions/terminals"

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
  const [isDragging, setIsDragging] = useState(false)
  const [leftPanelWidth, setLeftPanelWidth] = useState(50)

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

  const handleSubmit = useCallback((e: FormEvent) => {
    e.preventDefault()
    if (isRuntimeDisabled || !threadId) return
    const text = input.trim()
    if (!text || isLoading) return
    sendMessage(text); setInput("")
  }, [input, isLoading, sendMessage, isRuntimeDisabled, threadId])

  const handleStopStream = useCallback(() => { stopStream(); toast.success("Agent Stopped", { description: "Workflow has been paused. Click Resume to continue." }) }, [stopStream])
  const handleResumeWorkflow = useCallback(() => { resumeWorkflow(); toast.success("Resuming Workflow", { description: "Continuing from where we left off..." }) }, [resumeWorkflow])
  const handleNewThread = useCallback(() => { if (isRuntimeDisabled) return; if (isLoading) stopStream(); onNewThread() }, [isLoading, stopStream, onNewThread, isRuntimeDisabled])
  const handleThreadSelect = useCallback((id: string) => setThreadId(id), [setThreadId])
  const toggleChatPanel = useCallback(() => setIsChatPanelCollapsed(!isChatPanelCollapsed), [isChatPanelCollapsed, setIsChatPanelCollapsed])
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

  /* ── Drag divider ────────────────────────────────────────────── */

  const handleMouseDown = (e: React.MouseEvent) => { setIsDragging(true); e.preventDefault() }
  useEffect(() => {
    if (!isDragging) return
    const onMove = (e: MouseEvent) => {
      if (!containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      setLeftPanelWidth(Math.min(Math.max(((e.clientX - rect.left) / rect.width) * 100, 30), 70))
    }
    const onUp = () => setIsDragging(false)
    document.addEventListener("mousemove", onMove); document.addEventListener("mouseup", onUp)
    return () => { document.removeEventListener("mousemove", onMove); document.removeEventListener("mouseup", onUp) }
  }, [isDragging])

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
            {!isChatPanelCollapsed && (
              <>
                <div className="flex flex-col border-r border-border overflow-hidden" style={{ width: `${leftPanelWidth}%` }}>
                  <ChatOfflineBanner
                    isOffline={isOffline}
                    staleTimeRemaining={staleTimeRemaining}
                    onRetry={handleRetry}
                    isRetrying={isRetrying}
                  />
                  <ChatMessageArea
                    processedMessages={processedMessages} messages={messages}
                    messageExecutionContexts={messageExecutionContexts}
                    getMessagesMetadata={getMessagesMetadata} todos={todos}
                    threadId={threadId} isLoadingThreadState={isLoadingThreadState}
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
                    input={input} isLoading={isLoading} isRuntimeDisabled={isRuntimeDisabled}
                    threadId={threadId} isStopped={isStopped}
                    onInputChange={(e) => setInput(e.target.value)} onSubmit={handleSubmit}
                    onStopStream={handleStopStream} onResumeWorkflow={handleResumeWorkflow}
                  />
                </div>

                <div className="w-1 bg-border hover:bg-primary/20 cursor-col-resize flex items-center justify-center group shrink-0" onMouseDown={handleMouseDown}>
                  <GripVertical className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                </div>
              </>
            )}

            <ChatRightPanel
              activeTab={activeTab} setActiveTab={setActiveTab}
              isRuntimeDisabled={isRuntimeDisabled}
              sandboxId={currentProject?.sandbox_id} projectId={currentProject?.id}
            />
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
