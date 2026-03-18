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
      // Register ALL task calls (regardless of status) so attribution works
      // even when the batch contains the completion result.
      addActiveTask(subagentType, taskCall.id);
      subagentTypeByTaskId.set(taskCall.id, subagentType);
    }

    // Check if this message comes from inside a subgraph via checkpoint namespace.
    const checkpointNs = metadata?.streamMetadata?.langgraph_checkpoint_ns
      ?? metadata?.streamMetadata?.checkpoint_ns
      ?? (message as any)?.additional_kwargs?.langgraph_checkpoint_ns;
    const isFromSubgraph = isSubgraphCheckpointNs(checkpointNs);

    // Supervisor messages should never be attributed to a subagent
    const isSupervisor = sourceNode === "supervisor" || (!sourceNode && taskCalls.length > 0);

    // Priority 1: Match source node to agent type (works when node name = agent name)
    let parentTaskId = isSupervisor ? undefined : getLatestTaskForSubagent(sourceNode);

    // Priority 2: Check lineage path
    if (!parentTaskId && !isSupervisor && lineageNodes.length > 0) {
      for (let lineageIndex = lineageNodes.length - 1; lineageIndex >= 0; lineageIndex -= 1) {
        parentTaskId = getLatestTaskForSubagent(lineageNodes[lineageIndex]);
        if (parentTaskId) break;
      }
    }

    // Priority 3: If message is from a subgraph (checkpoint_ns has "tools:"),
    // attribute to the most recently registered task.
    if (!parentTaskId && !isSupervisor && isFromSubgraph && activeTaskIds.length > 0) {
      parentTaskId = activeTaskIds[activeTaskIds.length - 1];
    }

    // Priority 4: If exactly one active task and message is not from supervisor,
    // attribute to it.
    if (!parentTaskId && !isSupervisor && activeTaskIds.length === 1) {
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
