"use client"

import React, { useState, useCallback } from "react"
import { AGENT_STYLES } from "./hitl-tokens"
import type { PlanConfirmationInterrupt, AgentPlanItem } from "@/lib/types/agent-state"

interface PlanConfirmationCardProps {
  interrupt: PlanConfirmationInterrupt
  checkpointId: string
  onConfirm: (additionalConstraints: string | undefined, checkpointId: string) => void | Promise<void>
  onCancel?: () => void
}

export function PlanConfirmationCard({ interrupt, checkpointId, onConfirm, onCancel }: PlanConfirmationCardProps) {
  const [constraints, setConstraints] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isConfirmed, setIsConfirmed] = useState(false)

  const agents = interrupt.agentsToRun || []
  const defaults = interrupt.supervisorDefaultsApplied || []
  const hasDefaults = defaults.length > 0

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
      <div style={{ background: "#1a2e20", borderRadius: 8, padding: 16, opacity: 0.7 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 500, color: "#3a9e6a" }}>
          <RocketIcon />
          Plan confirmed — building...
        </div>
      </div>
    )
  }

  const isDefaultField = (field: string) => defaults.some((d) => d.toLowerCase() === field.toLowerCase())

  const kvRows: { label: string; value: string; isDefault: boolean }[] = []
  if (interrupt.techStack) kvRows.push({ label: "Stack", value: interrupt.techStack, isDefault: isDefaultField("tech_stack") })
  if (interrupt.nfr) kvRows.push({ label: "Auth", value: interrupt.nfr, isDefault: isDefaultField("nfr") })
  if (interrupt.scope) kvRows.push({ label: "Scope", value: interrupt.scope, isDefault: isDefaultField("scope") })
  if (interrupt.uiStyle) kvRows.push({ label: "UI", value: interrupt.uiStyle, isDefault: isDefaultField("ui_style") })

  return (
    <div style={{ background: "#212121", borderRadius: 8, padding: 16 }}>

      {/* Title */}
      <h3 style={{ fontSize: 15, fontWeight: 600, color: "#e8e8e8", margin: 0, marginBottom: 14 }}>
        Here&apos;s the plan
      </h3>

      {/* Amber notice — only if defaults were applied */}
      {hasDefaults && (
        <div style={{
          background: "#2a1e08", border: "1px solid #3a2208", borderRadius: 6,
          padding: "8px 10px", fontSize: 11, color: "#888888", lineHeight: 1.55,
          marginBottom: 12, display: "flex", gap: 7, alignItems: "flex-start",
        }}>
          <InfoIcon />
          <span>
            I filled in{" "}
            {defaults.map((field, i) => (
              <React.Fragment key={field}>
                {i > 0 && (i === defaults.length - 1 ? " and " : ", ")}
                <strong style={{ color: "#c4882a", fontWeight: 600 }}>{field.replace("_", " ")}</strong>
              </React.Fragment>
            ))}{" "}
            with sensible defaults — change anything before starting.
          </span>
        </div>
      )}

      {/* KV grid */}
      {kvRows.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "72px 1fr", gap: "5px 10px", marginBottom: 14 }}>
          {kvRows.map((row) => (
            <React.Fragment key={row.label}>
              <span style={{ fontSize: 11, color: "#555555", textTransform: "uppercase", letterSpacing: "0.05em", paddingTop: 2 }}>
                {row.label}
              </span>
              <span style={{
                fontSize: 13,
                color: row.isDefault ? "#888888" : "#e8e8e8",
                fontStyle: row.isDefault ? "italic" : "normal",
                lineHeight: 1.4,
              }}>
                {row.value}
              </span>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Divider */}
      <div style={{ height: 1, background: "#252525", margin: "12px 0" }} />

      {/* AGENTS section */}
      <div style={{ fontSize: 11, color: "#555555", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
        Agents
      </div>

      {/* Agent rows */}
      {agents.map((item, i) => {
        const agentKey = (typeof item === "string" ? item : item.agent) as keyof typeof AGENT_STYLES
        const style = AGENT_STYLES[agentKey]
        const output = typeof item === "string" ? item : item.output
        const status = typeof item === "string" ? (i === 0 ? "up_next" : "queued") : item.status
        const isLast = i === agents.length - 1
        return (
          <div key={i} style={{
            display: "flex", alignItems: "center", gap: 10,
            padding: "8px 0",
            borderBottom: isLast ? "none" : "1px solid #252525",
          }}>
            <span style={{
              display: "inline-flex", alignItems: "center",
              padding: "4px 10px", borderRadius: 5,
              fontSize: 11, fontWeight: 600, letterSpacing: "0.04em",
              background: style?.bg ?? "#333", color: style?.color ?? "#888",
              flexShrink: 0,
            }}>
              {style?.label ?? String(agentKey).toUpperCase()}
            </span>
            <span style={{
              fontSize: 12, color: "#888888", fontFamily: "'SF Mono', 'Fira Code', monospace",
              flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {output}
            </span>
            <span style={{
              fontSize: 11, flexShrink: 0,
              color: status === "up_next" ? "#6c5fff" : "#555555",
            }}>
              {status === "up_next" ? "up next" : "queued"}
            </span>
          </div>
        )
      })}

      {/* Constraints input */}
      <div style={{ marginTop: 14 }}>
        <div style={{ fontSize: 12, color: "#888888", marginBottom: 8 }}>
          Anything to add before I start?
        </div>
        <input
          value={constraints}
          onChange={(e) => setConstraints(e.target.value)}
          placeholder="Optional constraints..."
          style={{
            width: "100%", background: "#2a2a2a", border: "1px solid #2e2e2e",
            borderRadius: 6, padding: "9px 12px", fontSize: 13, color: "#e8e8e8",
            fontFamily: "inherit", outline: "none",
          }}
          onFocus={(e) => { e.target.style.borderColor = "#6c5fff" }}
          onBlur={(e) => { e.target.style.borderColor = "#2e2e2e" }}
          onKeyDown={(e) => { if (e.key === "Enter") handleConfirm() }}
        />
      </div>

      {/* Buttons */}
      <button
        onClick={handleConfirm}
        disabled={isSubmitting}
        style={{
          width: "100%", marginTop: 12, padding: 12,
          background: "#6c5fff", border: "none", borderRadius: 8,
          fontSize: 14, fontWeight: 500, color: "white",
          cursor: isSubmitting ? "wait" : "pointer", fontFamily: "inherit",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          opacity: isSubmitting ? 0.7 : 1,
        }}
      >
        <RocketIcon />
        Start building
      </button>
      {onCancel && (
        <button onClick={onCancel} style={{
          width: "100%", marginTop: 6, padding: 10,
          background: "transparent", border: "1px solid #2e2e2e",
          borderRadius: 8, fontSize: 13, color: "#888888",
          cursor: "pointer", fontFamily: "inherit",
        }}>
          Cancel
        </button>
      )}
    </div>
  )
}

/* ── Inline SVG icons ──────────────────────────────────────────── */

function RocketIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 2.5C9.5 2.5 13.5 3 13.5 7C13.5 11 8 13.5 8 13.5C8 13.5 2.5 11 2.5 7C2.5 3 6.5 2.5 6.5 2.5" />
      <circle cx="8" cy="7" r="1.5" />
    </svg>
  )
}

function InfoIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0, marginTop: 1 }}>
      <circle cx="6" cy="6" r="5" stroke="#c4882a" strokeWidth="1.2" />
      <path d="M6 5v3M6 3.5v.5" stroke="#c4882a" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}
