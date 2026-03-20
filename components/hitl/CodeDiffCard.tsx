"use client"

import React, { useState, useMemo, useCallback } from "react"
import { AGENT_STYLES } from "./hitl-tokens"
import type { FileReviewRequest } from "@/lib/types/agent-state"

interface CodeDiffCardProps {
  interrupt: FileReviewRequest
  allFiles: Array<{ filename: string; shortname: string; approved: boolean }>
  currentIndex: number
  onApproveFile: () => void
  onApproveAll: () => void
  onRequestChanges: (feedback: string) => void
  onNavigate: (index: number) => void
}

interface DiffLineInternal {
  type: "add" | "remove" | "context" | "header"
  content: string
  oldNum?: number
  newNum?: number
}

function parseDiff(raw: string): DiffLineInternal[] {
  if (!raw || !raw.trim()) return []
  const lines: DiffLineInternal[] = []
  let oldLine = 0
  let newLine = 0
  for (const line of raw.split("\n")) {
    if (line.startsWith("@@")) {
      const match = line.match(/@@ -(\d+)/)
      if (match) {
        oldLine = parseInt(match[1], 10)
        newLine = oldLine
      }
      lines.push({ type: "header", content: line })
    } else if (line.startsWith("+")) {
      lines.push({ type: "add", content: line.slice(1), newNum: newLine++ })
    } else if (line.startsWith("-")) {
      lines.push({ type: "remove", content: line.slice(1), oldNum: oldLine++ })
    } else {
      lines.push({ type: "context", content: line.startsWith(" ") ? line.slice(1) : line, oldNum: oldLine++, newNum: newLine++ })
    }
  }
  return lines
}

function contentToAdditions(content: string): DiffLineInternal[] {
  if (!content || !content.trim()) return []
  return content.split("\n").map((line, i) => ({
    type: "add" as const,
    content: line,
    newNum: i + 1,
  }))
}

const LINE_COLORS: Record<DiffLineInternal["type"], { bg: string; color: string; gutter: string }> = {
  add:     { bg: "#0d2818", color: "#3a9e6a", gutter: "#1a3a24" },
  remove:  { bg: "#2a0e0e", color: "#c94f4f", gutter: "#3a1a1a" },
  context: { bg: "transparent", color: "#888888", gutter: "transparent" },
  header:  { bg: "#1a1a2e", color: "#6c5fff", gutter: "#1a1a2e" },
}

export function CodeDiffCard({
  interrupt,
  allFiles,
  currentIndex,
  onApproveFile,
  onApproveAll,
  onRequestChanges,
  onNavigate,
}: CodeDiffCardProps) {
  const [feedback, setFeedback] = useState("")
  const [feedbackError, setFeedbackError] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)

  const agentKey = (interrupt.agent_name ?? "engineer") as keyof typeof AGENT_STYLES
  const agentStyle = AGENT_STYLES[agentKey] ?? AGENT_STYLES.engineer

  const diffLines = useMemo(() => {
    if (interrupt.diff && interrupt.diff.trim()) return parseDiff(interrupt.diff)
    if (interrupt.file_content) return contentToAdditions(interrupt.file_content)
    return []
  }, [interrupt.diff, interrupt.file_content])

  const totalFiles = allFiles.length
  const approvedCount = allFiles.filter((f) => f.approved).length
  const remaining = totalFiles - approvedCount
  const progressPct = totalFiles > 0 ? (approvedCount / totalFiles) * 100 : 0

  const filename = useMemo(() => {
    const fp = interrupt.file_path ?? ""
    return fp.split("/").pop() ?? fp
  }, [interrupt.file_path])

  const handleRequestChanges = useCallback(() => {
    if (!feedback.trim()) {
      setFeedbackError(true)
      return
    }
    setFeedbackError(false)
    onRequestChanges(feedback.trim())
  }, [feedback, onRequestChanges])

  /* Sliding window of 3 for file nav pills */
  const navStart = Math.max(0, Math.min(currentIndex - 1, totalFiles - 3))
  const navEnd = Math.min(totalFiles, navStart + 3)
  const visibleFiles = allFiles.slice(navStart, navEnd)

  return (
    <div style={{ background: "#212121", borderRadius: 8, padding: 16 }}>

      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <span style={{
          display: "inline-flex", alignItems: "center",
          padding: "4px 10px", borderRadius: 5,
          fontSize: 11, fontWeight: 600, letterSpacing: "0.04em",
          background: agentStyle.bg, color: agentStyle.color,
        }}>
          {agentStyle.label}
        </span>
        <span style={{
          flex: 1, fontSize: 13, color: "#e8e8e8",
          fontFamily: "'SF Mono', 'Fira Code', monospace",
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>
          {filename}
        </span>
        <span style={{ fontSize: 11, color: "#555555" }}>
          {approvedCount}/{totalFiles}
        </span>
      </div>

      {/* Progress bar */}
      <div style={{ height: 3, background: "#2e2e2e", borderRadius: 2, marginBottom: 14, overflow: "hidden" }}>
        <div style={{
          height: "100%", background: "#3a9e6a", borderRadius: 2,
          width: `${progressPct}%`, transition: "width 0.3s ease",
        }} />
      </div>

      {/* File nav pills */}
      {totalFiles > 1 && (
        <div style={{ display: "flex", gap: 4, marginBottom: 12, flexWrap: "wrap" }}>
          {navStart > 0 && (
            <button
              onClick={() => onNavigate(navStart - 1)}
              style={{
                padding: "4px 8px", borderRadius: 4, fontSize: 11,
                background: "transparent", border: "1px solid #2e2e2e",
                color: "#555555", cursor: "pointer", fontFamily: "inherit",
              }}
            >
              &laquo;
            </button>
          )}
          {visibleFiles.map((file, i) => {
            const idx = navStart + i
            const isCurrent = idx === currentIndex
            return (
              <button
                key={idx}
                onClick={() => onNavigate(idx)}
                style={{
                  padding: "4px 10px", borderRadius: 4, fontSize: 11,
                  fontFamily: "'SF Mono', 'Fira Code', monospace",
                  cursor: "pointer",
                  background: isCurrent ? "#6c5fff22" : file.approved ? "#0d2818" : "transparent",
                  border: isCurrent ? "1px solid #6c5fff" : "1px solid #2e2e2e",
                  color: isCurrent ? "#6c5fff" : file.approved ? "#3a9e6a" : "#888888",
                  textDecoration: file.approved ? "line-through" : "none",
                }}
              >
                {file.shortname}
              </button>
            )
          })}
          {navEnd < totalFiles && (
            <button
              onClick={() => onNavigate(navEnd)}
              style={{
                padding: "4px 8px", borderRadius: 4, fontSize: 11,
                background: "transparent", border: "1px solid #2e2e2e",
                color: "#555555", cursor: "pointer", fontFamily: "inherit",
              }}
            >
              &raquo;
            </button>
          )}
        </div>
      )}

      {/* Diff block */}
      <div style={{
        background: "#1a1a1a", borderRadius: 6, border: "1px solid #2e2e2e",
        maxHeight: 320, overflowY: "auto", marginBottom: 14,
        fontFamily: "'SF Mono', 'Fira Code', monospace", fontSize: 12,
      }}>
        {diffLines.length === 0 ? (
          <div style={{ padding: 20, textAlign: "center", color: "#555555", fontSize: 12 }}>
            No diff available
          </div>
        ) : (
          diffLines.map((line, i) => {
            const lc = LINE_COLORS[line.type]
            return (
              <div key={i} style={{
                display: "flex", background: lc.bg,
                borderBottom: "1px solid #1a1a1a",
              }}>
                {line.type !== "header" && (
                  <>
                    <span style={{
                      width: 44, textAlign: "right", padding: "1px 6px",
                      color: "#555555", background: lc.gutter, fontSize: 11,
                      userSelect: "none", flexShrink: 0,
                    }}>
                      {line.oldNum ?? ""}
                    </span>
                    <span style={{
                      width: 44, textAlign: "right", padding: "1px 6px",
                      color: "#555555", background: lc.gutter, fontSize: 11,
                      userSelect: "none", flexShrink: 0,
                    }}>
                      {line.newNum ?? ""}
                    </span>
                  </>
                )}
                <span style={{
                  padding: "1px 8px", color: lc.color, whiteSpace: "pre",
                  flex: 1, overflow: "hidden",
                  ...(line.type === "header" ? { fontWeight: 600, paddingLeft: 12 } : {}),
                }}>
                  {line.type === "add" ? "+" : line.type === "remove" ? "-" : line.type === "header" ? "" : " "}
                  {line.content}
                </span>
              </div>
            )
          })
        )}
      </div>

      {/* Action area */}
      {!showFeedback ? (
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={onApproveFile}
            style={{
              flex: 1, padding: 12,
              background: "#3a9e6a", border: "none", borderRadius: 8,
              fontSize: 14, fontWeight: 500, color: "white",
              cursor: "pointer", fontFamily: "inherit",
            }}
          >
            Approve file
          </button>
          {remaining > 1 && (
            <button
              onClick={onApproveAll}
              style={{
                flex: 1, padding: 12,
                background: "#1a3a24", border: "1px solid #3a9e6a44",
                borderRadius: 8, fontSize: 13, fontWeight: 500, color: "#3a9e6a",
                cursor: "pointer", fontFamily: "inherit",
              }}
            >
              Approve all {remaining - 1} remaining
            </button>
          )}
          <button
            onClick={() => setShowFeedback(true)}
            style={{
              padding: "12px 20px",
              background: "transparent", border: "1px solid #2e2e2e", borderRadius: 8,
              fontSize: 13, color: "#888888",
              cursor: "pointer", fontFamily: "inherit",
            }}
          >
            Changes
          </button>
        </div>
      ) : (
        <div>
          <textarea
            value={feedback}
            onChange={(e) => { setFeedback(e.target.value); setFeedbackError(false) }}
            placeholder="Describe what should change..."
            rows={3}
            style={{
              width: "100%", background: "#2a2a2a",
              border: feedbackError ? "1px solid #c94f4f" : "1px solid #2e2e2e",
              borderRadius: 6, padding: "9px 12px", fontSize: 13, color: "#e8e8e8",
              fontFamily: "inherit", outline: "none", resize: "vertical",
            }}
            onFocus={(e) => { if (!feedbackError) e.target.style.borderColor = "#6c5fff" }}
            onBlur={(e) => { if (!feedbackError) e.target.style.borderColor = "#2e2e2e" }}
          />
          {feedbackError && (
            <div style={{ fontSize: 11, color: "#c94f4f", marginTop: 4 }}>Please describe what should change.</div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button
              onClick={handleRequestChanges}
              style={{
                flex: 1, padding: 12,
                background: "#c94f4f", border: "none", borderRadius: 8,
                fontSize: 14, fontWeight: 500, color: "white",
                cursor: "pointer", fontFamily: "inherit",
              }}
            >
              Request changes
            </button>
            <button
              onClick={() => { setShowFeedback(false); setFeedbackError(false) }}
              style={{
                padding: "12px 20px",
                background: "transparent", border: "1px solid #2e2e2e", borderRadius: 8,
                fontSize: 13, color: "#888888",
                cursor: "pointer", fontFamily: "inherit",
              }}
            >
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
