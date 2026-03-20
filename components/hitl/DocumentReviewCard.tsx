"use client"

import React, { useState, useMemo } from "react"
import { AGENT_STYLES } from "./hitl-tokens"
import type { FileReviewRequest } from "@/lib/types/agent-state"

interface DocumentReviewCardProps {
  interrupt: FileReviewRequest
  onApprove: (note?: string) => void
  onRequestChanges: (feedback: string, target?: "architecture" | "diagram" | "both") => void
}

export function DocumentReviewCard({ interrupt, onApprove, onRequestChanges }: DocumentReviewCardProps) {
  const [feedback, setFeedback] = useState("")
  const [feedbackError, setFeedbackError] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const [changeTarget, setChangeTarget] = useState<"architecture" | "diagram" | "both">("both")

  const agentKey = (interrupt.agent_name ?? "pm") as keyof typeof AGENT_STYLES
  const isGate3 = agentKey === "architect" || interrupt.review_target === "diagram"
  const gate = isGate3 ? 3 : 2
  const agentStyle = AGENT_STYLES[agentKey] ?? AGENT_STYLES.pm

  const wordCount = useMemo(() => {
    const content = interrupt.file_content ?? ""
    return content.trim() ? content.trim().split(/\s+/).length : 0
  }, [interrupt.file_content])

  const filename = useMemo(() => {
    const fp = interrupt.file_path ?? ""
    return fp.split("/").pop() ?? fp
  }, [interrupt.file_path])

  const handleApprove = () => onApprove(undefined)

  const handleRequestChanges = () => {
    if (!feedback.trim()) {
      setFeedbackError(true)
      return
    }
    setFeedbackError(false)
    onRequestChanges(feedback.trim(), isGate3 ? changeTarget : undefined)
  }

  return (
    <div style={{ background: "#212121", borderRadius: 8, padding: 16 }}>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <span style={{
          display: "inline-flex", alignItems: "center",
          padding: "4px 10px", borderRadius: 5,
          fontSize: 11, fontWeight: 600, letterSpacing: "0.04em",
          background: agentStyle.bg, color: agentStyle.color,
        }}>
          {agentStyle.label}
        </span>
        <span style={{ fontSize: 11, color: "#555555" }}>Gate {gate}</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: "#555555" }}>{wordCount.toLocaleString()} words</span>
      </div>

      {/* Title */}
      <h3 style={{ fontSize: 15, fontWeight: 600, color: "#e8e8e8", margin: 0, marginBottom: 12 }}>
        {isGate3 ? "Architecture & C4 Diagram" : "Product Requirements"}
      </h3>

      {/* Filename */}
      <div style={{
        fontSize: 12, color: "#888888",
        fontFamily: "'SF Mono', 'Fira Code', monospace",
        marginBottom: 14,
      }}>
        {filename}
      </div>

      {/* Content preview */}
      {!isGate3 ? (
        /* Single-pane for Gate 2 */
        <div style={{
          background: "#1a1a1a", borderRadius: 6, padding: 14, marginBottom: 14,
          maxHeight: 260, overflowY: "auto", fontSize: 13, lineHeight: 1.65,
          color: "#ccc", whiteSpace: "pre-wrap", wordBreak: "break-word",
          border: "1px solid #2e2e2e",
        }}>
          {interrupt.file_content || "No content available."}
        </div>
      ) : (
        /* Split pane for Gate 3 */
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
          {/* Architecture.md */}
          <div style={{
            background: "#1a1a1a", borderRadius: 6, padding: 14,
            maxHeight: 240, overflowY: "auto", fontSize: 13, lineHeight: 1.65,
            color: "#ccc", whiteSpace: "pre-wrap", wordBreak: "break-word",
            border: "1px solid #2e2e2e",
          }}>
            <div style={{ fontSize: 11, color: "#555555", textTransform: "uppercase", marginBottom: 8 }}>
              Architecture
            </div>
            {interrupt.file_content || "No content available."}
          </div>
          {/* C4 Diagram */}
          <div style={{
            background: "#1a1a1a", borderRadius: 6, padding: 14,
            maxHeight: 240, overflowY: "auto", fontSize: 13, lineHeight: 1.65,
            color: "#ccc",
            border: "1px solid #2e2e2e",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
          }}>
            <div style={{ fontSize: 11, color: "#555555", textTransform: "uppercase", marginBottom: 8, alignSelf: "flex-start" }}>
              C4 Diagram
            </div>
            <div style={{ fontSize: 12, color: "#555555", textAlign: "center" }}>
              C4 diagram preview
            </div>
          </div>
        </div>
      )}

      {/* Feedback section — toggle */}
      {!showFeedback ? (
        <div style={{ display: "flex", gap: 8, marginBottom: 0 }}>
          <button
            onClick={handleApprove}
            style={{
              flex: 1, padding: 12,
              background: "#3a9e6a", border: "none", borderRadius: 8,
              fontSize: 14, fontWeight: 500, color: "white",
              cursor: "pointer", fontFamily: "inherit",
            }}
          >
            Approve
          </button>
          <button
            onClick={() => setShowFeedback(true)}
            style={{
              flex: 1, padding: 12,
              background: "transparent", border: "1px solid #2e2e2e", borderRadius: 8,
              fontSize: 14, fontWeight: 500, color: "#888888",
              cursor: "pointer", fontFamily: "inherit",
            }}
          >
            Request changes
          </button>
        </div>
      ) : (
        <div>
          {/* Gate 3 target selector */}
          {isGate3 && (
            <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              {(["both", "architecture", "diagram"] as const).map((target) => (
                <button
                  key={target}
                  onClick={() => setChangeTarget(target)}
                  style={{
                    padding: "5px 12px", borderRadius: 5, fontSize: 11, fontWeight: 500,
                    cursor: "pointer", fontFamily: "inherit",
                    background: changeTarget === target ? "#6c5fff22" : "transparent",
                    border: changeTarget === target ? "1px solid #6c5fff" : "1px solid #2e2e2e",
                    color: changeTarget === target ? "#6c5fff" : "#888888",
                  }}
                >
                  {target.charAt(0).toUpperCase() + target.slice(1)}
                </button>
              ))}
            </div>
          )}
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
