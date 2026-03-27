"use client"

import React, { useMemo } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { useArtifactPanelStore } from "@/lib/stores/artifact-panel-store"
import { ArtifactPanelHeader } from "./ArtifactPanelHeader"
import { DiffViewer } from "./DiffViewer"
import {
  triggerLabel,
  getActiveFileData,
  parseDiffStats,
  TRIGGER_RISK,
  type RiskLevel,
} from "@/lib/utils/artifact-utils"

/* ── Types ──────────────────────────────────────────────────────── */

interface ArtifactPanelProps {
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

/* ── Component ──────────────────────────────────────────────────── */

export function ArtifactPanel({ className }: ArtifactPanelProps) {
  const isOpen = useArtifactPanelStore(s => s.isOpen)
  const interrupt = useArtifactPanelStore(s => s.interrupt)
  const activeFileIndex = useArtifactPanelStore(s => s.activeFileIndex)
  const setActiveFileIndex = useArtifactPanelStore(s => s.setActiveFileIndex)
  const closePanel = useArtifactPanelStore(s => s.closePanel)

  const { path: activeFilePath, diff: activeDiff, content: activeContent, files } = useMemo(
    () => interrupt ? getActiveFileData(interrupt, activeFileIndex) : { path: "", diff: "", content: "", files: [] as string[] },
    [interrupt, activeFileIndex],
  )

  const diffStats = useMemo(() => parseDiffStats(activeDiff), [activeDiff])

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

          {/* Content */}
          <div className="flex-1 min-h-0 overflow-hidden p-2">
            {activeFilePath ? (
              <DiffViewer
                unifiedDiff={activeDiff}
                oldContent={activeContent}
                filePath={activeFilePath}
                className="h-full"
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-sm text-muted-foreground px-6 text-center">
                {interrupt.context?.summary && (
                  <p className="text-foreground font-medium">{interrupt.context.summary}</p>
                )}
                <p>{interrupt.message || triggerLabel(interrupt.trigger)}</p>
                {files.length === 0 && (
                  <p className="text-xs">{`No files attached to this ${triggerLabel(interrupt.trigger).toLowerCase()}.`}</p>
                )}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
