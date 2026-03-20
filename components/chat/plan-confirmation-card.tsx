"use client"

import React, { useState, useCallback, useRef, useEffect } from "react"
import { Rocket } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import type { PlanConfirmationInterrupt } from "@/lib/types/agent-state"

interface PlanConfirmationCardProps {
  interrupt: PlanConfirmationInterrupt
  checkpointId: string
  onConfirm: (additionalConstraints: string | undefined, checkpointId: string) => void | Promise<void>
  className?: string
}

const MAX_FILES_SHOWN = 5

export function PlanConfirmationCard({ interrupt, checkpointId, onConfirm, className }: PlanConfirmationCardProps) {
  const [constraints, setConstraints] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isConfirmed, setIsConfirmed] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const agents = interrupt.agentsToRun || []
  const files = interrupt.filesToCreate || []
  const hasDefaults = (interrupt.supervisorDefaultsApplied || []).length > 0

  const handleConfirm = useCallback(async () => {
    if (isSubmitting) return
    setIsSubmitting(true)
    try {
      await onConfirm(constraints.trim() || undefined, checkpointId)
      setIsConfirmed(true)
    } finally {
      setIsSubmitting(false)
    }
  }, [isSubmitting, onConfirm, constraints, checkpointId])

  if (isConfirmed) {
    return (
      <Card className={cn("border border-green-700/40 bg-green-950/10 opacity-70 p-4", className)}>
        <div className="flex items-center gap-2 text-green-500 text-sm font-medium">
          <Rocket className="h-4 w-4" />
          Plan confirmed — building...
        </div>
      </Card>
    )
  }

  return (
    <Card className={cn("border border-border overflow-hidden shadow-sm", className)}>
      {/* Title */}
      <div className="px-4 py-3 border-b border-border bg-muted/20">
        <h3 className="font-semibold text-sm text-foreground">Here&apos;s the plan</h3>
      </div>

      {/* Context rows */}
      <div className="divide-y divide-border/50">
        {interrupt.techStack && (
          <div className="px-4 py-2.5 flex gap-3 text-sm">
            <span className="text-muted-foreground w-16 shrink-0 text-xs font-medium uppercase tracking-wide">Stack</span>
            <span className="text-foreground">{interrupt.techStack}</span>
          </div>
        )}
        {interrupt.scope && (
          <div className="px-4 py-2.5 flex gap-3 text-sm">
            <span className="text-muted-foreground w-16 shrink-0 text-xs font-medium uppercase tracking-wide">Scope</span>
            <span className="text-foreground">{interrupt.scope}</span>
          </div>
        )}
        {interrupt.nfr && interrupt.nfr !== "none" && (
          <div className="px-4 py-2.5 flex gap-3 text-sm">
            <span className="text-muted-foreground w-16 shrink-0 text-xs font-medium uppercase tracking-wide">Auth</span>
            <span className="text-foreground">{interrupt.nfr}</span>
          </div>
        )}
      </div>

      {/* Agent pipeline */}
      {agents.length > 0 && (
        <div className="px-4 py-2.5 border-t border-border/50">
          <div className="text-muted-foreground text-xs font-medium uppercase tracking-wide mb-2">Agents</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {agents.map((agent, idx) => (
              <React.Fragment key={idx}>
                <Badge variant="secondary" className="text-xs px-2 py-0.5">{agent}</Badge>
                {idx < agents.length - 1 && <span className="text-muted-foreground text-xs">→</span>}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {/* Files to create */}
      {files.length > 0 && (
        <div className="px-4 py-2.5 border-t border-border/50">
          <div className="text-muted-foreground text-xs font-medium uppercase tracking-wide mb-2">Files</div>
          <div className="space-y-0.5 text-sm font-mono text-foreground">
            {files.slice(0, MAX_FILES_SHOWN).map((f, idx) => (
              <div key={idx} className="text-xs">{f}</div>
            ))}
            {files.length > MAX_FILES_SHOWN && (
              <div className="text-xs text-muted-foreground">(+{files.length - MAX_FILES_SHOWN} more)</div>
            )}
          </div>
        </div>
      )}

      {/* Defaults note */}
      {hasDefaults && (
        <div className="px-4 py-2 border-t border-border/50">
          <p className="text-[11px] text-muted-foreground italic">
            I filled in some defaults — let me know if you&apos;d like to change anything.
          </p>
        </div>
      )}

      {/* Action area */}
      <div className="px-4 py-3 border-t border-border space-y-3">
        <div>
          <label className="text-xs text-muted-foreground block mb-1.5">
            Anything to add before I start?
          </label>
          <textarea
            ref={inputRef}
            value={constraints}
            onChange={(e) => setConstraints(e.target.value)}
            placeholder="Optional constraints..."
            rows={1}
            className="w-full px-3 py-2 text-sm rounded-md border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring resize-none"
            disabled={isSubmitting}
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement
              target.style.height = 'auto'
              target.style.height = `${target.scrollHeight}px`
            }}
          />
        </div>

        <Button
          onClick={handleConfirm}
          disabled={isSubmitting}
          className="w-full h-9 text-sm bg-indigo-600 hover:bg-indigo-500 text-white"
        >
          <Rocket className="h-4 w-4 mr-2" />
          {isSubmitting ? "Starting..." : "Start building"}
        </Button>
      </div>
    </Card>
  )
}
