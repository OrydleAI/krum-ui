"use client"

import React from "react"
import { RotateCcw, WifiOff } from "lucide-react"
import { Button } from "@/components/ui/button"

/* ── Full-page connection error overlay ─────────────────────────── */

interface ChatConnectionErrorProps {
  error: string
  onRetry: () => void
  isRetrying: boolean
}

export const ChatConnectionError = React.memo<ChatConnectionErrorProps>(
  function ChatConnectionError({ error, onRetry, isRetrying }) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center space-y-4">
          <div className="text-lg font-medium">Connection Issue</div>
          <div className="text-red-500 text-sm">{error}</div>
          <Button onClick={onRetry} disabled={isRetrying}>
            <RotateCcw className={`w-4 h-4 mr-2 ${isRetrying ? 'animate-spin' : ''}`} />
            {isRetrying ? 'Retrying...' : 'Retry Connection'}
          </Button>
        </div>
      </div>
    )
  }
)

/* ── Inline error banner (shown inside message area) ────────────── */

interface ChatInlineErrorProps {
  chatError: string | null
  authError?: string | null
  hasMessages: boolean
  onRetry: () => void
  isRetrying: boolean
}

export const ChatInlineError = React.memo<ChatInlineErrorProps>(
  function ChatInlineError({ chatError, authError, hasMessages, onRetry, isRetrying }) {
    if (!chatError && !(authError && hasMessages)) return null

    return (
      <div className="bg-red-50 border border-red-200 p-3 rounded-lg">
        <div className="flex items-center justify-between">
          <div className="text-red-700 text-sm">{chatError || authError}</div>
          <Button variant="ghost" size="sm" onClick={onRetry} disabled={isRetrying}>
            <RotateCcw className={`h-3 w-3 mr-1 ${isRetrying ? 'animate-spin' : ''}`} />
            {isRetrying ? 'Retrying...' : 'Retry'}
          </Button>
        </div>
      </div>
    )
  }
)

/* ── Initial dispatch failed banner ─────────────────────────────── */

interface ChatInitialDispatchErrorProps {
  visible: boolean
  error: string | null
  onRetry: () => void
}

export const ChatInitialDispatchError = React.memo<ChatInitialDispatchErrorProps>(
  function ChatInitialDispatchError({ visible, error, onRetry }) {
    if (!visible) return null

    return (
      <div className="bg-card border border-border p-3 rounded-lg">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-foreground">
              Initial message was not confirmed
            </div>
            <div className="text-sm text-muted-foreground">
              {error ?? "Retry to send the first message for this thread."}
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        </div>
      </div>
    )
  }
)

/* ── Offline / network-lost banner ──────────────────────────────── */

interface ChatOfflineBannerProps {
  isOffline: boolean
  staleTimeRemaining: number | null
  onRetry: () => void
  isRetrying: boolean
}

export const ChatOfflineBanner = React.memo<ChatOfflineBannerProps>(
  function ChatOfflineBanner({ isOffline, staleTimeRemaining, onRetry, isRetrying }) {
    if (!isOffline) return null

    const minutes = staleTimeRemaining != null ? Math.floor(staleTimeRemaining / 60) : null
    const seconds = staleTimeRemaining != null ? staleTimeRemaining % 60 : null

    return (
      <div className="bg-yellow-50 dark:bg-yellow-950 border border-yellow-300 dark:border-yellow-700 p-3 rounded-lg">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 text-yellow-600 dark:text-yellow-400 shrink-0" />
            <div>
              <div className="text-sm font-medium text-yellow-800 dark:text-yellow-200">
                Connection lost
              </div>
              <div className="text-xs text-yellow-600 dark:text-yellow-400">
                {staleTimeRemaining != null
                  ? `Stream will time out in ${minutes}:${String(seconds).padStart(2, "0")}`
                  : "Waiting for network\u2026 will auto-reconnect when restored."}
              </div>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={onRetry} disabled={isRetrying}>
            <RotateCcw className={`h-3 w-3 mr-1 ${isRetrying ? "animate-spin" : ""}`} />
            {isRetrying ? "Retrying\u2026" : "Retry"}
          </Button>
        </div>
      </div>
    )
  }
)
