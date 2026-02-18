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

  const removeActiveTask = (subagentType: string, taskId: string) => {
    const existing = activeTaskBySubagent.get(subagentType) ?? [];
    const next = existing.filter((id) => id !== taskId);
    if (next.length === 0) {
      activeTaskBySubagent.delete(subagentType);
    } else {
      activeTaskBySubagent.set(subagentType, next);
    }
    const taskIndex = activeTaskIds.indexOf(taskId);
    if (taskIndex !== -1) {
      activeTaskIds.splice(taskIndex, 1);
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
      if (taskCall.status === "pending") {
        addActiveTask(subagentType, taskCall.id);
      }
      subagentTypeByTaskId.set(taskCall.id, subagentType);
    }

    let parentTaskId = getLatestTaskForSubagent(sourceNode);

    if (!parentTaskId && lineageNodes.length > 0) {
      for (let lineageIndex = lineageNodes.length - 1; lineageIndex >= 0; lineageIndex -= 1) {
        parentTaskId = getLatestTaskForSubagent(lineageNodes[lineageIndex]);
        if (parentTaskId) break;
      }
    }

    // Conservative fallback for turns that lack lineage metadata:
    // if exactly one active task exists, attribute message to it.
    if (!parentTaskId && activeTaskIds.length === 1) {
      parentTaskId = activeTaskIds[0];
    }

    contextMap.set(messageId, {
      sourceNode,
      parentTaskId,
      parentSubagentType: parentTaskId
        ? subagentTypeByTaskId.get(parentTaskId)
        : undefined,
    });

    for (const taskCall of taskCalls) {
      if (taskCall.status === "completed" || taskCall.status === "error" || taskCall.status === "interrupted") {
        const subagentType = getSubagentTypeFromTaskCall(taskCall);
        if (!subagentType) continue;
        removeActiveTask(subagentType, taskCall.id);
      }
    }
  }

  return contextMap;
}
