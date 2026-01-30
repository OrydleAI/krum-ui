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
  args?: any;
  input?: any;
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

/**
 * Extract tool calls from an AI message, handling all possible formats:
 * - message.tool_calls (LangChain format)
 * - message.additional_kwargs.tool_calls (OpenAI format)
 * - message.content array with tool_use blocks (Anthropic format)
 * - message.invalid_tool_calls (malformed tool calls)
 */
export function extractToolCallsFromMessage(message: Message): ToolCall[] {
  if (message.type !== "ai") {
    return [];
  }

  const toolCalls: ToolCall[] = [];
  const aiMessage = message as any;

  // 1. Check additional_kwargs.tool_calls (OpenAI format)
  if (
    aiMessage.additional_kwargs?.tool_calls &&
    Array.isArray(aiMessage.additional_kwargs.tool_calls)
  ) {
    for (const tc of aiMessage.additional_kwargs.tool_calls) {
      const toolCall = parseRawToolCall(tc);
      if (toolCall) {
        toolCalls.push(toolCall);
      }
    }
  }
  // 2. Check message.tool_calls (LangChain format)
  else if (aiMessage.tool_calls && Array.isArray(aiMessage.tool_calls)) {
    for (const tc of aiMessage.tool_calls) {
      // Filter out empty tool calls
      if (tc.name === "" || !tc.name) continue;
      const toolCall = parseRawToolCall(tc);
      if (toolCall) {
        toolCalls.push(toolCall);
      }
    }
  }
  // 3. Check content array for tool_use blocks (Anthropic format)
  else if (Array.isArray(aiMessage.content)) {
    const toolUseBlocks = aiMessage.content.filter(
      (block: any) => block.type === "tool_use"
    );
    for (const tc of toolUseBlocks) {
      const toolCall = parseRawToolCall(tc);
      if (toolCall) {
        toolCalls.push(toolCall);
      }
    }
  }

  // 4. Handle invalid_tool_calls (malformed tool calls) - mark as error
  if (aiMessage.invalid_tool_calls && Array.isArray(aiMessage.invalid_tool_calls)) {
    for (const itc of aiMessage.invalid_tool_calls as InvalidToolCall[]) {
      toolCalls.push({
        id: itc.id || `invalid-${Math.random().toString(36).substring(7)}`,
        name: itc.name || "invalid_tool_call",
        args: itc.args ? parseArgs(itc.args) : {},
        status: "error",
        result: itc.error || "Invalid tool call",
      });
    }
  }

  return toolCalls;
}

/**
 * Parse a raw tool call from any format into a standardized ToolCall
 */
function parseRawToolCall(raw: RawToolCall): ToolCall | null {
  const name = raw.function?.name || raw.name || raw.type;
  if (!name) return null;

  const rawArgs = raw.function?.arguments || raw.args || raw.input || {};
  const args = parseArgs(rawArgs);

  return {
    id: raw.id || `tool-${Math.random().toString(36).substring(7)}`,
    name,
    args,
    status: "pending",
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
export function processMessagesWithToolCalls(messages: Message[]): ProcessedMessage[] {
  const messageMap = new Map<string, ProcessedMessage>();
  const toolCallMap = new Map<string, { messageId: string; index: number }>();

  // First pass: Process all messages and extract tool calls
  for (const message of messages) {
    if (message.type === "ai") {
      const toolCalls = extractToolCallsFromMessage(message);
      
      // Track tool call locations for matching
      toolCalls.forEach((tc, index) => {
        toolCallMap.set(tc.id, { messageId: message.id!, index });
      });

      messageMap.set(message.id!, {
        message,
        toolCalls,
      });
    } else if (message.type === "tool") {
      // Match tool message to its corresponding tool call
      const toolMessage = message as any;
      const toolCallId = toolMessage.tool_call_id;
      
      if (toolCallId && toolCallMap.has(toolCallId)) {
        const { messageId, index } = toolCallMap.get(toolCallId)!;
        const processedMsg = messageMap.get(messageId);
        
        if (processedMsg && processedMsg.toolCalls[index]) {
          // Determine status from tool message
          const toolStatus = toolMessage.status;
          const isError = toolStatus === "error" || 
                         (typeof toolMessage.content === "string" && 
                          toolMessage.content.toLowerCase().includes("error"));
          
          processedMsg.toolCalls[index] = {
            ...processedMsg.toolCalls[index],
            status: isError ? "error" : "completed",
            result: extractMessageContent(message),
          };
        }
      }
    } else if (message.type === "human") {
      messageMap.set(message.id!, {
        message,
        toolCalls: [],
      });
    }
  }

  // Convert to array and add showAvatar flags
  const processedArray = Array.from(messageMap.values());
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
    "create_file", 
    "delete_file",
    "directory_create",
    "file_write",
    "file_create",
    "file_delete",
    "file_read",
    "directory_list",
  ];
  
  return toolCalls.filter(
    tc => tc.status === "completed" && fileOpTools.includes(tc.name)
  );
}
