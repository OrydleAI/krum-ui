"use client"

import React, { useCallback, useMemo, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { useArtifactPanelStore, type ArtifactDecision } from "@/lib/stores/artifact-panel-store"
import { ArtifactPanelHeader } from "./ArtifactPanelHeader"
import { DiffViewer } from "./DiffViewer"
import { ReviewActions } from "./ReviewActions"
import {
  triggerLabel,
  findOptionId,
  getActiveFileData,
  parseDiffStats,
  TRIGGER_RISK,
  type RiskLevel,
} from "@/lib/utils/artifact-utils"
import type { MCQAnswer, MCQClarificationInterrupt, MCQQuestion } from "@/lib/types/agent-state"

/* ── Types ──────────────────────────────────────────────────────── */

interface ArtifactPanelProps {
  onSubmitReview: (answers: MCQAnswer[], checkpointId: string) => Promise<void> | void
  className?: string
}

/* ── Helpers ────────────────────────────────────────────────────── */

function riskVariant(level: string): "destructive" | "outline" | "secondary" | "default" {
  switch (level) {
    case "CRITICAL": return "destructive"
    case "HIGH": return "destructive"
    case "MEDIUM": return "outline"
    default: return "secondary"
  }
}

function buildAnswers(
  questions: MCQQuestion[],
  decision: ArtifactDecision,
  comment: string,
): MCQAnswer[] {
  if (questions.length > 0) {
    return questions.map((q, i) => ({
      field: q.field,
      selected: i === 0 ? [findOptionId(decision, questions) ?? decision] : [],
      customValue: i === 0 ? comment : "",
    }))
  }
  return [{ field: "decision", selected: [decision], customValue: comment }]
}

/* ── Component ──────────────────────────────────────────────────── */

export function ArtifactPanel({ onSubmitReview, className }: ArtifactPanelProps) {
  const {
    isOpen,
    interrupt,
    checkpointId,
    activeFileIndex,
    setActiveFileIndex,
    closePanel,
  } = useArtifactPanelStore()

  const [isSubmitting, setIsSubmitting] = useState(false)

  const { path: activeFilePath, diff: activeDiff, content: activeContent, files } = useMemo(
    () => interrupt ? getActiveFileData(interrupt, activeFileIndex) : { path: "", diff: "", content: "", files: [] as string[] },
    [interrupt, activeFileIndex],
  )

  const diffStats = useMemo(() => parseDiffStats(activeDiff), [activeDiff])

  const handleSubmit = useCallback(
    async (decision: ArtifactDecision, comment: string) => {
      if (!interrupt || !checkpointId) return
      setIsSubmitting(true)

      const answers = buildAnswers(interrupt.questions, decision, comment)

      try {
        await onSubmitReview(answers, checkpointId)
      } finally {
        setIsSubmitting(false)
      }
    },
    [interrupt, checkpointId, onSubmitReview],
  )

  const risk = interrupt ? TRIGGER_RISK[interrupt.trigger] : null

  return (
    <AnimatePresence>
      {isOpen && interrupt && (
        <motion.div
          initial={{ x: "100%" }}
          animate={{ x: 0 }}
          exit={{ x: "100%" }}
          transition={{ duration: 0.25, ease: "easeInOut" }}
          className={cn(
            "flex flex-col w-full md:w-[50%] h-full z-50 border-l border-border bg-background overflow-hidden shrink-0",
            className,
          )}
        >
          {/* Header */}
          <ArtifactPanelHeader
            interrupt={interrupt}
            activeFileIndex={activeFileIndex}
            onFileSelect={setActiveFileIndex}
            onClose={closePanel}
          />

          {/* Meta row: trigger label + file path + diff stats + risk badge */}
          <div className="flex items-center gap-3 px-3 py-1.5 border-b border-border text-xs text-muted-foreground">
            <span className="font-medium text-foreground shrink-0">
              {triggerLabel(interrupt.trigger)}
            </span>
            {activeFilePath && (
              <span className="font-mono truncate flex-1">{activeFilePath}</span>
            )}
            {(diffStats.added > 0 || diffStats.removed > 0) && (
              <span className="shrink-0 flex items-center gap-1.5">
                <span className="text-green-600 dark:text-green-400">+{diffStats.added}</span>
                <span className="text-red-600 dark:text-red-400">-{diffStats.removed}</span>
              </span>
            )}
            {risk && (
              <Badge variant={riskVariant(risk)} className="text-[10px] px-1.5 py-0 shrink-0">
                {risk}
              </Badge>
            )}
          </div>

          {/* Diff content */}
          <div className="flex-1 min-h-0 overflow-hidden p-2">
            {activeFilePath ? (
              <DiffViewer
                unifiedDiff={activeDiff}
                oldContent={activeContent}
                filePath={activeFilePath}
                className="h-full"
              />
            ) : (
              <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
                {interrupt.message || triggerLabel(interrupt.trigger)}
              </div>
            )}
          </div>

          {/* Review actions */}
          <ReviewActions
            interrupt={interrupt}
            onSubmit={handleSubmit}
            isSubmitting={isSubmitting}
          />
        </motion.div>
      )}
    </AnimatePresence>
  )
}
