"use client"

import React from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { AGENT_STYLES, type AgentName } from "@/components/hitl/hitl-tokens"
import { triggerLabel, defaultAgentName, getActiveFileData } from "@/lib/utils/artifact-utils"
import type { MCQClarificationInterrupt } from "@/lib/types/agent-state"

/* ── Types ──────────────────────────────────────────────────────── */

interface ArtifactPanelHeaderProps {
  interrupt: MCQClarificationInterrupt
  activeFileIndex: number
  onFileSelect: (index: number) => void
  onClose: () => void
}

/* ── Helpers ────────────────────────────────────────────────────── */

function agentFromContext(interrupt: MCQClarificationInterrupt): AgentName {
  const agents = interrupt.context?.agents
  if (agents?.length) {
    const first = agents[0].toLowerCase()
    if (first in AGENT_STYLES) return first as AgentName
  }
  return defaultAgentName()
}

function fileName(path: string): string {
  return path.split("/").pop() || path
}

/* ── Component ──────────────────────────────────────────────────── */

export function ArtifactPanelHeader({
  interrupt,
  activeFileIndex,
  onFileSelect,
  onClose,
}: ArtifactPanelHeaderProps) {
  const agent = agentFromContext(interrupt)
  const style = AGENT_STYLES[agent]
  const { files } = getActiveFileData(interrupt, activeFileIndex)

  return (
    <div className="flex flex-col gap-0 border-b border-border bg-card/80">
      {/* Top row: agent badge + title + trigger badge + close */}
      <div className="flex items-center gap-2 px-3 py-2">
        {/* Agent badge */}
        <span
          className="inline-flex items-center px-1.5 py-0.5 rounded-sm text-[10px] font-semibold uppercase tracking-wider shrink-0"
          style={{ backgroundColor: style.bg, color: style.color }}
        >
          {style.label}
        </span>

        {/* Title — derived from trigger */}
        <span className="text-sm font-medium text-foreground truncate flex-1">
          {triggerLabel(interrupt.trigger)}
        </span>

        {/* Trigger badge (muted) */}
        <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm text-[10px] font-medium text-muted-foreground bg-muted shrink-0">
          {interrupt.trigger}
        </span>

        {/* Close */}
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0 shrink-0"
          onClick={onClose}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* File tabs — only show when multi-file */}
      {files.length > 1 && (
        <div className="flex items-center gap-0.5 px-2 pb-1.5 overflow-x-auto">
          {files.map((filePath, idx) => (
            <button
              key={filePath}
              onClick={() => onFileSelect(idx)}
              className={cn(
                "px-2 py-1 text-xs font-mono rounded-sm transition-colors truncate max-w-[160px]",
                idx === activeFileIndex
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
              )}
              title={filePath}
            >
              {fileName(filePath)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
