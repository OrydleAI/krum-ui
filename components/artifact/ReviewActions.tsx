"use client"

import React, { useState, useMemo, useCallback } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { triggerLabel, findOptionLabel, deriveActions } from "@/lib/utils/artifact-utils"
import type { MCQClarificationInterrupt } from "@/lib/types/agent-state"
import type { ArtifactDecision } from "@/lib/stores/artifact-panel-store"

/* ── Types ──────────────────────────────────────────────────────── */

interface ReviewActionsProps {
  interrupt: MCQClarificationInterrupt
  onSubmit: (decision: ArtifactDecision, comment: string) => void
  isSubmitting: boolean
}

/* ── Helpers ────────────────────────────────────────────────────── */

const DECISION_VARIANTS: Record<ArtifactDecision, "default" | "destructive" | "outline"> = {
  approve: "default",
  request_changes: "outline",
  reject: "destructive",
}

const DECISION_ACTIVE_STYLES: Record<ArtifactDecision, string> = {
  approve: "bg-green-600 hover:bg-green-700 text-white",
  request_changes: "border-yellow-500 text-yellow-500",
  reject: "bg-red-600 hover:bg-red-700 text-white",
}

/* ── Component ──────────────────────────────────────────────────── */

export function ReviewActions({
  interrupt,
  onSubmit,
  isSubmitting,
}: ReviewActionsProps) {
  const [decision, setDecision] = useState<ArtifactDecision | null>(null)
  const [comment, setComment] = useState("")
  const [showValidation, setShowValidation] = useState(false)

  const actions = deriveActions(interrupt)

  const labels = useMemo(() =>
    Object.fromEntries(actions.map(d => [d, findOptionLabel(d, interrupt.questions)])) as Record<ArtifactDecision, string>,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [interrupt],
  )

  const placeholder = interrupt.message?.trim() || `${triggerLabel(interrupt.trigger).toLowerCase()} comment...`
  const validationMessage = `A comment is required when requesting changes to a ${triggerLabel(interrupt.trigger).toLowerCase()}.`

  const needsComment = decision === "request_changes"
  const hasComment = comment.trim().length > 0
  const canSubmit = decision !== null && !isSubmitting && (!needsComment || hasComment)

  const handleSubmit = useCallback(() => {
    if (!decision) return
    if (needsComment && !hasComment) {
      setShowValidation(true)
      return
    }
    onSubmit(decision, comment.trim())
  }, [decision, needsComment, hasComment, comment, onSubmit])

  const handleDecisionChange = useCallback((d: ArtifactDecision) => {
    setDecision((prev) => (prev === d ? null : d))
    setShowValidation(false)
  }, [])

  return (
    <div className="flex flex-col gap-3 p-3 border-t border-border bg-card/60">
      {/* Action buttons */}
      <div className="flex items-center gap-2">
        {actions.map((d) => (
          <Button
            key={d}
            size="sm"
            variant={decision === d ? DECISION_VARIANTS[d] : "outline"}
            className={cn(
              "flex-1 text-xs",
              decision === d && DECISION_ACTIVE_STYLES[d],
            )}
            onClick={() => handleDecisionChange(d)}
            disabled={isSubmitting}
          >
            {isSubmitting && decision === d && (
              <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
            )}
            {labels[d]}
          </Button>
        ))}
      </div>

      {/* Comment textarea */}
      <div className="flex flex-col gap-1">
        <Textarea
          placeholder={placeholder}
          value={comment}
          onChange={(e) => {
            setComment(e.target.value)
            if (showValidation && e.target.value.trim().length > 0) {
              setShowValidation(false)
            }
          }}
          className={cn(
            "min-h-[60px] max-h-[120px] resize-y text-xs",
            showValidation && needsComment && !hasComment && "border-red-500",
          )}
          disabled={isSubmitting}
        />
        <div className="flex items-center justify-between text-[10px] text-muted-foreground px-0.5">
          <span>
            {showValidation && needsComment && !hasComment && (
              <span className="text-red-500">{validationMessage}</span>
            )}
          </span>
          <span>{comment.length} chars</span>
        </div>
      </div>

      {/* Submit */}
      <Button
        size="sm"
        onClick={handleSubmit}
        disabled={!canSubmit}
        className="w-full"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            {triggerLabel(interrupt.trigger)}…
          </>
        ) : (
          triggerLabel(interrupt.trigger)
        )}
      </Button>
    </div>
  )
}
