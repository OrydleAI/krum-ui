"use client"

import React, { useRef, useEffect, useMemo, useImperativeHandle } from "react"
import { useStickToBottom } from "use-stick-to-bottom"
import { Plus, AlertTriangle, PauseCircle, ArrowDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ChatMessage } from "./chat-messages"
import { TodoPanel } from "./todo-panel"

import { ApprovalCheckpointCard } from "./approval-checkpoint"
import { ChatInlineError, ChatInitialDispatchError } from "./ChatErrorBanner"
import type { TodoItem, SubAgent, ApprovalCheckpoint, ToolCall, MessageExecutionContext } from "@/lib/types/agent-state"
import type { ProcessedMessage } from "@/lib/utils/tool-calls"
import { isTaskToolCall, getSubagentTypeFromTaskCall, normalizeNodeName } from "@/lib/utils/subagent-events"
import type { Message } from "@langchain/langgraph-sdk"
import type { SubagentStream } from "@langchain/langgraph-sdk/react"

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

/* ── Imperative handle exposed via ref ────────────────────────── */

export interface ChatMessageAreaHandle {
  scrollToBottom: () => void
}

/* ── Props ──────────────────────────────────────────────────────── */

interface ChatMessageAreaProps {
  // Data
  processedMessages: ProcessedMessage[]
  messages: Message[]
  messageExecutionContexts: Map<string, MessageExecutionContext>
  getMessagesMetadata?: (message: Message, index?: number) => { streamMetadata?: Record<string, unknown> } | undefined
  getSubagentsByMessage?: (messageId: string) => SubagentStream[]
  subagentsMap?: Map<string, SubagentStream>
  /** Subgraph checkpoint messages for reload reconstruction (keyed by tool call ID) */
  subgraphMessages?: Map<string, Message[]>
  todos: TodoItem[]

  // Threading
  threadId: string | null
  isLoadingThreadState: boolean

  // Agent state
  chatCurrentAgent: string | null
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
  pendingCheckpoint: ApprovalCheckpoint | null
  onApproveCheckpoint: (checkpointId: string, feedback?: string) => void
  onRejectCheckpoint: (checkpointId: string, feedback: string) => void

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

/* ── Component ─────────────────────────────────────────────────── */

export const ChatMessageArea = React.memo(React.forwardRef<ChatMessageAreaHandle, ChatMessageAreaProps>(function ChatMessageArea({
  processedMessages,
  messages,
  messageExecutionContexts,
  getMessagesMetadata,
  getSubagentsByMessage,
  subagentsMap,
  subgraphMessages,
  todos,
  threadId,
  isLoadingThreadState,
  chatCurrentAgent,
  isRuntimeDisabled,
  isLoading,
  isRetrying,
  isStopped,
  isWaitingApproval,
  chatError,
  authError,
  pendingCheckpoint,
  onApproveCheckpoint,
  onRejectCheckpoint,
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
}, ref) {
  /* ── Stick-to-bottom (replaces manual scroll logic) ──────────── */
  const { scrollRef, contentRef, isAtBottom, scrollToBottom } = useStickToBottom({
    resize: "smooth",
    initial: "smooth",
  })

  useImperativeHandle(ref, () => ({ scrollToBottom: () => scrollToBottom() }), [scrollToBottom])

  const taskHistoryRef = useRef<Map<string, NestedMessage[]>>(new Map())

  const currentAgentLabel = chatCurrentAgent ? agentLabels[chatCurrentAgent] : null

  // Stabilize getMessagesMetadata to avoid triggering messagesForRender recalculation
  const getMessagesMetadataRef = useRef(getMessagesMetadata)
  getMessagesMetadataRef.current = getMessagesMetadata

  /* ── Reset on thread change ───────────────────────────────────── */

  useEffect(() => {
    taskHistoryRef.current.clear()
  }, [threadId])

  /* ── Build messagesForRender ──────────────────────────────────── */

  const messagesForRender = useMemo(() => {
    const rendered: MessageForRender[] = []
    const renderIndexByTaskId = new Map<string, number>()
    const latestTaskBySubagentType = new Map<string, string>()
    const persistedHistory = new Map(taskHistoryRef.current)

    for (let index = 0; index < processedMessages.length; index += 1) {
      const data = processedMessages[index]
      const messageId = data.message.id ?? `${data.message.type}-${index}`
      const executionContext = messageExecutionContexts.get(messageId)
      const messageMetadata = getMessagesMetadataRef.current?.(data.message, index)
      const taskCalls = data.toolCalls.filter(isTaskToolCall)

      if (taskCalls.length > 0) {
        const historyMessages: NestedMessage[] = []
        for (const taskCall of taskCalls) {
          if (!persistedHistory.has(taskCall.id)) persistedHistory.set(taskCall.id, [])
          const taskSubagentType = getSubagentTypeFromTaskCall(taskCall)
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

      // Determine the source node for this message to decide if it belongs
      // inside a subagent timeline or at the top level.
      const messageSourceNode =
        executionContext?.sourceNode ||
        (typeof messageMetadata?.streamMetadata?.langgraph_node === "string"
          ? normalizeNodeName(messageMetadata.streamMetadata.langgraph_node)
          : undefined) ||
        normalizeNodeName((data.message as any)?.name as string | undefined) ||
        normalizeNodeName((data.message as any)?.agent as string | undefined)

      // Check if this message is from a subgraph via checkpoint_ns.
      // Messages from subgraphs should NEVER be treated as supervisor, even if
      // their inner node name normalizes to "supervisor" (e.g. "assistant" nodes).
      const checkpointNs =
        messageMetadata?.streamMetadata?.langgraph_checkpoint_ns ??
        messageMetadata?.streamMetadata?.checkpoint_ns ??
        (data.message as any)?.additional_kwargs?.langgraph_checkpoint_ns
      const isFromSubgraph = typeof checkpointNs === "string" && checkpointNs.includes("tools:")

      // Supervisor messages should NEVER be nested inside a subagent dropdown.
      // They render at the top level even if they appear after a subagent completes.
      // BUT: messages from subgraphs are never supervisor.
      const isSupervisorMessage = isFromSubgraph
        ? false
        : (messageSourceNode === "supervisor" || !messageSourceNode)

      let parentTaskId = executionContext?.parentTaskId

      // Use lc_agent_name from metadata — contains the subagent type (e.g. "pm", "architect")
      if (!parentTaskId && !isSupervisorMessage) {
        const agentName = messageMetadata?.streamMetadata?.lc_agent_name
        if (typeof agentName === "string") {
          const normalized = normalizeNodeName(agentName)
          if (normalized && normalized !== "supervisor") {
            parentTaskId = latestTaskBySubagentType.get(normalized)
          }
        }
      }

      if (!parentTaskId && !isSupervisorMessage) {
        if (messageSourceNode) parentTaskId = latestTaskBySubagentType.get(messageSourceNode)
      }
      if (!parentTaskId && !isSupervisorMessage) {
        const metadataNode =
          typeof messageMetadata?.streamMetadata?.langgraph_node === "string"
            ? normalizeNodeName(messageMetadata.streamMetadata.langgraph_node)
            : undefined
        if (metadataNode && metadataNode !== "supervisor") {
          parentTaskId = latestTaskBySubagentType.get(metadataNode)
        }
      }
      if (!parentTaskId && !isSupervisorMessage) {
        const messageNode =
          normalizeNodeName(
            typeof (data.message as any)?.additional_kwargs?.langgraph_node === "string"
              ? (data.message as any).additional_kwargs.langgraph_node
              : undefined,
          )
        if (messageNode && messageNode !== "supervisor" && latestTaskBySubagentType.has(messageNode)) {
          parentTaskId = latestTaskBySubagentType.get(messageNode)
        }
      }
      if (!parentTaskId && !isSupervisorMessage) {
        for (const toolCall of data.toolCalls) {
          const toolNode = normalizeNodeName(toolCall.metadata?.langgraph_node)
          if (toolNode && toolNode !== "supervisor" && latestTaskBySubagentType.has(toolNode)) {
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
      // Collect all tool call IDs from rendered messages (task + non-task)
      const allRenderedToolCallIds = new Set<string>()
      for (const mfr of rendered) {
        for (const tc of mfr.toolCalls) {
          representedToolKeys.add(tc.metadata?.tool_call_id || tc.id)
          allRenderedToolCallIds.add(tc.id)
        }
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

        // Skip tool results for supervisor-level tool calls (e.g. write_todo).
        // These are NOT subagent internal tools — they belong at the supervisor level.
        if (rawToolCallId && allRenderedToolCallIds.has(rawToolCallId)) continue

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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processedMessages, messageExecutionContexts, messages, isLoading])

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

      {/* Todo Panel */}
      {todos && todos.length > 0 && <TodoPanel todos={todos} />}

      {/* Chat Messages — stick-to-bottom scroll container */}
      <div className="flex-1 relative min-h-0">
      <div
        ref={scrollRef}
        className="h-full overflow-y-auto overflow-x-hidden overscroll-contain"
      >
        <div ref={contentRef} className="p-4 space-y-4 flex flex-col">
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
              {orderedMessagesForRender.map((data) => {
                const fromMessage = getSubagentsByMessage?.(data.message.id ?? "") ?? []

                if (fromMessage.length > 0) {
                  return (
                    <div key={data.messageId} className="pb-0">
                      <ChatMessage
                        message={data.message}
                        toolCalls={data.toolCalls}
                        nestedMessages={data.nestedMessages}
                        sdkSubagents={fromMessage}
                        messageMetadata={data.messageMetadata}
                        executionContext={data.executionContext}
                        showAvatar={data.showAvatar ?? true}
                        onSelectSubAgent={onSelectSubAgent}
                        selectedSubAgent={selectedSubAgent}
                        subgraphMessages={subgraphMessages}
                      />
                    </div>
                  )
                }

                const taskIds = data.toolCalls
                  .filter(isTaskToolCall)
                  .map((call) => call.id)
                const fromMap = taskIds
                  .map((taskId) => subagentsMap?.get(taskId))
                  .filter((subagent): subagent is SubagentStream => Boolean(subagent))

                return (
                  <div key={data.messageId} className="pb-0">
                    <ChatMessage
                      message={data.message}
                      toolCalls={data.toolCalls}
                      nestedMessages={data.nestedMessages}
                      sdkSubagents={fromMap}
                      messageMetadata={data.messageMetadata}
                      executionContext={data.executionContext}
                      showAvatar={data.showAvatar ?? true}
                      onSelectSubAgent={onSelectSubAgent}
                      selectedSubAgent={selectedSubAgent}
                      subgraphMessages={subgraphMessages}
                    />
                  </div>
                )
              })}

              {/* Loading Indicator — only before first AI response arrives */}
              {(() => {
                if (!(isLoading || isRetrying) || isWaitingApproval) return null
                const lastMsg = orderedMessagesForRender[orderedMessagesForRender.length - 1]?.message
                if (lastMsg?.type === "ai") return null
                return (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full" />
                    <span className="text-sm">
                      {isRetrying
                        ? "Reconnecting to LangGraph..."
                        : `${currentAgentLabel || "Agent"} is thinking...`}
                    </span>
                  </div>
                )
              })()}
            </>
          )}

          {/* Pending Approval Checkpoint */}
          {pendingCheckpoint && (
            <div className="mb-4">
              <ApprovalCheckpointCard
                checkpoint={pendingCheckpoint}
                onApprove={onApproveCheckpoint}
                onReject={onRejectCheckpoint}
              />
            </div>
          )}

          {/* Waiting for Approval Indicator */}
          {isWaitingApproval && !pendingCheckpoint && (
            <div className="flex items-center gap-2 text-yellow-600 bg-yellow-50 dark:bg-yellow-950/20 p-3 rounded-lg border border-yellow-200 dark:border-yellow-800">
              <PauseCircle className="h-5 w-5" />
              <span className="text-sm font-medium">
                Workflow paused - awaiting your approval
              </span>
            </div>
          )}
        </div>

      </div>

      {/* Floating scroll-to-bottom arrow — visible only when not stuck to bottom */}
      {!isAtBottom && (
        <button
          onClick={() => scrollToBottom()}
          className="absolute bottom-4 left-4 z-10 flex items-center justify-center h-8 w-8 rounded-sm bg-muted text-muted-foreground shadow-md border border-border hover:bg-accent hover:text-foreground transition-colors"
          title="Scroll to bottom"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}
      </div>
    </div>
  )
}))
