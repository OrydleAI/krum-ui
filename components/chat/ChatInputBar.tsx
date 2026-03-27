"use client"

import React, { FormEvent } from "react"
import { Send, Plus, Zap, PauseCircle, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"

interface ChatInputBarProps {
  input: string
  isLoading: boolean
  isRuntimeDisabled: boolean
  threadId: string | null
  isStopped: boolean
  /** Dynamic hint shown when an artifact review is active */
  reviewHint?: string | null
  onInputChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void
  onSubmit: (e: FormEvent) => void
  onStopStream: () => void
  onResumeWorkflow: () => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
}

export const ChatInputBar = React.forwardRef<HTMLTextAreaElement, ChatInputBarProps>(
  function ChatInputBar(
    {
      input,
      isLoading,
      isRuntimeDisabled,
      threadId,
      isStopped,
      reviewHint,
      onInputChange,
      onSubmit,
      onStopStream,
      onResumeWorkflow,
      onKeyDown,
    },
    ref
  ) {
    return (
      <div className="border-t border-border bg-panel">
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

        <form onSubmit={onSubmit} className="flex gap-2 p-3 items-end">
          {/* Input Field */}
          <div className="flex-1 relative">
            <textarea
              ref={ref}
              rows={1}
              value={input}
              onChange={onInputChange}
              onKeyDown={onKeyDown}
              placeholder={
                isRuntimeDisabled
                  ? "Agent runtime disabled in this environment"
                  : !threadId
                    ? "Select or create a thread to start chatting"
                    : reviewHint
                      ? reviewHint
                      : isLoading
                        ? "Agent is responding..."
                        : "Type your message..."
              }
              disabled={isLoading || isRuntimeDisabled || !threadId}
              className="w-full bg-background border border-border rounded-md px-3 py-2 pr-20 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary resize-none overflow-hidden leading-5 transition-colors"
              style={{ minHeight: "36px", maxHeight: "200px", overflowY: "auto" }}
            />
            <div className="absolute right-2 bottom-1.5 flex gap-1">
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
              className="min-w-[90px] self-end"
            >
              <PauseCircle className="h-4 w-4 mr-2" />
              {isStopped ? "Stopping..." : "Stop"}
            </Button>
          ) : (
            <Button
              type="submit"
              size="default"
              disabled={!input.trim() || isRuntimeDisabled || !threadId}
              className="self-end"
            >
              <Send className="h-4 w-4" />
            </Button>
          )}
        </form>
      </div>
    )
  }
)
