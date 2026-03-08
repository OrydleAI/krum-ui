"use client"

import React, { FormEvent } from "react"
import { Send, Plus, Zap, PauseCircle, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

interface ChatInputBarProps {
  input: string
  isLoading: boolean
  isRuntimeDisabled: boolean
  threadId: string | null
  isStopped: boolean
  onInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  onSubmit: (e: FormEvent) => void
  onStopStream: () => void
  onResumeWorkflow: () => void
}

export const ChatInputBar = React.memo<ChatInputBarProps>(function ChatInputBar({
  input,
  isLoading,
  isRuntimeDisabled,
  threadId,
  isStopped,
  onInputChange,
  onSubmit,
  onStopStream,
  onResumeWorkflow,
}) {
  return (
    <div className="border-t border-border bg-card">
      {isStopped && !isLoading && (
        <div className="px-4 py-3 border-b border-border bg-muted/40">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-foreground">
              <PauseCircle className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium">Workflow paused.</span>
              <span className="text-muted-foreground">
                Resume to continue from the last checkpoint.
              </span>
            </div>
            <Button onClick={onResumeWorkflow} variant="outline" size="sm">
              <RotateCcw className="h-4 w-4 mr-2" />
              Resume
            </Button>
          </div>
        </div>
      )}

      <form onSubmit={onSubmit} className="flex gap-2 p-4">
        {/* Input Field */}
        <div className="flex-1 relative">
          <Input
            value={input}
            onChange={onInputChange}
            placeholder={
              isRuntimeDisabled
                ? "Agent runtime disabled in this environment"
                : !threadId
                  ? "Select or create a thread to start chatting"
                  : isLoading
                    ? "Agent is responding..."
                    : "Type your message..."
            }
            className="pr-20"
            disabled={isLoading || isRuntimeDisabled || !threadId}
          />
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={isRuntimeDisabled}
            >
              <Plus className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={isRuntimeDisabled}
            >
              <Zap className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Stop/Send Button */}
        {isLoading ? (
          <Button
            type="button"
            size="default"
            variant="destructive"
            onClick={onStopStream}
            disabled={isStopped}
            className="min-w-[90px]"
          >
            <PauseCircle className="h-4 w-4 mr-2" />
            {isStopped ? "Stopping..." : "Stop"}
          </Button>
        ) : (
          <Button
            type="submit"
            size="default"
            disabled={!input.trim() || isRuntimeDisabled || !threadId}
          >
            <Send className="h-4 w-4" />
          </Button>
        )}
      </form>
    </div>
  )
})
