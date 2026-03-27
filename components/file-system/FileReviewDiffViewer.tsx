"use client"

import React, { useMemo } from "react"
import { cn } from "@/lib/utils"
import { useArtifactPanelStore } from "@/lib/stores/artifact-panel-store"
import { getActiveFileData, deriveViewType } from "@/lib/utils/artifact-utils"

/* ── Types ──────────────────────────────────────────────────────── */

interface DiffLine {
  type: "added" | "removed" | "context" | "header"
  content: string
  lineNo: number | null
}

/* ── Parser ─────────────────────────────────────────────────────── */

function parseUnifiedDiff(raw: string): DiffLine[] {
  const lines = raw.split("\n")
  const result: DiffLine[] = []
  let newLine = 0

  for (const line of lines) {
    if (line.startsWith("@@")) {
      const match = line.match(/@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
      if (match) newLine = parseInt(match[1], 10)
      result.push({ type: "header", content: line, lineNo: null })
      continue
    }
    if (
      line.startsWith("diff ") ||
      line.startsWith("index ") ||
      line.startsWith("---") ||
      line.startsWith("+++")
    )
      continue

    if (line.startsWith("-")) {
      result.push({ type: "removed", content: line.slice(1), lineNo: null })
    } else if (line.startsWith("+")) {
      result.push({ type: "added", content: line.slice(1), lineNo: newLine })
      newLine++
    } else {
      const text = line.startsWith(" ") ? line.slice(1) : line
      result.push({ type: "context", content: text, lineNo: newLine })
      newLine++
    }
  }
  return result
}

function hasDiffChanges(diff: string): boolean {
  return diff.trim().split("\n").some((l) => l.startsWith("-") && !l.startsWith("---"))
}

function gutterWidth(totalLines: number): number {
  return Math.max(String(totalLines).length * 0.6 + 1.2, 2.4)
}

/* ── Props ──────────────────────────────────────────────────────── */

interface FileReviewDiffViewerProps {
  className?: string
}

/* ── Component ──────────────────────────────────────────────────── */

export function FileReviewDiffViewer({ className }: FileReviewDiffViewerProps) {
  const interrupt = useArtifactPanelStore((s) => s.interrupt)
  const activeFileIndex = useArtifactPanelStore((s) => s.activeFileIndex)

  const { diff, content: fileContent } = useMemo(
    () =>
      interrupt
        ? getActiveFileData(interrupt, activeFileIndex)
        : { diff: "", content: "" },
    [interrupt, activeFileIndex],
  )

  const viewType = interrupt ? deriveViewType(interrupt.trigger) : "content"

  const trimmedDiff = diff.trim()
  const hasChanges = trimmedDiff.length > 0 && hasDiffChanges(trimmedDiff)

  // Show diff only when viewType is "diff" AND there are actual changes
  const showDiff = viewType === "diff" && hasChanges

  const diffLines = useMemo(
    () => (showDiff ? parseUnifiedDiff(diff) : []),
    [diff, showDiff],
  )

  const contentLines = useMemo(() => {
    const raw = fileContent?.trim() || ""
    if (!raw) return []
    return raw.split("\n")
  }, [fileContent])

  const showContent = !showDiff && contentLines.length > 0

  if (!showDiff && !showContent) {
    return (
      <div
        className={cn(
          "flex items-center justify-center h-full text-sm text-muted-foreground",
          className,
        )}
      >
        No content available
      </div>
    )
  }

  const gw = showDiff
    ? gutterWidth(diffLines.reduce((m, l) => Math.max(m, l.lineNo ?? 0), 0))
    : gutterWidth(contentLines.length)

  return (
    <div className={cn("h-full overflow-auto font-mono text-xs leading-5", className)}>
      {showContent &&
        contentLines.map((line, idx) => (
          <div key={idx} className="flex min-h-[20px] bg-green-950/20 text-green-400">
            <span
              className="shrink-0 select-none text-right pr-2 text-green-600/40 bg-green-950/30"
              style={{ width: `${gw}rem` }}
            >
              {idx + 1}
            </span>
            <span className="flex-1 px-2 whitespace-pre">{line || " "}</span>
          </div>
        ))}

      {showDiff &&
        diffLines.map((line, idx) => {
          if (line.type === "header") {
            return (
              <div
                key={idx}
                className="flex min-h-[20px] bg-muted text-muted-foreground text-xs"
              >
                <span
                  className="shrink-0 select-none text-right pr-2 bg-muted"
                  style={{ width: `${gw}rem` }}
                >
                  …
                </span>
                <span className="flex-1 px-2 truncate">{line.content}</span>
              </div>
            )
          }
          return (
            <div
              key={idx}
              className={cn(
                "flex min-h-[20px]",
                line.type === "removed" &&
                  "bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200",
                line.type === "added" &&
                  "bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-200",
                line.type === "context" && "text-foreground/80",
              )}
            >
              <span
                className={cn(
                  "shrink-0 select-none text-right pr-2 text-muted-foreground/60",
                  line.type === "removed" && "bg-red-100/60 dark:bg-red-950/60",
                  line.type === "added" && "bg-green-100/60 dark:bg-green-950/60",
                  line.type === "context" && "bg-muted/30",
                )}
                style={{ width: `${gw}rem` }}
              >
                {line.type === "removed" ? "−" : (line.lineNo ?? "")}
              </span>
              <span
                className={cn(
                  "flex-1 px-2 whitespace-pre",
                  line.type === "removed" && "line-through opacity-60",
                )}
              >
                {line.type === "removed"
                  ? "−"
                  : line.type === "added"
                    ? "+"
                    : " "}{" "}
                {line.content || " "}
              </span>
            </div>
          )
        })}
    </div>
  )
}
