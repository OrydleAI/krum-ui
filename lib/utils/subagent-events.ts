import type { Message } from "@langchain/langgraph-sdk";
import type {
  MessageExecutionContext,
  SubAgent,
  ToolCall,
} from "@/lib/types/agent-state";
import type { ProcessedMessage } from "@/lib/utils/tool-calls";

export const THINK_TOOL_NAMES = new Set(["think_tool", "think", "reflection"]);

function getMessageId(message: Message, index: number): string {
  return message.id ?? `${message.type}-${index}`;
}

export function isThinkToolCall(toolCall: ToolCall): boolean {
  return THINK_TOOL_NAMES.has(toolCall.name);
}

const THINKING_CONTENT_KEYS = [
  "reflection", "thought", "thinking", "reasoning",
  "description", "content", "raw",
];

export function getThinkingContent(toolCall: ToolCall): string {
  const args =
    toolCall.args && typeof toolCall.args === "object"
      ? (toolCall.args as Record<string, unknown>)
      : undefined;
  if (args) {
    for (const key of THINKING_CONTENT_KEYS) {
      const value = args[key];
      if (typeof value === "string" && value.trim().length > 0) return value;
    }
  }
  if (typeof toolCall.result === "string" && toolCall.result.trim().length > 0) {
    return toolCall.result;
  }
  if (typeof toolCall.args === "string" && toolCall.args.trim().length > 0) {
    return toolCall.args;
  }
  return "Processing...";
}

export function isTaskToolCall(toolCall: ToolCall): boolean {
  return toolCall.name === "task";
}

export function normalizeNodeName(rawNode: string | undefined): string | undefined {
  if (!rawNode) return undefined;
  const value = rawNode.toLowerCase();
  if (value === "assistant" || value === "ai" || value.includes("assistant")) return "supervisor";
  if (value.includes("supervisor")) return "supervisor";
  if (value === "pm" || value.includes("product_manager")) return "pm";
  if (value.includes("architect")) return "architect";
  if (value.includes("engineer")) return "engineer";
  return value;
}

export function getSubagentTypeFromTaskCall(toolCall: ToolCall): string | undefined {
  if (!isTaskToolCall(toolCall)) return undefined;
  const args = (toolCall.args ?? {}) as Record<string, unknown>;
  const value =
    args.subagent_type ??
    args.agent ??
    args.name;
  if (!value || typeof value !== "string") return undefined;
  return value.toLowerCase();
}

function getLineageNodes(
  metadata: { streamMetadata?: Record<string, unknown> } | undefined,
): string[] {
  const rawPath = metadata?.streamMetadata?.langgraph_path;
  if (!Array.isArray(rawPath)) return [];
  return rawPath
    .filter((item): item is string => typeof item === "string")
    .map(normalizeNodeName)
    .filter((item): item is string => Boolean(item));
}

function getSubagentStatus(status: ToolCall["status"]): SubAgent["status"] {
  if (status === "completed" || status === "error" || status === "interrupted") {
    return status;
  }
  return "active";
}

export function toSubAgent(toolCall: ToolCall): SubAgent {
  const args = (toolCall.args ?? {}) as Record<string, unknown>;
  const subAgentName =
    (typeof args.subagent_type === "string" && args.subagent_type) ||
    (typeof args.agent === "string" && args.agent) ||
    (typeof args.name === "string" && args.name) ||
    "subagent";

  return {
    id: toolCall.id,
    name: toolCall.name,
    subAgentName,
    input:
      args.description ??
      args.instructions ??
      args.prompt ??
      args,
    output: toolCall.result,
    status: getSubagentStatus(toolCall.status),
  };
}

/**
 * Check if a langgraph_checkpoint_ns string indicates this message
 * is from inside a subgraph (contains a "tools:" segment).
 */
function isSubgraphCheckpointNs(ns: unknown): boolean {
  if (typeof ns !== "string") return false;
  return ns.includes("tools:");
}

export function buildMessageExecutionContextMap(
  processedMessages: ProcessedMessage[],
  getMessagesMetadata?: (
    message: Message,
    index?: number,
  ) => { streamMetadata?: Record<string, unknown> } | undefined,
): Map<string, MessageExecutionContext> {
  const contextMap = new Map<string, MessageExecutionContext>();
  const activeTaskBySubagent = new Map<string, string[]>();
  const activeTaskIds: string[] = [];
  const subagentTypeByTaskId = new Map<string, string>();
  // Track supervisor-level (non-task) tool call IDs to prevent their results
  // from being attributed to subagents via the Priority 4 fallback.
  const supervisorToolCallIds = new Set<string>();
  // Map LangGraph internal namespace UUIDs → actual tool call IDs (call_xxx).
  // checkpoint_ns uses internal UUIDs, not the LLM's tool call IDs.
  const nsUuidToTaskId = new Map<string, string>();

  const addActiveTask = (subagentType: string, taskId: string) => {
    const existing = activeTaskBySubagent.get(subagentType) ?? [];
    if (!existing.includes(taskId)) {
      existing.push(taskId);
    }
    activeTaskBySubagent.set(subagentType, existing);
    if (!activeTaskIds.includes(taskId)) {
      activeTaskIds.push(taskId);
    }
  };

  const getLatestTaskForSubagent = (subagentType: string | undefined): string | undefined => {
    if (!subagentType) return undefined;
    const existing = activeTaskBySubagent.get(subagentType);
    if (!existing || existing.length === 0) return undefined;
    return existing[existing.length - 1];
  };

  for (let index = 0; index < processedMessages.length; index += 1) {
    const processed = processedMessages[index];
    const message = processed.message;
    const messageId = getMessageId(message, index);
    const metadata = getMessagesMetadata?.(message, index);
    const rawNode = metadata?.streamMetadata?.langgraph_node;
    const messageNode =
      ((message as any).name as string | undefined) ||
      ((message as any).agent as string | undefined);
    const lineageNodes = getLineageNodes(metadata);
    const sourceNode = normalizeNodeName(
      typeof rawNode === "string" ? rawNode : messageNode,
    );

    const taskCalls = processed.toolCalls.filter(isTaskToolCall);
    for (const taskCall of taskCalls) {
      const subagentType = getSubagentTypeFromTaskCall(taskCall);
      if (!subagentType) continue;
      addActiveTask(subagentType, taskCall.id);
      subagentTypeByTaskId.set(taskCall.id, subagentType);
    }

    // Check if this message comes from inside a subgraph via checkpoint namespace.
    const checkpointNs = metadata?.streamMetadata?.langgraph_checkpoint_ns
      ?? metadata?.streamMetadata?.checkpoint_ns
      ?? (message as any)?.additional_kwargs?.langgraph_checkpoint_ns;
    const isFromSubgraph = isSubgraphCheckpointNs(checkpointNs);

    // Extract tool call ID from checkpoint_ns early — it's the most reliable
    // attribution signal for parallel subagents.
    let checkpointToolCallId: string | undefined;
    if (isFromSubgraph && typeof checkpointNs === "string") {
      const nsSegments = checkpointNs.split("|");
      for (const segment of nsSegments) {
        if (segment.startsWith("tools:")) {
          checkpointToolCallId = segment.slice(6);
          break;
        }
      }
    }

    // Supervisor determination: a message is supervisor if it:
    // 1. Has sourceNode "supervisor" AND is NOT from a subgraph, OR
    // 2. Has no sourceNode AND has task calls (it's the message dispatching subagents)
    // CRITICAL: Messages from subgraphs are NEVER supervisor — even if their inner
    // node happens to be called "assistant" (which normalizeNodeName maps to "supervisor").
    const isSupervisor = isFromSubgraph
      ? false
      : sourceNode === "supervisor"
        || (!sourceNode && taskCalls.length > 0);

    // Track non-task tool calls from supervisor messages (e.g. write_todo).
    // Their results should NOT be attributed to subagents.
    if (isSupervisor || (!isFromSubgraph && taskCalls.length > 0)) {
      for (const tc of processed.toolCalls) {
        if (!isTaskToolCall(tc)) {
          supervisorToolCallIds.add(tc.id);
        }
      }
    }

    // Check if this message is a tool result for a supervisor-level tool call.
    // Tool result messages have the original tool_call_id in their fields.
    const messageToolCallId = (message as any).tool_call_id as string | undefined;
    const isSupToolResult = typeof messageToolCallId === "string"
      && supervisorToolCallIds.has(messageToolCallId);

    // The checkpoint_ns "tools:" segment contains a LangGraph internal UUID,
    // NOT the LLM's tool call ID (call_xxx / toolu_xxx). Build a mapping from
    // namespace UUID → tool call ID using a secondary signal: lc_agent_name
    // in the metadata, which contains the subagent type (e.g. "pm", "architect").
    const agentNameFromMeta = metadata?.streamMetadata?.lc_agent_name;
    const normalizedAgentName = typeof agentNameFromMeta === "string"
      ? normalizeNodeName(agentNameFromMeta)
      : undefined;

    // Map namespace UUID to actual tool call ID via agent name matching
    if (isFromSubgraph && checkpointToolCallId && normalizedAgentName) {
      const matchedTaskId = getLatestTaskForSubagent(normalizedAgentName);
      if (matchedTaskId && !nsUuidToTaskId.has(checkpointToolCallId)) {
        nsUuidToTaskId.set(checkpointToolCallId, matchedTaskId);
      }
    }

    // Resolve the namespace UUID to actual tool call ID
    const resolvedTaskId = checkpointToolCallId
      ? nsUuidToTaskId.get(checkpointToolCallId)
      : undefined;

    // Priority 1: checkpoint_ns → resolved tool call ID (handles parallel subagents)
    let parentTaskId: string | undefined;
    if (!isSupervisor && resolvedTaskId) {
      parentTaskId = resolvedTaskId;
    }

    // Priority 2: lc_agent_name from metadata → agent type → latest task
    if (!parentTaskId && !isSupervisor && normalizedAgentName) {
      parentTaskId = getLatestTaskForSubagent(normalizedAgentName);
    }

    // Priority 3: Match source node to agent type (works when node name = agent name)
    if (!parentTaskId && !isSupervisor) {
      parentTaskId = getLatestTaskForSubagent(sourceNode);
    }

    // Priority 4: Check lineage path
    if (!parentTaskId && !isSupervisor && lineageNodes.length > 0) {
      for (let lineageIndex = lineageNodes.length - 1; lineageIndex >= 0; lineageIndex -= 1) {
        parentTaskId = getLatestTaskForSubagent(lineageNodes[lineageIndex]);
        if (parentTaskId) break;
      }
    }

    // Priority 5: Single-task fallback — only when exactly one task is active
    if (!parentTaskId && !isSupervisor && !isSupToolResult
        && taskCalls.length === 0 && activeTaskIds.length === 1) {
      parentTaskId = activeTaskIds[0];
    }

    // Don't attribute supervisor-level messages (those with task tool calls) to themselves
    if (parentTaskId && taskCalls.length > 0 && taskCalls.some(tc => tc.id === parentTaskId)) {
      parentTaskId = undefined;
    }

    contextMap.set(messageId, {
      sourceNode,
      parentTaskId,
      parentSubagentType: parentTaskId
        ? subagentTypeByTaskId.get(parentTaskId)
        : undefined,
    });

    // NOTE: We intentionally do NOT remove completed tasks from activeTaskIds.
    // During batch processing (reload or fast streaming), the task completion
    // result arrives in the same batch as child messages, causing the task
    // to be removed before its children are processed.
  }

  return contextMap;
}
