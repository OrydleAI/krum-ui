import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import type { Message } from "@langchain/langgraph-sdk"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Extract string content from LangGraph Message content
 * Handles both string and array content types
 * Copied exactly from Deep Agents UI
 */
export function extractStringFromMessageContent(message: Message): string {
  console.log('🧩 extractStringFromMessageContent called with:', {
    messageId: message.id,
    messageType: message.type,
    contentType: typeof message.content,
    isArray: Array.isArray(message.content),
    contentPreview: typeof message.content === 'string' 
      ? message.content.substring(0, 100) + '...'
      : Array.isArray(message.content) 
        ? `Array with ${message.content.length} items: ${JSON.stringify(message.content).substring(0, 100)}...`
        : message.content,
  });

  const result = typeof message.content === "string"
    ? message.content
    : Array.isArray(message.content)
      ? message.content
          .filter((c: any) => c.type === "text" || typeof c === "string")
          .map((c: any) => (typeof c === "string" ? c : c.text || ""))
          .join("")
      : "";

  console.log('🧩 extractStringFromMessageContent result:', {
    messageId: message.id,
    resultLength: result.length,
    resultPreview: result.substring(0, 200) + (result.length > 200 ? '...' : ''),
  });

  return result;
}
