"use client"

import React, { useRef, useCallback, useMemo } from "react"
import { cn } from "@/lib/utils"

/* ── Types ──────────────────────────────────────────────────────── */

interface DiffLine {
  type: "added" | "removed" | "context" | "header"
  content: string
  oldLineNo: number | null
  newLineNo: number | null
}

interface DiffViewerProps {
  /** Unified diff string */
  unifiedDiff: string
  /** Original file content — when provided with an empty diff, all lines are shown as added */
  oldContent?: string
  /** File path (displayed in UI) */
  filePath: string
  className?: string
}

/* ── Parser ─────────────────────────────────────────────────────── */

function parseUnifiedDiff(raw: string): DiffLine[] {
  const lines = raw.split("\n")
  const result: DiffLine[] = []
  let oldLine = 0
  let newLine = 0

  for (const line of lines) {
    // Hunk header: @@ -a,b +c,d @@
    if (line.startsWith("@@")) {
      const match = line.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
      if (match) {
        oldLine = parseInt(match[1], 10)
        newLine = parseInt(match[2], 10)
      }
      result.push({ type: "header", content: line, oldLineNo: null, newLineNo: null })
      continue
    }

    // Skip diff metadata lines
    if (
      line.startsWith("diff ") ||
      line.startsWith("index ") ||
      line.startsWith("---") ||
      line.startsWith("+++")
    ) {
      continue
    }

    if (line.startsWith("-")) {
      result.push({ type: "removed", content: line.slice(1), oldLineNo: oldLine, newLineNo: null })
      oldLine++
    } else if (line.startsWith("+")) {
      result.push({ type: "added", content: line.slice(1), oldLineNo: null, newLineNo: newLine })
      newLine++
    } else {
      // Context line (starts with space or is plain text after header)
      const text = line.startsWith(" ") ? line.slice(1) : line
      result.push({ type: "context", content: text, oldLineNo: oldLine, newLineNo: newLine })
      oldLine++
      newLine++
    }
  }
  return result
}

/** When no diff is provided but oldContent exists, treat all lines as added (new file) */
function syntheticAllAdded(content: string): DiffLine[] {
  return content.split("\n").map((line, i) => ({
    type: "added" as const,
    content: line,
    oldLineNo: null,
    newLineNo: i + 1,
  }))
}

/* ── Helpers ────────────────────────────────────────────────────── */

function buildSplitRows(
  parsed: DiffLine[],
): { left: DiffLine | null; right: DiffLine | null }[] {
  const rows: { left: DiffLine | null; right: DiffLine | null }[] = []

  let i = 0
  while (i < parsed.length) {
    const line = parsed[i]

    if (line.type === "header") {
      rows.push({ left: line, right: line })
      i++
      continue
    }

    if (line.type === "context") {
      rows.push({ left: line, right: line })
      i++
      continue
    }

    // Collect contiguous removed then added to pair them
    if (line.type === "removed") {
      const removedBlock: DiffLine[] = []
      while (i < parsed.length && parsed[i].type === "removed") {
        removedBlock.push(parsed[i])
        i++
      }
      const addedBlock: DiffLine[] = []
      while (i < parsed.length && parsed[i].type === "added") {
        addedBlock.push(parsed[i])
        i++
      }
      const max = Math.max(removedBlock.length, addedBlock.length)
      for (let j = 0; j < max; j++) {
        rows.push({
          left: removedBlock[j] ?? null,
          right: addedBlock[j] ?? null,
        })
      }
      continue
    }

    if (line.type === "added") {
      rows.push({ left: null, right: line })
      i++
      continue
    }

    i++
  }

  return rows
}

/* ── Line number gutter width ───────────────────────────────────── */

function gutterWidth(parsed: DiffLine[]): number {
  let max = 0
  for (const l of parsed) {
    if (l.oldLineNo && l.oldLineNo > max) max = l.oldLineNo
    if (l.newLineNo && l.newLineNo > max) max = l.newLineNo
  }
  return Math.max(String(max).length * 0.6 + 1.2, 2.4)
}

/* ── Component ──────────────────────────────────────────────────── */

export function DiffViewer({ unifiedDiff, oldContent, filePath, className }: DiffViewerProps) {
  const leftRef = useRef<HTMLDivElement>(null)
  const rightRef = useRef<HTMLDivElement>(null)
  const syncing = useRef(false)

  const parsed = useMemo(() => {
    const trimmed = unifiedDiff.trim()
    if (!trimmed && oldContent) return syntheticAllAdded(oldContent)
    if (!trimmed) return []
    return parseUnifiedDiff(unifiedDiff)
  }, [unifiedDiff, oldContent])

  const splitRows = useMemo(() => buildSplitRows(parsed), [parsed])
  const gw = useMemo(() => gutterWidth(parsed), [parsed])

  const syncScroll = useCallback(
    (source: "left" | "right") => {
      if (syncing.current) return
      syncing.current = true
      const from = source === "left" ? leftRef.current : rightRef.current
      const to = source === "left" ? rightRef.current : leftRef.current
      if (from && to) {
        to.scrollTop = from.scrollTop
      }
      requestAnimationFrame(() => {
        syncing.current = false
      })
    },
    [],
  )

  if (parsed.length === 0) {
    return (
      <div className={cn("flex items-center justify-center p-8 text-sm text-muted-foreground", className)}>
        No diff available
      </div>
    )
  }

  return (
    <div className={cn("flex flex-1 min-h-0 max-h-[420px] overflow-hidden border border-border rounded-sm", className)}>
      {/* Before (old) */}
      <div className="flex flex-col flex-1 min-w-0 border-r border-border">
        <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground bg-muted/40 border-b border-border select-none">
          Before
        </div>
        <div
          ref={leftRef}
          onScroll={() => syncScroll("left")}
          className="flex-1 overflow-auto font-mono text-xs leading-5"
        >
          {splitRows.map((row, idx) => {
            const line = row.left
            if (!line) {
              return (
                <div key={`l-${idx}`} className="flex min-h-[20px] bg-muted/20">
                  <span className="shrink-0 select-none text-right pr-2 text-muted-foreground/40 bg-muted/30" style={{ width: `${gw}rem` }} />
                  <span className="flex-1" />
                </div>
              )
            }
            if (line.type === "header") {
              return (
                <div key={`l-${idx}`} className="flex min-h-[20px] bg-muted text-muted-foreground text-xs">
                  <span className="shrink-0 select-none text-right pr-2 bg-muted" style={{ width: `${gw}rem` }}>…</span>
                  <span className="flex-1 px-2 truncate">{line.content}</span>
                </div>
              )
            }
            return (
              <div
                key={`l-${idx}`}
                className={cn(
                  "flex min-h-[20px]",
                  line.type === "removed" && "bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-200",
                  line.type === "context" && "text-foreground/80",
                )}
              >
                <span
                  className={cn(
                    "shrink-0 select-none text-right pr-2 text-muted-foreground/60",
                    line.type === "removed" && "bg-red-100 text-red-700/60 dark:bg-red-950/60 dark:text-red-400/60",
                    line.type === "context" && "bg-muted/30",
                  )}
                  style={{ width: `${gw}rem` }}
                >
                  {line.oldLineNo ?? ""}
                </span>
                <span className="flex-1 px-2 whitespace-pre">{line.content || " "}</span>
              </div>
            )
          })}
        </div>
      </div>

      {/* After (new) */}
      <div className="flex flex-col flex-1 min-w-0">
        <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground bg-muted/40 border-b border-border select-none">
          After
        </div>
        <div
          ref={rightRef}
          onScroll={() => syncScroll("right")}
          className="flex-1 overflow-auto font-mono text-xs leading-5"
        >
          {splitRows.map((row, idx) => {
            const line = row.right
            if (!line) {
              return (
                <div key={`r-${idx}`} className="flex min-h-[20px] bg-muted/20">
                  <span className="shrink-0 select-none text-right pr-2 text-muted-foreground/40 bg-muted/30" style={{ width: `${gw}rem` }} />
                  <span className="flex-1" />
                </div>
              )
            }
            if (line.type === "header") {
              return (
                <div key={`r-${idx}`} className="flex min-h-[20px] bg-muted text-muted-foreground text-xs">
                  <span className="shrink-0 select-none text-right pr-2 bg-muted" style={{ width: `${gw}rem` }}>…</span>
                  <span className="flex-1 px-2 truncate">{line.content}</span>
                </div>
              )
            }
            return (
              <div
                key={`r-${idx}`}
                className={cn(
                  "flex min-h-[20px]",
                  line.type === "added" && "bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-200",
                  line.type === "context" && "text-foreground/80",
                )}
              >
                <span
                  className={cn(
                    "shrink-0 select-none text-right pr-2 text-muted-foreground/60",
                    line.type === "added" && "bg-green-100 text-green-700/60 dark:bg-green-950/60 dark:text-green-400/60",
                    line.type === "context" && "bg-muted/30",
                  )}
                  style={{ width: `${gw}rem` }}
                >
                  {line.newLineNo ?? ""}
                </span>
                <span className="flex-1 px-2 whitespace-pre">{line.content || " "}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
