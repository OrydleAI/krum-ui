"use client"

import { useState, useRef, useCallback } from "react"
import type { PreflightInterrupt } from "@/lib/types/agent-state"

interface PreflightChatProps {
  interrupt: PreflightInterrupt
  checkpointId: string
  onSubmit: (reply: string, checkpointId: string) => void | Promise<void>
}

const FIELD_CONFIG = {
  tech_stack:  { label: "Stack",             placeholder: "e.g. Next.js + FastAPI, full Rails..." },
  scope:       { label: "Scale target",      placeholder: "Personal project, MVP, enterprise..." },
  nfr:        { label: "Auth requirements", placeholder: "OAuth, magic link, none for now..." },
  ui_style:    { label: "UI / visual style", placeholder: "Minimal dark, consumer mobile-first..." },
} as const

const SURPRISE_DEFAULTS: Record<string, string> = {
  tech_stack: "Next.js 14 + FastAPI + PostgreSQL",
  scope:      "Startup MVP",
  nfr:       "Google OAuth via NextAuth.js",
  ui_style:   "Clean, minimal dark",
}

export function PreflightChat({ interrupt, checkpointId, onSubmit }: PreflightChatProps) {
  const fields = interrupt.missingFields || []
  const [values, setValues] = useState<Record<string, string>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)

  const buildReply = useCallback((vals: Record<string, string>, surpriseMe?: boolean) => {
    const parts: string[] = []
    for (const f of fields) {
      const v = vals[f]?.trim()
      if (v) parts.push(`${f}: ${v}`)
    }
    if (surpriseMe) parts.push("surprise_me: true")
    return parts.join("\n") || "surprise me"
  }, [fields])

  const handleSubmit = useCallback(async () => {
    if (isSubmitting) return
    setIsSubmitting(true)
    try {
      await onSubmit(buildReply(values), checkpointId)
      setIsSubmitted(true)
    } finally {
      setIsSubmitting(false)
    }
  }, [isSubmitting, onSubmit, buildReply, values, checkpointId])

  const handleSurpriseMe = useCallback(async () => {
    if (isSubmitting) return
    const filled: Record<string, string> = {}
    for (const f of fields) filled[f] = SURPRISE_DEFAULTS[f] || ""
    setValues(filled)
    setIsSubmitting(true)
    try {
      await onSubmit(buildReply(filled, true), checkpointId)
      setIsSubmitted(true)
    } finally {
      setIsSubmitting(false)
    }
  }, [isSubmitting, fields, onSubmit, buildReply, checkpointId])

  if (isSubmitted) {
    return (
      <div style={{ background: "#1a2e20", borderRadius: 8, borderBottomLeftRadius: 2, padding: 14, opacity: 0.7 }}>
        <span style={{ fontSize: 13, color: "#3a9e6a", fontWeight: 500 }}>Answers sent — building the plan...</span>
      </div>
    )
  }

  return (
    <div style={{ background: "#212121", borderRadius: 8, borderBottomLeftRadius: 2, padding: 14 }}>
      {/* Question text from backend */}
      <p style={{ fontSize: 13, color: "#888888", lineHeight: 1.65, marginBottom: 14, whiteSpace: "pre-line", margin: 0, marginBlockEnd: 14 }}>
        {interrupt.message || "Before I start building, a couple of things I\u2019d need to know \u2014"}
      </p>

      {/* One input per missing field */}
      {fields.map((field) => {
        const cfg = FIELD_CONFIG[field]
        if (!cfg) return null
        return (
          <div key={field} style={{ marginBottom: 11 }}>
            <div style={{ fontSize: 10, color: "#555555", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 4 }}>
              {cfg.label}
            </div>
            <input
              value={values[field] ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, [field]: e.target.value }))}
              placeholder={cfg.placeholder}
              style={{
                width: "100%", background: "#2a2a2a", border: "1px solid #2e2e2e",
                borderRadius: 6, padding: "9px 12px", fontSize: 13, color: "#e8e8e8",
                fontFamily: "inherit", outline: "none",
              }}
              onFocus={(e) => { e.target.style.borderColor = "#6c5fff" }}
              onBlur={(e) => { e.target.style.borderColor = "#2e2e2e" }}
              onKeyDown={(e) => { if (e.key === "Enter") handleSubmit() }}
            />
          </div>
        )
      })}

      {/* Divider + Surprise me */}
      <div style={{ height: 1, background: "#252525", margin: "12px 0" }} />
      <div style={{ fontSize: 11, color: "#555555" }}>
        Not sure?{" "}
        <button
          onClick={handleSurpriseMe}
          style={{
            background: "none", border: "none", color: "#6c5fff", fontSize: 11,
            cursor: "pointer", textDecoration: "underline", padding: 0, fontFamily: "inherit",
          }}
        >
          Surprise me
        </button>
        {" "}&mdash; I&apos;ll pick sensible defaults.
      </div>

      {/* Continue button */}
      <button
        onClick={handleSubmit}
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
        Continue &rarr;
      </button>
    </div>
  )
}
