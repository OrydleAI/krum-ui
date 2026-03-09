"use client"

import { useEffect } from "react"
import { Button } from "@/components/ui/button"

export default function DevError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error("Dev page error:", error)
  }, [error])

  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="max-w-lg w-full space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-destructive">Dev Error</h2>
          <pre className="text-sm bg-muted p-4 rounded-lg overflow-auto max-h-64 whitespace-pre-wrap">
            {error.message}
            {error.stack && `\n\n${error.stack}`}
          </pre>
        </div>
        <Button onClick={reset}>Retry</Button>
      </div>
    </div>
  )
}
