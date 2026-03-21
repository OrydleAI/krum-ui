"use client"

import React, { useRef, useEffect, useMemo, useCallback, useState } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import { Plus, AlertTriangle, PauseCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChatMessage } from "./chat-messages"
import { TodoPanel } from "./todo-panel"
import { CurrentAgentIndicator } from "./current-agent-indicator"
import { ApprovalCheckpointCard } from "./approval-checkpoint"
import { PreflightChat } from "@/components/hitl/PreflightChat"
import { MCQClarificationCard } from "@/components/hitl/MCQClarificationCard"
import { MCQCard } from "@/components/hitl/MCQCard"
import { PlanConfirmationCard } from "@/components/hitl/PlanConfirmationCard"
import { DocumentReviewCard } from "@/components/hitl/DocumentReviewCard"
import { CodeDiffCard } from "@/components/hitl/CodeDiffCard"
import { ChatInlineError, ChatInitialDispatchError } from "./ChatErrorBanner"
import type { TodoItem, SubAgent, ApprovalCheckpoint, ToolCall, MessageExecutionContext } from "@/lib/types/agent-state"
import type { ProcessedMessage } from "@/lib/utils/tool-calls"
import { isTaskToolCall, normalizeNodeName } from "@/lib/utils/subagent-events"
import type { AgentName, AgentStatus } from "@/hooks/use-agent-state"
import type { AgentType } from "@/lib/types/agent-state"
import type { Message } from "@langchain/langgraph-sdk"

/* ── Nested message type (matches ChatMessage props) ───────────── */

interface NestedMessage {
  id: string
  content: string
  sourceNode?: string
  parentTaskId?: string
  toolCalls: ToolCall[]
}

/* ── Message-for-render type ───────────────────────────────────── */

interface MessageForRender {
  messageId: string
  message: Message
  toolCalls: ToolCall[]
  showAvatar?: boolean
  messageMetadata?: { streamMetadata?: Record<string, unknown> }
  executionContext?: MessageExecutionContext
  nestedMessages: NestedMessage[]
}

/* ── Props ──────────────────────────────────────────────────────── */

interface ChatMessageAreaProps {
  // Data
  processedMessages: ProcessedMessage[]
  messages: Message[]
  messageExecutionContexts: Map<string, MessageExecutionContext>
  getMessagesMetadata?: (message: Message, index?: number) => { streamMetadata?: Record<string, unknown> } | undefined
  todos: TodoItem[]

  // Threading
  threadId: string | null
  isLoadingThreadState: boolean

  // Agent state
  chatCurrentAgent: string | null
  agentCurrentAgent: AgentName | null
  agentStatus: AgentStatus
  statusMessage: string | null
  pendingToolCall: { tool_name: string; file_path: string | null; status: string } | null
  agentRuntimeEnabled: boolean
  isRuntimeDisabled: boolean

  // Stream / loading
  isLoading: boolean
  isRetrying: boolean
  isStopped: boolean
  isWaitingApproval: boolean

  // Errors
  chatError: string | null
  authError?: string | null

  // Approval
  pendingCheckpoints: ApprovalCheckpoint[]
  onApproveCheckpoint: (checkpointId: string, feedback?: string, editedAction?: Record<string, any>) => void
  onRejectCheckpoint: (checkpointId: string, feedback: string, target?: string) => void
  onEscalateCheckpoint?: (checkpointId: string, feedback?: string) => void
  onResumePreflight?: (reply: string, checkpointId: string) => void
  onResumeMCQ?: (selections: Record<string, string[]>, checkpointId: string) => void | Promise<void>
  onResumeMCQAnswers?: (answers: import("@/lib/types/agent-state").MCQAnswer[], checkpointId: string) => void | Promise<void>
  onResumePlanConfirmation?: (additionalConstraints: string | undefined, checkpointId: string) => void

  // Interaction
  selectedSubAgent: SubAgent | null
  onSelectSubAgent: (subAgent: SubAgent) => void
  onNewThread: () => void
  onRetry: () => void

  // Initial dispatch
  hasPendingInitialForThread: boolean
  initialDispatchStatus: string
  initialDispatchError: string | null
  showInitialDispatchLoader: boolean
  onRetryInitialDispatch: () => void

  // Thread creation
  isCreatingThread?: boolean

  // Project
  currentProjectName?: string
}

/* ── Helper: merge tool-call lists ─────────────────────────────── */

function mergeToolCallLists(existing: ToolCall[], incoming: ToolCall[]): ToolCall[] {
  const order: string[] = []
  const map = new Map<string, ToolCall>()
  const statusRank: Record<ToolCall["status"], number> = {
    pending: 0,
    interrupted: 1,
    completed: 2,
    error: 3,
  }

  const upsert = (call: ToolCall) => {
    const prev = map.get(call.id)
    if (!prev) {
      map.set(call.id, call)
      order.push(call.id)
      return
    }
    const incomingHasArgs =
      call.args != null && (typeof call.args !== "object" || Object.keys(call.args as object).length > 0)
    const prevHasArgs =
      prev.args != null && (typeof prev.args !== "object" || Object.keys(prev.args as object).length > 0)
    map.set(call.id, {
      ...prev,
      ...call,
      name: call.name || prev.name,
      args: incomingHasArgs ? call.args : prevHasArgs ? prev.args : call.args,
      result:
        typeof call.result === "string" && call.result.trim().length > 0
          ? call.result
          : prev.result,
      status:
        statusRank[call.status] >= statusRank[prev.status] ? call.status : prev.status,
      metadata: { ...prev.metadata, ...call.metadata },
    })
  }

  for (const c of existing) upsert(c)
  for (const c of incoming) upsert(c)
  return order.map((id) => map.get(id)!).filter(Boolean)
}

/* ── Helper: merge nested messages ─────────────────────────────── */

function mergeNestedMessages(msgs: NestedMessage[]): NestedMessage[] {
  const order: string[] = []
  const map = new Map<string, NestedMessage>()
  for (const nested of msgs) {
    const prev = map.get(nested.id)
    if (!prev) {
      map.set(nested.id, nested)
      order.push(nested.id)
      continue
    }
    map.set(nested.id, {
      ...prev,
      ...nested,
      content: nested.content.trim().length > 0 ? nested.content : prev.content,
      sourceNode: nested.sourceNode || prev.sourceNode,
      parentTaskId: nested.parentTaskId || prev.parentTaskId,
      toolCalls: mergeToolCallLists(prev.toolCalls, nested.toolCalls),
    })
  }
  return order.map((id) => map.get(id)!).filter(Boolean)
}

/* ── Helper: extract text content ──────────────────────────────── */

function extractText(content: unknown): string {
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    return content
      .map((block: any) => (typeof block === "string" ? block : block?.text || ""))
      .join("")
  }
  return ""
}

/* ── Agent labels ──────────────────────────────────────────────── */

const agentLabels: Record<string, string> = {
  supervisor: "Supervisor",
  pm: "Product Manager",
  architect: "Architect",
  engineer: "Engineer",
}

/* ── CodeDiff bridge: manages file-tracking state for CodeDiffCard ── */

function CodeDiffWrapper({
  checkpoint,
  onApprove,
  onReject,
}: {
  checkpoint: ApprovalCheckpoint
  onApprove: (checkpointId: string, feedback?: string) => void
  onReject: (checkpointId: string, feedback: string) => void
}) {
  const fr = checkpoint.fileReview!
  const basename = fr.file_path.split("/").pop() || fr.file_path

  const [allFiles, setAllFiles] = useState<
    Array<{ filename: string; shortname: string; approved: boolean }>
  >(() => [{ filename: fr.file_path, shortname: basename, approved: false }])
  const [currentIndex, setCurrentIndex] = useState(0)

  const handleApproveFile = useCallback(() => {
    setAllFiles((prev) => prev.map((f, i) => (i === currentIndex ? { ...f, approved: true } : f)))
    onApprove(checkpoint.id)
  }, [checkpoint.id, currentIndex, onApprove])

  const handleApproveAll = useCallback(() => {
    setAllFiles((prev) => prev.map((f) => ({ ...f, approved: true })))
    onApprove(checkpoint.id)
  }, [checkpoint.id, onApprove])

  const handleRequestChanges = useCallback(
    (feedback: string) => onReject(checkpoint.id, feedback),
    [checkpoint.id, onReject],
  )

  return (
    <CodeDiffCard
      interrupt={fr}
      allFiles={allFiles}
      currentIndex={currentIndex}
      onApproveFile={handleApproveFile}
      onApproveAll={handleApproveAll}
      onRequestChanges={handleRequestChanges}
      onNavigate={setCurrentIndex}
    />
  )
}

/* ── Component ─────────────────────────────────────────────────── */

export const ChatMessageArea = React.memo<ChatMessageAreaProps>(function ChatMessageArea({
  processedMessages,
  messages,
  messageExecutionContexts,
  getMessagesMetadata,
  todos,
  threadId,
  isLoadingThreadState,
  chatCurrentAgent,
  agentCurrentAgent,
  agentStatus,
  statusMessage,
  pendingToolCall,
  agentRuntimeEnabled,
  isRuntimeDisabled,
  isLoading,
  isRetrying,
  isStopped,
  isWaitingApproval,
  chatError,
  authError,
  pendingCheckpoints,
  onApproveCheckpoint,
  onRejectCheckpoint,
  onEscalateCheckpoint,
  onResumePreflight,
  onResumeMCQAnswers,
  onResumePlanConfirmation,
  selectedSubAgent,
  onSelectSubAgent,
  onNewThread,
  onRetry,
  hasPendingInitialForThread,
  initialDispatchStatus,
  initialDispatchError,
  showInitialDispatchLoader,
  onRetryInitialDispatch,
  isCreatingThread,
  currentProjectName,
}) {
  /* ── Refs for auto-scroll ─────────────────────────────────────── */
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesScrollRef = useRef<HTMLDivElement>(null)
  const shouldAutoScrollRef = useRef(true)
  const initialThreadScrollDoneRef = useRef<string | null>(null)
  const taskHistoryRef = useRef<Map<string, NestedMessage[]>>(new Map())

  const currentAgentLabel = chatCurrentAgent ? agentLabels[chatCurrentAgent] : null

  /* ── Scroll helpers ───────────────────────────────────────────── */

  const scrollMessagesToBottom = useCallback(() => {
    const scrollNode = messagesScrollRef.current
    const endNode = messagesEndRef.current
    if (!scrollNode) return
    scrollNode.scrollTop = scrollNode.scrollHeight
    if (endNode) endNode.scrollIntoView({ behavior: "auto", block: "end" })
  }, [])

  const handleMessagesScroll = useCallback(() => {
    const node = messagesScrollRef.current
    if (!node || !threadId) return
    if (initialThreadScrollDoneRef.current !== threadId) return
    const distanceFromBottom = node.scrollHeight - node.scrollTop - node.clientHeight
    shouldAutoScrollRef.current = distanceFromBottom < 120
  }, [threadId])

  /* ── Reset on thread change ───────────────────────────────────── */

  useEffect(() => {
    taskHistoryRef.current.clear()
    shouldAutoScrollRef.current = true
    initialThreadScrollDoneRef.current = null
  }, [threadId])

  /* ── Initial scroll when thread loads ─────────────────────────── */

  useEffect(() => {
    if (!threadId) return
    if (processedMessages.length === 0 && !isLoadingThreadState) return
    if (initialThreadScrollDoneRef.current === threadId) return
    shouldAutoScrollRef.current = true
    let attempts = 0
    let intervalId: number | null = null
    const tick = () => {
      scrollMessagesToBottom()
      attempts += 1
      const scrollNode = messagesScrollRef.current
      const atBottom = scrollNode
        ? scrollNode.scrollHeight - scrollNode.scrollTop - scrollNode.clientHeight <= 8
        : false
      if ((atBottom && attempts >= 3) || attempts >= 40) {
        scrollMessagesToBottom()
        initialThreadScrollDoneRef.current = threadId
        if (intervalId != null) window.clearInterval(intervalId)
      }
    }
    requestAnimationFrame(tick)
    intervalId = window.setInterval(tick, 80)
    return () => { if (intervalId != null) window.clearInterval(intervalId) }
  }, [threadId, processedMessages.length, scrollMessagesToBottom, isLoadingThreadState])

  /* ── Auto-scroll on new messages ──────────────────────────────── */

  useEffect(() => {
    if (!shouldAutoScrollRef.current || !messagesScrollRef.current) return
    requestAnimationFrame(() => {
      if (!shouldAutoScrollRef.current) return
      scrollMessagesToBottom()
    })
  }, [processedMessages, isLoading, scrollMessagesToBottom])

  /* ── Build messagesForRender ──────────────────────────────────── */

  const messagesForRender = useMemo(() => {
    const rendered: MessageForRender[] = []
    const renderIndexByTaskId = new Map<string, number>()
    const latestTaskBySubagentType = new Map<string, string>()
    const persistedHistory = new Map(taskHistoryRef.current)

    const getTaskSubagentType = (toolCall: ToolCall): string | undefined => {
      const args =
        toolCall.args && typeof toolCall.args === "object"
          ? (toolCall.args as Record<string, unknown>)
          : undefined
      const rawSubagent =
        (typeof args?.subagent_type === "string" && args.subagent_type) ||
        (typeof args?.agent === "string" && args.agent) ||
        (typeof args?.name === "string" && args.name) ||
        undefined
      if (!rawSubagent) return undefined
      return normalizeNodeName(rawSubagent) || rawSubagent.toLowerCase()
    }

    for (let index = 0; index < processedMessages.length; index += 1) {
      const data = processedMessages[index]
      const messageId = data.message.id ?? `${data.message.type}-${index}`
      const executionContext = messageExecutionContexts.get(messageId)
      const messageMetadata = getMessagesMetadata?.(data.message, index)
      const taskCalls = data.toolCalls.filter(isTaskToolCall)

      if (taskCalls.length > 0) {
        const historyMessages: NestedMessage[] = []
        for (const taskCall of taskCalls) {
          if (!persistedHistory.has(taskCall.id)) persistedHistory.set(taskCall.id, [])
          const taskSubagentType = getTaskSubagentType(taskCall)
          if (taskSubagentType) latestTaskBySubagentType.set(taskSubagentType, taskCall.id)
          const existingHistory = persistedHistory.get(taskCall.id) || []
          historyMessages.push(...existingHistory)
        }

        rendered.push({
          messageId,
          message: data.message,
          toolCalls: data.toolCalls,
          showAvatar: data.showAvatar ?? true,
          messageMetadata,
          executionContext,
          nestedMessages: mergeNestedMessages(historyMessages),
        })
        const parentIndex = rendered.length - 1
        for (const taskCall of taskCalls) renderIndexByTaskId.set(taskCall.id, parentIndex)
        continue
      }

      let parentTaskId = executionContext?.parentTaskId
      if (!parentTaskId) {
        const sourceNode = executionContext?.sourceNode
        if (sourceNode) parentTaskId = latestTaskBySubagentType.get(sourceNode)
      }
      if (!parentTaskId) {
        const metadataNode =
          typeof messageMetadata?.streamMetadata?.langgraph_node === "string"
            ? normalizeNodeName(messageMetadata.streamMetadata.langgraph_node)
            : undefined
        if (metadataNode) parentTaskId = latestTaskBySubagentType.get(metadataNode)
      }
      if (!parentTaskId) {
        const messageNode =
          normalizeNodeName((data.message as any)?.name as string | undefined) ||
          normalizeNodeName((data.message as any)?.agent as string | undefined) ||
          normalizeNodeName(
            typeof (data.message as any)?.additional_kwargs?.langgraph_node === "string"
              ? (data.message as any).additional_kwargs.langgraph_node
              : undefined,
          )
        if (messageNode && latestTaskBySubagentType.has(messageNode)) {
          parentTaskId = latestTaskBySubagentType.get(messageNode)
        }
      }
      if (!parentTaskId) {
        for (const toolCall of data.toolCalls) {
          const toolNode = normalizeNodeName(toolCall.metadata?.langgraph_node)
          if (toolNode && latestTaskBySubagentType.has(toolNode)) {
            parentTaskId = latestTaskBySubagentType.get(toolNode)
            break
          }
        }
      }

      const parentIndex = parentTaskId != null ? renderIndexByTaskId.get(parentTaskId) : undefined
      if (data.message.type === "ai" && parentTaskId != null) {
        const metadataNode =
          typeof messageMetadata?.streamMetadata?.langgraph_node === "string"
            ? normalizeNodeName(messageMetadata.streamMetadata.langgraph_node)
            : undefined
        const nestedMessage: NestedMessage = {
          id: messageId,
          content: extractText(data.message.content),
          sourceNode:
            executionContext?.sourceNode || metadataNode || executionContext?.parentSubagentType,
          parentTaskId,
          toolCalls: data.toolCalls,
        }
        persistedHistory.set(
          parentTaskId,
          mergeNestedMessages([...(persistedHistory.get(parentTaskId) || []), nestedMessage]),
        )
        if (parentIndex != null) {
          rendered[parentIndex].nestedMessages = mergeNestedMessages([
            ...rendered[parentIndex].nestedMessages,
            nestedMessage,
          ])
          continue
        }
      }

      rendered.push({
        messageId,
        message: data.message,
        toolCalls: data.toolCalls,
        showAvatar: data.showAvatar ?? true,
        messageMetadata,
        executionContext,
        nestedMessages: [],
      })
    }

    /* ── Fallback: orphan tool messages ─────────────────────────── */

    if (!isLoading) {
      const representedToolKeys = new Set<string>()
      for (const mfr of rendered) {
        for (const tc of mfr.toolCalls) representedToolKeys.add(tc.metadata?.tool_call_id || tc.id)
        for (const nm of mfr.nestedMessages)
          for (const tc of nm.toolCalls) representedToolKeys.add(tc.metadata?.tool_call_id || tc.id)
      }

      for (let rawIndex = 0; rawIndex < messages.length; rawIndex += 1) {
        const rawMessage = messages[rawIndex] as any
        if (rawMessage?.type !== "tool") continue
        const rawToolCallId =
          typeof rawMessage.tool_call_id === "string" && rawMessage.tool_call_id.trim().length > 0
            ? rawMessage.tool_call_id.trim()
            : undefined
        const syntheticKey = rawToolCallId || `${rawMessage.name || "tool"}:${rawMessage.id || rawIndex}`
        if (representedToolKeys.has(syntheticKey)) continue

        let orphanParentTaskId: string | undefined
        const toolNode = normalizeNodeName(
          typeof rawMessage.additional_kwargs?.langgraph_node === "string"
            ? rawMessage.additional_kwargs.langgraph_node
            : undefined,
        )
        if (toolNode && latestTaskBySubagentType.has(toolNode))
          orphanParentTaskId = latestTaskBySubagentType.get(toolNode)
        if (!orphanParentTaskId) continue

        const rawStatus = rawMessage.status
        const isError =
          rawStatus === "error" ||
          rawStatus === "failed" ||
          rawMessage.is_error === true ||
          rawMessage.additional_kwargs?.is_error === true

        const fallbackToolCallId = rawToolCallId || `tool-msg-${rawMessage.id || rawIndex}`
        const fallbackToolCall: ToolCall = {
          id: fallbackToolCallId,
          name:
            typeof rawMessage.name === "string" && rawMessage.name.trim().length > 0
              ? rawMessage.name
              : "tool",
          args: {},
          status: isError ? "error" : "completed",
          result: extractText(rawMessage.content),
          metadata: {
            langgraph_node: toolNode,
            langgraph_path: Array.isArray(rawMessage.additional_kwargs?.langgraph_path)
              ? rawMessage.additional_kwargs.langgraph_path.filter(
                  (v: unknown): v is string => typeof v === "string",
                )
              : undefined,
            run_id:
              typeof rawMessage.additional_kwargs?.run_id === "string"
                ? rawMessage.additional_kwargs.run_id
                : undefined,
            tool_call_id: rawToolCallId,
          },
        }
        const fallbackNested: NestedMessage = {
          id: `tool-message-${rawMessage.id || rawIndex}`,
          content: "",
          sourceNode: toolNode,
          parentTaskId: orphanParentTaskId,
          toolCalls: [fallbackToolCall],
        }
        persistedHistory.set(
          orphanParentTaskId,
          mergeNestedMessages([...(persistedHistory.get(orphanParentTaskId) || []), fallbackNested]),
        )
        const pIdx = renderIndexByTaskId.get(orphanParentTaskId)
        if (pIdx != null) {
          rendered[pIdx].nestedMessages = mergeNestedMessages([
            ...rendered[pIdx].nestedMessages,
            fallbackNested,
          ])
        }
        representedToolKeys.add(syntheticKey)
      }
    }

    taskHistoryRef.current = new Map(persistedHistory)
    return rendered
  }, [processedMessages, messageExecutionContexts, getMessagesMetadata, messages, isLoading])

  /* ── Sorted messages ──────────────────────────────────────────── */

  const orderedMessagesForRender = useMemo(() => {
    return messagesForRender
      .map((item, index) => ({ item, index }))
      .sort((left, right) => {
        const leftRaw = (left.item.message as any)?.created_at
        const rightRaw = (right.item.message as any)?.created_at
        const leftTs = typeof leftRaw === "string" ? Date.parse(leftRaw) : NaN
        const rightTs = typeof rightRaw === "string" ? Date.parse(rightRaw) : NaN
        const leftHasTs = Number.isFinite(leftTs)
        const rightHasTs = Number.isFinite(rightTs)
        if (leftHasTs && rightHasTs && leftTs !== rightTs) return leftTs - rightTs
        if (leftHasTs && !rightHasTs) return -1
        if (!leftHasTs && rightHasTs) return 1
        return left.index - right.index
      })
      .map(({ item }) => item)
  }, [messagesForRender])

  /* ── Virtualizer for efficient rendering ──────────────────────── */

  const virtualizer = useVirtualizer({
    count: orderedMessagesForRender.length,
    getScrollElement: () => messagesScrollRef.current,
    estimateSize: () => 120,
    overscan: 5,
  })

  /* ── Scroll on state changes ──────────────────────────────────── */

  useEffect(() => {
    if (!threadId) return
    if (initialThreadScrollDoneRef.current === threadId) return
    shouldAutoScrollRef.current = true
    scrollMessagesToBottom()
  }, [
    threadId,
    orderedMessagesForRender.length,
    isStopped,
    isWaitingApproval,
    pendingCheckpoints.length > 0,
    scrollMessagesToBottom,
  ])

  /* ── Render ───────────────────────────────────────────────────── */

  return (
    <div className="flex flex-col flex-1 overflow-hidden min-h-0">
      {isRuntimeDisabled && (
        <div className="border-b border-amber-500/40 bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-center gap-2 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>LangGraph runtime is disabled in this environment. Chat execution is read-only.</span>
          </div>
        </div>
      )}

      {/* Current Agent Indicator */}
      {agentRuntimeEnabled && (chatCurrentAgent || isLoading) && (
        <div className="border-b border-border p-3">
          <CurrentAgentIndicator
            currentAgent={(chatCurrentAgent as AgentType) || agentCurrentAgent}
            status={isWaitingApproval ? "waiting_approval" : (isLoading ? "working" : agentStatus)}
            statusMessage={statusMessage || undefined}
            workingOnFile={pendingToolCall?.file_path}
          />
        </div>
      )}

      {/* Todo Panel */}
      {todos && todos.length > 0 && <TodoPanel todos={todos} />}

      {/* Chat Messages */}
      <div
        ref={messagesScrollRef}
        onScroll={handleMessagesScroll}
        className="flex-1 overflow-y-auto p-4 space-y-4"
      >
        <ChatInlineError
          chatError={chatError}
          authError={authError}
          hasMessages={messages.length > 0}
          onRetry={onRetry}
          isRetrying={isRetrying}
        />

        <ChatInitialDispatchError
          visible={hasPendingInitialForThread && initialDispatchStatus === "failed"}
          error={initialDispatchError}
          onRetry={onRetryInitialDispatch}
        />

        <div className="space-y-4 flex flex-col">
          {showInitialDispatchLoader ? (
            <div className="text-center text-muted-foreground py-12">
              <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                <div className="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full" />
              </div>
              <div className="text-lg font-medium mb-2">Sending initial message...</div>
              <div className="text-sm">
                Your thread is ready. Dispatching the first message now.
              </div>
            </div>
          ) : processedMessages.length === 0 && !isLoading && !isLoadingThreadState ? (
            <div className="text-center text-muted-foreground py-12">
              {!threadId ? (
                isCreatingThread ? (
                  <div>
                    <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                      <div className="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full" />
                    </div>
                    <div className="text-lg font-medium mb-2">Hey, how may I help you?</div>
                    <div className="text-sm">Setting up your thread...</div>
                  </div>
                ) : (
                  <div>
                    <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Plus className="h-6 w-6 text-primary" />
                    </div>
                    <div className="text-lg font-medium mb-2">Start Your First Conversation</div>
                    <div className="text-sm mb-4">
                      {isRuntimeDisabled
                        ? "Agent runtime is disabled, so new threads cannot be created in this environment."
                        : "This project doesn't have any threads yet. Click \"New Thread\" to start your first conversation with Krum AI."}
                    </div>
                    <Button
                      onClick={onNewThread}
                      className="mx-auto"
                      disabled={!currentProjectName || isRuntimeDisabled}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      {isRuntimeDisabled ? "Thread Creation Disabled" : "Start New Thread"}
                    </Button>
                  </div>
                )
              ) : (
                <div>
                  <div className="text-lg font-medium mb-2">Welcome to Krum AI</div>
                  <div className="text-sm">
                    Start a conversation with your AI assistant in &quot;{currentProjectName}&quot;.
                    Select an agent and type your message below.
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div
                style={{ height: virtualizer.getTotalSize(), position: "relative", width: "100%" }}
              >
                {virtualizer.getVirtualItems().map((virtualItem) => {
                  const data = orderedMessagesForRender[virtualItem.index]
                  return (
                    <div
                      key={data.messageId}
                      data-index={virtualItem.index}
                      ref={virtualizer.measureElement}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        transform: `translateY(${virtualItem.start}px)`,
                      }}
                    >
                      <div className="pb-4">
                        <ChatMessage
                          message={data.message}
                          toolCalls={data.toolCalls}
                          nestedMessages={data.nestedMessages}
                          messageMetadata={data.messageMetadata}
                          executionContext={data.executionContext}
                          showAvatar={data.showAvatar ?? true}
                          onSelectSubAgent={onSelectSubAgent}
                          selectedSubAgent={selectedSubAgent}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Loading Indicator */}
              {(isLoading || isRetrying) && !isWaitingApproval && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full" />
                  <span className="text-sm">
                    {isRetrying
                      ? "Reconnecting to LangGraph..."
                      : `${currentAgentLabel || "Agent"} is thinking...`}
                  </span>
                </div>
              )}
            </>
          )}

          {/* Pending Approval Checkpoints */}
          {pendingCheckpoints.map((checkpoint) => (
            <div key={checkpoint.id} className="mb-4">
              {checkpoint.mcqClarification && onResumeMCQAnswers ? (
                <MCQCard
                  interrupt={checkpoint.mcqClarification}
                  checkpointId={checkpoint.id}
                  onSubmit={onResumeMCQAnswers}
                />
              ) : checkpoint.preflightConversation && checkpoint.preflightConversation.questions && onResumeMCQ ? (
                <MCQClarificationCard
                  interrupt={checkpoint.preflightConversation}
                  checkpointId={checkpoint.id}
                  onSubmit={onResumeMCQ}
                />
              ) : checkpoint.preflightConversation && onResumePreflight ? (
                <PreflightChat
                  interrupt={checkpoint.preflightConversation}
                  checkpointId={checkpoint.id}
                  onSubmit={onResumePreflight}
                />
              ) : checkpoint.planConfirmation && onResumePlanConfirmation ? (
                <PlanConfirmationCard
                  interrupt={checkpoint.planConfirmation}
                  checkpointId={checkpoint.id}
                  onConfirm={(constraints, id) => onResumePlanConfirmation(constraints, id)}
                />
              ) : checkpoint.fileReview && checkpoint.fileReview.review_target === "code" ? (
                <CodeDiffWrapper
                  checkpoint={checkpoint}
                  onApprove={onApproveCheckpoint}
                  onReject={onRejectCheckpoint}
                />
              ) : checkpoint.fileReview && (checkpoint.fileReview.review_target === "document" || checkpoint.fileReview.review_target === "diagram") ? (
                <DocumentReviewCard
                  interrupt={checkpoint.fileReview}
                  onApprove={(note) => onApproveCheckpoint(checkpoint.id, note)}
                  onRequestChanges={(feedback, target) => onRejectCheckpoint(checkpoint.id, feedback, target)}
                />
              ) : (
                <ApprovalCheckpointCard
                  checkpoint={checkpoint}
                  onApprove={onApproveCheckpoint}
                  onReject={onRejectCheckpoint}
                  onEscalate={onEscalateCheckpoint}
                />
              )}
            </div>
          ))
          }

          {/* Waiting for Approval Indicator */}
          {isWaitingApproval && pendingCheckpoints.length === 0 && (
            <div className="flex items-center gap-2 text-yellow-600 bg-yellow-50 dark:bg-yellow-950/20 p-3 rounded-lg border border-yellow-200 dark:border-yellow-800">
              <PauseCircle className="h-5 w-5" />
              <span className="text-sm font-medium">
                Workflow paused - awaiting your approval
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>
    </div>
  )
})
