"use client"

import { motion } from "framer-motion"
import { Copy, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AgentAvatar } from "./agent-avatar"
import { formatDistanceToNow } from "date-fns"
import { cn } from "@/lib/utils"

type MessageSender = "user" | "analyst" | "pm" | "architect" | "sm" | "system"
type MessageType = "message" | "notification"

interface ChatMessageProps {
  message: {
    id: string
    content: string
    sender: MessageSender
    timestamp: Date
    type?: MessageType
  }
  index?: number
  onCopy?: (content: string) => void
  className?: string
}

export function ChatMessage({ message, index = 0, onCopy, className }: ChatMessageProps) {
  const isUser = message.sender === "user"
  const isSystem = message.sender === "system"
  const isAgent = !isUser && !isSystem

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content)
    onCopy?.(message.content)
  }

  if (isSystem) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: index * 0.1 }}
        className={cn("bg-yellow-50 border-l-4 border-yellow-400 p-4 rounded-r-lg", className)}
      >
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-yellow-600" />
          <span className="text-sm text-yellow-800 font-medium">System Notification</span>
        </div>
        <p className="text-sm text-yellow-700 mt-1">{message.content}</p>
      </motion.div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.1 }}
      className={cn("flex gap-3 group", isUser && "flex-row-reverse", className)}
    >
      {/* Avatar */}
      {isAgent && (
        <AgentAvatar agent={message.sender as "analyst" | "pm" | "architect" | "sm"} size="md" showOnlineStatus />
      )}

      {/* Message Content */}
      <div className={cn("flex flex-col max-w-[70%]", isUser ? "items-end" : "items-start")}>
        {/* Sender Name & Timestamp */}
        <div className={cn("flex items-center gap-2 mb-1", isUser && "flex-row-reverse")}>
          <span className="text-xs font-medium text-muted-foreground">
            {isUser
              ? "You"
              : message.sender === "analyst"
                ? "Analyst"
                : message.sender === "pm"
                  ? "Product Manager"
                  : message.sender === "architect"
                    ? "Architect"
                    : "Scrum Master"}
          </span>
          <span className="text-xs text-muted-foreground">
            {formatDistanceToNow(message.timestamp, { addSuffix: true })}
          </span>
        </div>

        {/* Message Bubble */}
        <div
          className={cn(
            "relative px-4 py-2 rounded-2xl",
            isUser
              ? "bg-primary text-primary-foreground rounded-tr-sm"
              : "bg-muted text-muted-foreground rounded-tl-sm",
          )}
        >
          <p className="text-sm whitespace-pre-wrap">{message.content}</p>

          {/* Copy Button */}
          <Button
            variant="ghost"
            size="sm"
            className="absolute -top-8 right-0 opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6 p-0"
            onClick={handleCopy}
          >
            <Copy className="h-3 w-3" />
          </Button>
        </div>
      </div>
    </motion.div>
  )
}
