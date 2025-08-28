"use client"

import { motion } from "framer-motion"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Copy, AlertCircle } from "lucide-react"
import { formatDistanceToNow } from "date-fns"

interface Message {
  id: string
  content: string
  sender: "user" | "analyst" | "pm" | "ux-expert" | "architect" | "system"
  timestamp: Date
  type?: "message" | "notification"
}

interface ChatMessagesProps {
  messages: Message[]
}

const agentConfig = {
  analyst: { name: "Analyst", initials: "A", color: "bg-blue-500" },
  pm: { name: "Product Manager", initials: "PM", color: "bg-green-500" },
  "ux-expert": { name: "UX Expert", initials: "UX", color: "bg-pink-500" },
  architect: { name: "Architect", initials: "AR", color: "bg-purple-500" },
}

export function ChatMessages({ messages }: ChatMessagesProps) {
  const copyMessage = (content: string) => {
    navigator.clipboard.writeText(content)
  }

  return (
    <>
      {messages.map((message, index) => {
        const isUser = message.sender === "user"
        const isSystem = message.sender === "system"
        const agent = !isUser && !isSystem ? agentConfig[message.sender as keyof typeof agentConfig] : null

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
              <p className="text-sm text-yellow-700 mt-1">{message.content}</p>
            </motion.div>
          )
        }

        return (
          <motion.div
            key={message.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
            className={`flex gap-3 group ${isUser ? "flex-row-reverse" : ""}`}
          >
            {/* Avatar */}
            {!isUser && (
              <Avatar className="h-8 w-8 flex-shrink-0">
                <AvatarFallback className={`text-white text-xs ${agent?.color}`}>{agent?.initials}</AvatarFallback>
              </Avatar>
            )}

            {/* Message Content */}
            <div className={`flex flex-col ${isUser ? "items-end" : "items-start"} max-w-[70%]`}>
              {/* Sender Name & Timestamp */}
              <div className={`flex items-center gap-2 mb-1 ${isUser ? "flex-row-reverse" : ""}`}>
                <span className="text-xs font-medium text-muted-foreground">{isUser ? "You" : agent?.name}</span>
                <span className="text-xs text-muted-foreground">
                  {formatDistanceToNow(message.timestamp, { addSuffix: true })}
                </span>
              </div>

              {/* Message Bubble */}
              <div
                className={`relative px-4 py-2 rounded-2xl ${
                  isUser
                    ? "bg-primary text-primary-foreground rounded-tr-sm"
                    : "bg-muted text-muted-foreground rounded-tl-sm"
                }`}
              >
                <p className="text-sm whitespace-pre-wrap">{message.content}</p>

                {/* Copy Button */}
                <Button
                  variant="ghost"
                  size="sm"
                  className="absolute -top-8 right-0 opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6 p-0"
                  onClick={() => copyMessage(message.content)}
                >
                  <Copy className="h-3 w-3" />
                </Button>
              </div>
            </div>
          </motion.div>
        )
      })}
    </>
  )
}
