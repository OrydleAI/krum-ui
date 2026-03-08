"use client"

import { useEffect } from "react"
import { Button } from "@/components/ui/button"

export default function ChatError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("Chat error:", error)
  }, [error])

  const isDev = process.env.NODE_ENV === "development"

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="max-w-md w-full text-center space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-foreground">Chat error</h2>
          <p className="text-muted-foreground">
            {isDev
              ? error.message
              : "Something went wrong loading the chat. Your threads are safe."}
          </p>
        </div>
        <Button onClick={reset}>Retry</Button>
      </div>
    </div>
  )
}
