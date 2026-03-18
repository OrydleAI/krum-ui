/**
 * Tool Call Processing Utilities
 * 
 * Centralized logic for extracting and processing tool calls from LangGraph messages.
 * Handles all message formats (OpenAI, Anthropic, tool_use blocks) and properly
 * matches tool results with their corresponding calls.
 */

import type { Message } from "@langchain/langgraph-sdk";
import type { ToolCall } from "@/lib/types/agent-state";

/**
 * Raw tool call from various message formats
 */
interface RawToolCall {
  id?: string;
  name?: string;
  type?: string;
  tool_call_id?: string;
  call_id?: string;
  args?: any;
  input?: any;
  metadata?: Record<string, unknown>;
  function?: {
    name?: string;
    arguments?: string | Record<string, any>;
  };
}

/**
 * Invalid tool call from AI messages
 */
interface InvalidToolCall {
  id?: string;
  name?: string;
  args?: string;
  error?: string;
}

/**
 * Processed message with matched tool calls
 */
export interface ProcessedMessage {
  message: Message;
  toolCalls: ToolCall[];
  showAvatar?: boolean;
}

interface ProcessMessagesOptions {
  interrupted?: boolean;
  previousProcessedMessages?: ProcessedMessage[];
}

function getMessageId(message: Message, index: number): string {
  return message.id ?? `${message.type}-${index}`;
}

function stableHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

function isMeaningfulArgs(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 && trimmed !== "{}";
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === "object") {
    return Object.keys(value as Record<string, unknown>).length > 0;
  }
  return true;
}

function selectBestRawArgs(raw: RawToolCall): unknown {
  const candidates: unknown[] = [
    raw.function?.arguments,
    raw.args,
    raw.input,
  ];

  for (const candidate of candidates) {
    const parsed = parseArgs(candidate);
    if (isMeaningfulArgs(parsed)) {
      return candidate;
    }
  }

  return raw.function?.arguments ?? raw.args ?? raw.input ?? {};
}

function hasMeaningfulValue(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return false;
    // `{ raw: "" }` or `{ raw: "{}" }` should not replace richer parsed args.
    if (
      entries.length === 1 &&
      entries[0][0] === "raw" &&
      typeof entries[0][1] === "string"
    ) {
      const raw = entries[0][1].trim();
      return raw.length > 0 && raw !== "{}";
    }
    return true;
  }
  return true;
}

function pickToolStatus(
  previous: ToolCall["status"],
  incoming: ToolCall["status"],
): ToolCall["status"] {
  const rank: Record<ToolCall["status"], number> = {
    pending: 0,
    interrupted: 1,
    completed: 2,
    error: 3,
  };
  return rank[incoming] >= rank[previous] ? incoming : previous;
}

function mergeToolCall(previous: ToolCall, incoming: ToolCall): ToolCall {
  const nextArgs = hasMeaningfulValue(incoming.args) ? incoming.args : previous.args;
  const nextResult = hasMeaningfulValue(incoming.result) ? incoming.result : previous.result;
  const nextName = hasMeaningfulValue(incoming.name) ? incoming.name : previous.name;
  return {
    ...previous,
    ...incoming,
    name: nextName,
    args: nextArgs,
    result: nextResult,
    status: pickToolStatus(previous.status, incoming.status),
    metadata: {
      ...previous.metadata,
      ...incoming.metadata,
    },
  };
}

function buildFallbackToolCallId(
  message: Message,
  name: string,
  occurrence: number,
  messageIndex?: number,
): string {
  const messageKey = message.id ?? `${message.type}-${messageIndex ?? 0}`;
  return `tool-${stableHash(`${messageKey}:${name}:${occurrence}`)}`;
}

function isIgnoredToolCallName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return (
    normalized.length === 0 ||
    normalized === "invalid_tool_call" ||
    normalized === "tool_call" ||
    normalized === "tool_use"
  );
}

/**
 * Extract tool calls from an AI message, handling all possible formats:
 * - message.tool_calls (LangChain format)
 * - message.additional_kwargs.tool_calls (OpenAI format)
 * - message.content array with tool_use blocks (Anthropic format)
 * - message.invalid_tool_calls (malformed tool calls)
 */
export function extractToolCallsFromMessage(
  message: Message,
  options: { messageIndex?: number } = {},
): ToolCall[] {
  if (message.type !== "ai") {
    return [];
  }

  const toolCallsById = new Map<string, ToolCall>();
  const aiMessage = message as any;
  const rawCalls: Array<{
    rawCall: RawToolCall;
    source: string;
    sourceIndex: number;
  }> = [];

  // OpenAI format
  if (
    aiMessage.additional_kwargs?.tool_calls &&
    Array.isArray(aiMessage.additional_kwargs.tool_calls)
  ) {
    aiMessage.additional_kwargs.tool_calls.forEach((rawCall: RawToolCall, sourceIndex: number) => {
      rawCalls.push({ rawCall, source: "additional_kwargs.tool_calls", sourceIndex });
    });
  }

  // LangChain format
  if (aiMessage.tool_calls && Array.isArray(aiMessage.tool_calls)) {
    aiMessage.tool_calls.forEach((rawCall: RawToolCall, sourceIndex: number) => {
      rawCalls.push({ rawCall, source: "tool_calls", sourceIndex });
    });
  }

  // Anthropic format in content blocks
  if (Array.isArray(aiMessage.content)) {
    const toolUseBlocks = aiMessage.content.filter((block: any) =>
      block.type === "tool_use" || block.type === "tool_call"
    );
    toolUseBlocks.forEach((rawCall: RawToolCall, sourceIndex: number) => {
      rawCalls.push({ rawCall, source: "content.tool_use", sourceIndex });
    });
  }

  const idlessOccurrenceBySignature = new Map<string, number>();

  for (const { rawCall } of rawCalls) {
    const toolCall = parseRawToolCall(
      rawCall,
      message,
      idlessOccurrenceBySignature,
      options.messageIndex,
    );
    if (!toolCall || !toolCall.name || isIgnoredToolCallName(toolCall.name)) continue;

    const existingCall = toolCallsById.get(toolCall.id);
    toolCallsById.set(
      toolCall.id,
      existingCall ? mergeToolCall(existingCall, toolCall) : toolCall,
    );
  }

  // Suppress parser artifacts that are not real tool invocations.
  return Array.from(toolCallsById.values()).filter(
    (toolCall) => !isIgnoredToolCallName(toolCall.name),
  );
}

/**
 * Parse a raw tool call from any format into a standardized ToolCall
 */
function parseRawToolCall(
  raw: RawToolCall,
  message: Message,
  idlessOccurrenceBySignature: Map<string, number>,
  messageIndex?: number,
): ToolCall | null {
  const name = (raw.function?.name || raw.name || "").trim();
  if (isIgnoredToolCallName(name)) return null;

  const rawArgs = selectBestRawArgs(raw);
  const args = parseArgs(rawArgs);
  const signature = `${name}:${stableHash(JSON.stringify(parseArgs(selectBestRawArgs(raw)) ?? {}))}`;
  const occurrence = idlessOccurrenceBySignature.get(signature) ?? 0;
  idlessOccurrenceBySignature.set(signature, occurrence + 1);
  const rawId =
    raw.id ||
    raw.tool_call_id ||
    raw.call_id ||
    buildFallbackToolCallId(message, name, occurrence, messageIndex);

  return {
    id: rawId,
    name,
    args,
    status: "pending",
    metadata: {
      langgraph_node: raw.metadata?.langgraph_node as string | undefined,
      langgraph_path: raw.metadata?.langgraph_path as string[] | undefined,
      run_id: raw.metadata?.run_id as string | undefined,
      tool_call_id:
        (typeof raw.tool_call_id === "string" && raw.tool_call_id) ||
        (typeof raw.call_id === "string" && raw.call_id) ||
        (typeof raw.id === "string" ? raw.id : undefined),
    },
  };
}

/**
 * Parse tool call arguments (may be string JSON or object)
 */
function parseArgs(rawArgs: any): Record<string, any> {
  if (typeof rawArgs === "string") {
    try {
      return JSON.parse(rawArgs);
    } catch {
      const reflectionMatch = rawArgs.match(/"reflection"\s*:\s*"([\s\S]*?)"/);
      if (reflectionMatch) {
        return { reflection: reflectionMatch[1].replace(/\\"/g, "\"") };
      }

      const descriptionMatch = rawArgs.match(/"description"\s*:\s*"([\s\S]*?)"/);
      if (descriptionMatch) {
        return { description: descriptionMatch[1].replace(/\\"/g, "\""), raw: rawArgs };
      }

      return { raw: rawArgs };
    }
  }
  return rawArgs || {};
}

/**
 * Extract string content from a message (for tool results)
 */
function extractMessageContent(message: Message): string {
  if (typeof message.content === "string") {
    return message.content;
  }
  if (Array.isArray(message.content)) {
    return message.content
      .filter((c: any) => c.type === "text" || typeof c === "string")
      .map((c: any) => (typeof c === "string" ? c : c.text || ""))
      .join("");
  }
  return "";
}

/**
 * Process an array of messages and match tool calls with their results.
 * 
 * This function:
 * 1. Extracts tool calls from AI messages
 * 2. Matches tool messages (results) to their corresponding tool calls
 * 3. Updates tool call status to "completed" or "error" based on the result
 * 4. Returns processed messages with properly matched tool calls
 * 
 * Tool calls persist even after completion - they're never removed.
 */
export function processMessagesWithToolCalls(
  messages: Message[],
  options: ProcessMessagesOptions = {},
): ProcessedMessage[] {
  const messageMap = new Map<string, ProcessedMessage>();
  const toolCallMap = new Map<string, Array<{ messageId: string; index: number }>>();
  const processedArray: ProcessedMessage[] = [];
  const processedMessageKeys: string[] = [];
  const previousToolCallsByMessageId = new Map<string, ToolCall[]>();
  const registerToolCallLocation = (
    toolCallId: string | undefined,
    location: { messageId: string; index: number },
  ) => {
    if (!toolCallId) return;
    const trimmed = toolCallId.trim();
    if (!trimmed) return;
    const locations = toolCallMap.get(trimmed) ?? [];
    locations.push(location);
    toolCallMap.set(trimmed, locations);
  };

  if (options.previousProcessedMessages) {
    for (let index = 0; index < options.previousProcessedMessages.length; index += 1) {
      const previousMessage = options.previousProcessedMessages[index];
      const stableMessageId = getMessageId(previousMessage.message, index);
      previousToolCallsByMessageId.set(stableMessageId, previousMessage.toolCalls);
      if (previousMessage.message.id) {
        previousToolCallsByMessageId.set(previousMessage.message.id, previousMessage.toolCalls);
      }
    }
  }

  // First pass: collect human/ai messages and track tool calls
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    const messageId = getMessageId(message, index);

    if (message.type === "ai") {
      const extractedToolCalls = extractToolCallsFromMessage(message, { messageIndex: index });
      const previousToolCalls =
        previousToolCallsByMessageId.get(messageId) ||
        (message.id ? previousToolCallsByMessageId.get(message.id) : undefined);
      let toolCalls = extractedToolCalls;

      if (previousToolCalls && previousToolCalls.length > 0) {
        if (toolCalls.length === 0) {
          toolCalls = previousToolCalls.map((call) => ({ ...call }));
        } else {
          const mergedToolCalls = new Map<string, ToolCall>();
          for (const previousCall of previousToolCalls) {
            mergedToolCalls.set(previousCall.id, { ...previousCall });
          }
          for (const currentCall of toolCalls) {
            const existingCall = mergedToolCalls.get(currentCall.id);
            mergedToolCalls.set(
              currentCall.id,
              existingCall ? mergeToolCall(existingCall, currentCall) : currentCall,
            );
          }
          toolCalls = Array.from(mergedToolCalls.values());
        }
      }
      
      toolCalls.forEach((tc, index) => {
        const location = { messageId, index };
        registerToolCallLocation(tc.id, location);
        registerToolCallLocation(tc.metadata?.tool_call_id, location);
      });

      const processedMessage: ProcessedMessage = {
        message,
        toolCalls,
      };
      messageMap.set(messageId, processedMessage);
      processedArray.push(processedMessage);
      processedMessageKeys.push(messageId);
    } else if (message.type === "human") {
      const processedMessage: ProcessedMessage = {
        message,
        toolCalls: [],
      };
      messageMap.set(messageId, processedMessage);
      processedArray.push(processedMessage);
      processedMessageKeys.push(messageId);
    }
  }

  // Second pass: match tool result messages to previously seen calls
  for (const message of messages) {
    if (message.type !== "tool") continue;

    const toolMessage = message as any;
    const toolCallId = toolMessage.tool_call_id;
    let trackedLocations =
      typeof toolCallId === "string" && toolCallMap.has(toolCallId)
        ? toolCallMap.get(toolCallId)
        : undefined;

    if ((!trackedLocations || trackedLocations.length === 0) && typeof toolMessage.name === "string") {
      const byName: Array<{ messageId: string; index: number }> = [];
      for (let messageIndex = 0; messageIndex < processedArray.length; messageIndex += 1) {
        const processedMessage = processedArray[messageIndex];
        const messageId =
          processedMessageKeys[messageIndex] ??
          getMessageId(processedMessage.message, messageIndex);
        for (let index = 0; index < processedMessage.toolCalls.length; index += 1) {
          const currentToolCall = processedMessage.toolCalls[index];
          if (currentToolCall.name !== toolMessage.name) continue;
          if (currentToolCall.status !== "pending" && currentToolCall.status !== "interrupted") continue;
          byName.push({
            messageId,
            index,
          });
        }
      }
      trackedLocations = byName;
    }

    if ((!trackedLocations || trackedLocations.length === 0)) {
      const singlePending: Array<{ messageId: string; index: number }> = [];
      for (let i = 0; i < processedArray.length; i += 1) {
        const processedMessage = processedArray[i];
        const messageId =
          processedMessageKeys[i] ??
          getMessageId(processedMessage.message, i);
        for (let index = 0; index < processedMessage.toolCalls.length; index += 1) {
          const currentToolCall = processedMessage.toolCalls[index];
          if (currentToolCall.status === "pending" || currentToolCall.status === "interrupted") {
            singlePending.push({ messageId, index });
          }
        }
      }
      if (singlePending.length === 1) {
        trackedLocations = singlePending;
      }
    }

    if (!trackedLocations || trackedLocations.length === 0) continue;

    let matchedLocation: { messageId: string; index: number } | undefined;
    for (let locationIndex = trackedLocations.length - 1; locationIndex >= 0; locationIndex -= 1) {
      const location = trackedLocations[locationIndex];
      const processedMessage = messageMap.get(location.messageId);
      const currentToolCall = processedMessage?.toolCalls[location.index];
      if (currentToolCall?.status === "pending" || currentToolCall?.status === "interrupted") {
        matchedLocation = location;
        break;
      }
    }
    if (!matchedLocation) {
      matchedLocation = trackedLocations[trackedLocations.length - 1];
    }

    const processedMsg = messageMap.get(matchedLocation.messageId);
    if (!processedMsg || !processedMsg.toolCalls[matchedLocation.index]) continue;

    const toolStatus = toolMessage.status;
    const isError =
      toolStatus === "error" ||
      toolStatus === "failed" ||
      toolMessage.is_error === true ||
      toolMessage.additional_kwargs?.is_error === true;

    processedMsg.toolCalls[matchedLocation.index] = {
      ...processedMsg.toolCalls[matchedLocation.index],
      status: isError ? "error" : "completed",
      result: extractMessageContent(message),
    };
  }

  // If stream is interrupted, pending tool calls should be shown as interrupted
  if (options.interrupted) {
    for (const processedMessage of processedArray) {
      processedMessage.toolCalls = processedMessage.toolCalls.map((toolCall) => {
        if (toolCall.status !== "pending") return toolCall;
        return {
          ...toolCall,
          status: "interrupted",
        };
      });
    }
  }

  return processedArray.map((data, index) => {
    const prevMessage = index > 0 ? processedArray[index - 1].message : null;
    return {
      ...data,
      showAvatar: data.message.type !== prevMessage?.type,
    };
  });
}

/**
 * Get all tool calls from processed messages (flat array)
 */
export function getAllToolCalls(processedMessages: ProcessedMessage[]): ToolCall[] {
  return processedMessages.flatMap(pm => pm.toolCalls);
}

/**
 * Get completed file operation tool calls
 */
export function getCompletedFileOperations(toolCalls: ToolCall[]): ToolCall[] {
  const fileOpTools = [
    "write_file",
    "edit_file",
    "file_edit",
    "create_file", 
    "create_text_file",
    "delete_file",
    "remove_file",
    "replace_in_file",
    "str_replace_editor",
    "directory_create",
    "file_write",
    "file_replace_content",
    "file_create",
    "file_delete",
    "create_directory",
    "mkdir",
  ];
  
  return toolCalls.filter(
    tc => tc.status === "completed" && fileOpTools.includes(tc.name)
  );
}

/**
 * Check if a tool call is a completed diagram operation (submit_operations).
 */
export function isDiagramOperationTool(tc: ToolCall): boolean {
  return tc.name === "submit_operations" && tc.status === "completed";
}
