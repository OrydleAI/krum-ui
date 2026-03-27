"use client"

import React, { useCallback, useMemo } from "react"
import { cn } from "@/lib/utils"
import { useArtifactPanelStore } from "@/lib/stores/artifact-panel-store"
import { AGENT_STYLES, type AgentName } from "@/components/hitl/hitl-tokens"
import {
  triggerLabel,
  deriveActions,
  findOptionLabel,
  parseDiffStats,
  defaultAgentName,
  getActiveFileData,
} from "@/lib/utils/artifact-utils"
import type { MCQAnswer } from "@/lib/types/agent-state"

/* ── Props ──────────────────────────────────────────────────────── */

interface FileReviewActionBarProps {
  className?: string
  onSubmitDecision: (answers: MCQAnswer[], checkpointId: string) => void
}

/* ── Component ──────────────────────────────────────────────────── */

export function FileReviewActionBar({ className, onSubmitDecision }: FileReviewActionBarProps) {
  const interrupt = useArtifactPanelStore((s) => s.interrupt)
  const checkpointId = useArtifactPanelStore((s) => s.checkpointId)
  const activeFileIndex = useArtifactPanelStore((s) => s.activeFileIndex)

  const actions = useMemo(() => (interrupt ? deriveActions(interrupt) : []), [interrupt])

  const { diff } = useMemo(
    () => interrupt ? getActiveFileData(interrupt, activeFileIndex) : { diff: "" },
    [interrupt, activeFileIndex],
  )

  const diffStats = useMemo(() => parseDiffStats(diff), [diff])

  const agentName: AgentName = useMemo(() => {
    const agents = interrupt?.context?.agents
    if (agents && agents.length > 0 && agents[0] in AGENT_STYLES) {
      return agents[0] as AgentName
    }
    return defaultAgentName()
  }, [interrupt])

  const style = AGENT_STYLES[agentName]
  const label = interrupt ? triggerLabel(interrupt.trigger) : ""

  const handleAction = useCallback(
    (action: string) => {
      if (!interrupt || !checkpointId) return
      const question = interrupt.questions[0]
      if (!question) return
      const answers: MCQAnswer[] = [
        { field: question.field, selected: [action], customValue: "" },
      ]
      onSubmitDecision(answers, checkpointId)
    },
    [interrupt, checkpointId, onSubmitDecision],
  )

  if (!interrupt || !checkpointId) return null

  return (
    <div
      className={cn(
        "flex items-center gap-3 px-3 h-12 border-t border-border bg-panel shrink-0",
        className,
      )}
    >
      {/* Agent badge */}
      <span
        className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-sm shrink-0"
        style={{ backgroundColor: style.bg, color: style.color }}
      >
        {style.label}
      </span>

      {/* Trigger label */}
      <span className="text-xs font-medium text-foreground shrink-0">{label}</span>

      {/* Diff stats (if any) */}
      {(diffStats.added > 0 || diffStats.removed > 0) && (
        <span className="text-[11px] shrink-0 flex items-center gap-1">
          <span className="text-green-500">+{diffStats.added}</span>
          <span className="text-red-500">-{diffStats.removed}</span>
        </span>
      )}

      {/* Spacer */}
      <div className="flex-1" />

      {/* Dynamic action buttons */}
      {actions.map((action) => {
        const buttonLabel = findOptionLabel(action, interrupt.questions)
        const isApprove = action === "approve"
        return (
          <button
            key={action}
            type="button"
            onClick={() => handleAction(action)}
            className={cn(
              "text-xs font-medium px-3 py-1 rounded-sm transition-colors",
              isApprove
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "bg-muted text-foreground hover:bg-muted/80",
            )}
          >
            {buttonLabel}
          </button>
        )
      })}
    </div>
  )
}
