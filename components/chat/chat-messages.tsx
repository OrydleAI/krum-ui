"use client"

import { motion } from "framer-motion"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Copy, AlertCircle, User, Bot } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import type { ToolCall } from "@/lib/types/agent-state"
import { Message } from "@langchain/langgraph-sdk"
import { extractStringFromMessageContent } from "@/lib/utils"
import { MarkdownContent } from "./markdown-content"

interface ProcessedMessage {
  message: Message
  toolCalls: ToolCall[]
  showAvatar: boolean
}

interface ChatMessagesProps {
  messages: ProcessedMessage[]
  currentAgent: string
}

const agentConfig = {
  analyst: { name: "Analyst", initials: "A", color: "bg-blue-500" },
  pm: { name: "Product Manager", initials: "PM", color: "bg-green-500" },
  "ux-expert": { name: "UX Expert", initials: "UX", color: "bg-pink-500" },
  architect: { name: "Architect", initials: "AR", color: "bg-purple-500" },
}

export function ChatMessages({ messages, currentAgent }: ChatMessagesProps) {
  const copyMessage = (content: string) => {
    navigator.clipboard.writeText(content)
  }

  return (
    <>
      {messages.map((data, index) => {
        const { message, toolCalls, showAvatar } = data
        const isUser = message.type === "human"
        const isSystem = message.type === "system"
        
        // Extract content exactly like Deep Agents does
        const messageContent = extractStringFromMessageContent(message)
        const hasContent = messageContent && messageContent.trim() !== ""
        const hasToolCalls = toolCalls && toolCalls.length > 0
        
        // If no meaningful content and no tool calls, don't render anything (like Deep Agents)
        if (!hasContent && !hasToolCalls && !isSystem) {
          return null
        }

        if (isSystem) {
          return (
            <motion.div
              key={message.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1 }}
              className="bg-yellow-50 border-l-4 border-yellow-400 p-4 rounded-r-lg"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-yellow-600" />
                <span className="text-sm text-yellow-800 font-medium">System Notification</span>
              </div>
              <p className="text-sm text-yellow-700 mt-1">{messageContent}</p>
            </motion.div>
          )
        }

        const agent = !isUser && !isSystem ? agentConfig[currentAgent as keyof typeof agentConfig] : null

        return (
          <motion.div
            key={message.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
            className={`flex gap-3 group ${isUser ? "flex-row-reverse" : ""}`}
          >
            {/* Avatar - Match Deep Agents pattern */}
            <div className={`flex-shrink-0 ${!showAvatar ? "invisible" : ""}`}>
              {isUser ? (
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                    <User className="h-4 w-4" />
                  </AvatarFallback>
                </Avatar>
              ) : (
                <Avatar className="h-8 w-8">
                  <AvatarFallback className={`text-white text-xs ${agent?.color || "bg-gray-500"}`}>
                    {agent?.initials || <Bot className="h-4 w-4" />}
                  </AvatarFallback>
                </Avatar>
              )}
            </div>

            {/* Message Content */}
            <div className={`flex flex-col ${isUser ? "items-end" : "items-start"} max-w-[70%]`}>
              {/* Message Bubble - Only show if there's actual content (Deep Agents pattern) */}
              {hasContent && (
                <div
                  className={`relative px-4 py-2 rounded-2xl ${
                    isUser
                      ? "bg-primary text-primary-foreground rounded-tr-sm"
                      : "bg-muted text-muted-foreground rounded-tl-sm"
                  }`}
                >
                  <div className="text-sm whitespace-pre-wrap">
                    {isUser ? (
                      messageContent
                    ) : (
                      <MarkdownContent content={messageContent} />
                    )}
                  </div>

                  {/* Copy Button */}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="absolute -top-8 right-0 opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6 p-0"
                    onClick={() => copyMessage(messageContent)}
                  >
                    <Copy className="h-3 w-3" />
                  </Button>
                </div>
              )}

              {/* Tool Calls Display - Exactly like Deep Agents */}
              {hasToolCalls && (
                <div className="mt-2 space-y-2 w-full">
                  {toolCalls.map((toolCall) => {
                    // Skip "task" tool calls for sub-agents (Deep Agents pattern)
                    if (toolCall.name === "task") return null
                    
                    return (
                      <div
                        key={toolCall.id}
                        className={`px-3 py-2 rounded-lg border text-xs ${
                          toolCall.status === "completed"
                            ? "bg-green-50 border-green-200 text-green-800"
                            : toolCall.status === "error"
                            ? "bg-red-50 border-red-200 text-red-800"
                            : "bg-blue-50 border-blue-200 text-blue-800"
                        }`}
                      >
                        <div className="font-medium mb-1">
                          🛠️ {toolCall.name}
                          <span className={`ml-2 px-1.5 py-0.5 rounded text-xs ${
                            toolCall.status === "completed" 
                              ? "bg-green-100 text-green-800"
                              : toolCall.status === "error"
                              ? "bg-red-100 text-red-800"
                              : "bg-blue-100 text-blue-800"
                          }`}>
                            {toolCall.status}
                          </span>
                        </div>
                        {toolCall.args && (
                          <div className="text-xs text-muted-foreground mb-1">
                            Args: {JSON.stringify(toolCall.args, null, 2)}
                          </div>
                        )}
                        {toolCall.result && (
                          <div className="text-xs mt-1">
                            <strong>Result:</strong> {toolCall.result}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )
      })}
    </>
  )
}
