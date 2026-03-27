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
  if (typeof message.content === "string") {
    // Handle Python-serialized content blocks (single-quoted repr)
    // e.g. "[{'type': 'text', 'text': 'Hello...'}]"
    const s = message.content.trim()
    if (s.startsWith("[{") && s.endsWith("}]")) {
      try {
        // Try JSON first (double quotes)
        const parsed = JSON.parse(s)
        if (Array.isArray(parsed)) {
          return parsed
            .filter((c: any) => c.type === "text" || typeof c === "string")
            .map((c: any) => (typeof c === "string" ? c : c.text || ""))
            .join("")
        }
      } catch {
        // Try fixing Python repr (single quotes → double quotes, but preserve apostrophes in text)
        try {
          const fixed = s.replace(/'/g, '"').replace(/"s\b/g, "'s")
          const parsed = JSON.parse(fixed)
          if (Array.isArray(parsed)) {
            return parsed
              .filter((c: any) => c.type === "text" || typeof c === "string")
              .map((c: any) => (typeof c === "string" ? c : c.text || ""))
              .join("")
          }
        } catch {
          // Fall through to return as-is
        }
      }
    }
    return message.content
  }
  return Array.isArray(message.content)
    ? message.content
        .filter((c: any) => c.type === "text" || typeof c === "string")
        .map((c: any) => (typeof c === "string" ? c : c.text || ""))
        .join("")
    : "";
}
