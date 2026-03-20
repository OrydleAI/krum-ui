"use client"

import React, { useState, useCallback, useRef, useEffect } from "react"
import { Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { PreflightInterrupt } from "@/lib/types/agent-state"

interface PreflightChatProps {
  interrupt: PreflightInterrupt
  checkpointId: string
  onSubmit: (reply: string, checkpointId: string) => void | Promise<void>
  className?: string
}

export function PreflightChat({ interrupt, checkpointId, onSubmit, className }: PreflightChatProps) {
  const [reply, setReply] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleSubmit = useCallback(async () => {
    const trimmed = reply.trim()
    if (!trimmed || isSubmitting) return
    setIsSubmitting(true)
    try {
      await onSubmit(trimmed, checkpointId)
      setIsSubmitted(true)
    } finally {
      setIsSubmitting(false)
    }
  }, [reply, isSubmitting, onSubmit, checkpointId])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }, [handleSubmit])

  return (
    <div className={cn("space-y-3", className)}>
      {/* Krum's message — styled as an assistant chat bubble */}
      <div className="flex gap-3">
        <div className="flex-shrink-0 w-7 h-7 rounded-full bg-indigo-500/20 flex items-center justify-center text-indigo-400 text-xs font-bold">
          K
        </div>
        <div className="flex-1 bg-muted/30 border border-border rounded-lg rounded-tl-none px-4 py-3 text-sm text-foreground whitespace-pre-wrap">
          {interrupt.message}
        </div>
      </div>

      {/* Reply input — looks like a normal chat input */}
      {!isSubmitted ? (
        <div className="flex gap-2 pl-10">
          <input
            ref={inputRef}
            type="text"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Reply here, or type 'surprise me'..."
            className="flex-1 h-9 px-3 text-sm rounded-md border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            disabled={isSubmitting}
          />
          <Button
            onClick={handleSubmit}
            disabled={!reply.trim() || isSubmitting}
            size="sm"
            className="h-9 w-9 p-0 bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <div className="flex gap-3 pl-10">
          <div className="bg-primary/10 border border-primary/20 rounded-lg rounded-tr-none px-4 py-3 text-sm text-foreground">
            {reply}
          </div>
        </div>
      )}
    </div>
  )
}
