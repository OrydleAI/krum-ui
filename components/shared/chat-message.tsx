"use client"

import { motion } from "framer-motion"
import { Copy, AlertCircle, User } from "lucide-react"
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
        className={cn("bg-[#1a1500] border-l-4 border-[#d97706] p-4 rounded-r-sm", className)}
      >
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-[#f59e0b]" />
          <span className="text-xs text-[#fbbf24] font-medium font-mono">System Notification</span>
        </div>
        <p className="text-xs text-[#d4a017] mt-1">{message.content}</p>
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
      {isUser && (
        <User className="h-5 w-5 text-muted-foreground mt-1 shrink-0" />
      )}

      {/* Message Content */}
      <div className={cn("flex flex-col max-w-[70%]", isUser ? "items-end" : "items-start")}>
        {/* Sender Name & Timestamp */}
        <div className={cn("flex items-center gap-2 mb-1", isUser && "flex-row-reverse")}>
          <span className="text-xs font-medium text-muted-foreground font-mono">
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
          <span className="text-xs text-muted-foreground font-mono">
            {formatDistanceToNow(message.timestamp, { addSuffix: true })}
          </span>
        </div>

        {/* Message Bubble */}
        <div
          className={cn(
            "relative px-4 py-2 rounded-xl",
            isUser
              ? "bg-[#333333] text-foreground rounded-tr-sm"
              : "bg-[#262626] text-foreground rounded-tl-sm",
          )}
        >
          <p className="text-xs whitespace-pre-wrap">{message.content}</p>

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
