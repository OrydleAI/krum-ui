"use client"

import React, { FormEvent, useEffect, useState } from "react"
import { Send, PauseCircle, RotateCcw, ListOrdered, Scissors, X } from "lucide-react"
import { Button } from "@/components/ui/button"

interface ChatInputBarProps {
  input: string
  isLoading: boolean
  isRuntimeDisabled: boolean
  threadId: string | null
  isStopped: boolean
  queuedMessages: Array<{ id: string; content: string }>
  onRemoveQueuedMessage: (id: string) => void
  onInputChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void
  onSubmit: (e: FormEvent) => void
  onSendWithStrategy: (message: string, strategy: "interrupt" | "enqueue") => void
  onStopStream: () => void
  onResumeWorkflow: () => void
}

export const ChatInputBar = React.forwardRef<HTMLTextAreaElement, ChatInputBarProps>(
  function ChatInputBar(
    {
      input,
      isLoading,
      isRuntimeDisabled,
      threadId,
      isStopped,
      queuedMessages,
      onRemoveQueuedMessage,
      onInputChange,
      onSubmit,
      onSendWithStrategy,
      onStopStream,
      onResumeWorkflow,
    },
    ref
  ) {
    const [showStrategyPrompt, setShowStrategyPrompt] = useState(false);
    const [pendingMessage, setPendingMessage] = useState("");

    // Dismiss prompt when the run ends
    useEffect(() => {
      if (!isLoading) {
        setShowStrategyPrompt(false);
        setPendingMessage("");
      }
    }, [isLoading]);

    const handleSendAttempt = (e?: FormEvent): void => {
      e?.preventDefault();
      const text = input.trim();
      if (!text || isRuntimeDisabled || !threadId) return;

      if (isLoading) {
        setPendingMessage(text);
        setShowStrategyPrompt(true);
      } else {
        onSubmit(e ?? { preventDefault: () => {} } as FormEvent);
      }
    };

    const handleStrategyChoice = (strategy: "interrupt" | "enqueue"): void => {
      setShowStrategyPrompt(false);
      if (pendingMessage) {
        onSendWithStrategy(pendingMessage, strategy);
        setPendingMessage("");
      }
    };

    const handleDismiss = (): void => {
      setShowStrategyPrompt(false);
      setPendingMessage("");
    };

    return (
      <div className="border-t border-border bg-panel">
        {isStopped && !isLoading && (
          <div className="px-4 py-3 border-b border-border bg-muted/40">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-sm text-foreground">
                <PauseCircle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium">Workflow paused.</div>
                  <div className="text-muted-foreground">Send a new message or resume to continue.</div>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={onResumeWorkflow}
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                Resume
              </Button>
            </div>
          </div>
        )}

        {/* Queued messages */}
        {queuedMessages.length > 0 && (
          <div className="px-4 py-2 border-b border-border bg-muted/20">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">
              Queued ({queuedMessages.length})
            </div>
            {queuedMessages.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-2 py-1">
                <span className="text-xs text-foreground truncate flex-1">{entry.content}</span>
                <button
                  type="button"
                  onClick={() => onRemoveQueuedMessage(entry.id)}
                  className="text-muted-foreground hover:text-destructive shrink-0 p-0.5"
                  title="Remove from queue"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Strategy prompt — no warnings, just pick */}
        {showStrategyPrompt && (
          <div className="px-4 py-3 border-b border-border bg-muted/40">
            <div className="text-sm font-medium text-foreground mb-2">
              Agent is running. How should this message be handled?
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => handleStrategyChoice("enqueue")}>
                <ListOrdered className="h-3.5 w-3.5 mr-1.5" />
                Queue After
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleStrategyChoice("interrupt")}>
                <Scissors className="h-3.5 w-3.5 mr-1.5" />
                Interrupt & Send
              </Button>
              <Button variant="ghost" size="sm" onClick={handleDismiss}>
                <X className="h-3.5 w-3.5 mr-1.5" />
                Cancel
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={handleSendAttempt} className="flex gap-2 p-3 items-center">
          <div className="flex-1 relative">
            <textarea
              ref={ref}
              rows={1}
              value={input}
              onChange={onInputChange}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSendAttempt();
                }
              }}
              placeholder="Type your message..."
              disabled={isRuntimeDisabled || !threadId}
              className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary resize-none overflow-hidden leading-5 transition-colors"
              style={{ minHeight: "36px", maxHeight: "200px", overflowY: "auto" }}
            />
          </div>

          {isLoading ? (
            <div className="flex gap-1">
              {input.trim() && (
                <Button type="submit" size="icon" variant="default" title="Send message">
                  <Send className="h-4 w-4" />
                </Button>
              )}
              <Button
                type="button"
                size="icon"
                variant="destructive"
                onClick={onStopStream}
                disabled={isStopped}
                title="Stop agent"
              >
                <PauseCircle className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <Button
              type="submit"
              size="icon"
              disabled={!input.trim() || isRuntimeDisabled || !threadId}
            >
              <Send className="h-4 w-4" />
            </Button>
          )}
        </form>
      </div>
    )
  }
)
