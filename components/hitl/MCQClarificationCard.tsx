"use client"

import { useState, useCallback, useMemo } from "react"
import type { PreflightInterrupt, MCQQuestion } from "@/lib/types/agent-state"

interface MCQClarificationCardProps {
  interrupt: PreflightInterrupt
  checkpointId: string
  onSubmit: (selections: Record<string, string[]>, checkpointId: string) => void | Promise<void>
}

const FIELD_ICONS: Record<string, string> = {
  tech_stack: "\u2699\ufe0f",
  scope: "\ud83c\udfaf",
  nfr: "\ud83d\udee1\ufe0f",
  ui_style: "\ud83c\udfa8",
}

export function MCQClarificationCard({ interrupt, checkpointId, onSubmit }: MCQClarificationCardProps) {
  const questions = interrupt.questions ?? []
  const [selections, setSelections] = useState<Record<string, string[]>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)

  const toggleOption = useCallback((field: string, optionId: string, allowMultiple: boolean) => {
    setSelections((prev) => {
      const current = prev[field] ?? []

      if (allowMultiple) {
        // "none" and "agent_pick" are exclusive — selecting them clears others
        if (optionId === "none" || optionId === "agent_pick") {
          return { ...prev, [field]: [optionId] }
        }
        // If "none" or "agent_pick" was selected, remove it when picking a real option
        const filtered = current.filter((id) => id !== "none" && id !== "agent_pick")
        const next = filtered.includes(optionId)
          ? filtered.filter((id) => id !== optionId)
          : [...filtered, optionId]
        return { ...prev, [field]: next }
      }

      // Single-select: toggle or replace
      return { ...prev, [field]: current[0] === optionId ? [] : [optionId] }
    })
  }, [])

  const handleSurpriseMe = useCallback(async () => {
    if (isSubmitting) return
    const defaults: Record<string, string[]> = {}
    for (const q of questions) {
      defaults[q.field] = ["agent_pick"]
    }
    setSelections(defaults)
    setIsSubmitting(true)
    try {
      await onSubmit(defaults, checkpointId)
      setIsSubmitted(true)
    } finally {
      setIsSubmitting(false)
    }
  }, [isSubmitting, questions, onSubmit, checkpointId])

  const isValid = useMemo(() => {
    return questions.every((q) => {
      if (!q.required) return true
      const chosen = selections[q.field] ?? []
      return chosen.length > 0
    })
  }, [questions, selections])

  const handleSubmit = useCallback(async () => {
    if (isSubmitting || !isValid) return
    setIsSubmitting(true)
    try {
      await onSubmit(selections, checkpointId)
      setIsSubmitted(true)
    } finally {
      setIsSubmitting(false)
    }
  }, [isSubmitting, isValid, onSubmit, selections, checkpointId])

  if (isSubmitted) {
    return (
      <div style={{ background: "#1a2e20", borderRadius: 8, borderBottomLeftRadius: 2, padding: 14, opacity: 0.7 }}>
        <span style={{ fontSize: 13, color: "#3a9e6a", fontWeight: 500 }}>
          Choices locked in — building the plan...
        </span>
      </div>
    )
  }

  return (
    <div style={{ background: "#212121", borderRadius: 8, borderBottomLeftRadius: 2, padding: 16 }}>
      {/* Header */}
      <p style={{ fontSize: 13, color: "#888888", lineHeight: 1.65, margin: 0, marginBottom: 16, whiteSpace: "pre-line" }}>
        {interrupt.message || "Before I start planning, a few quick choices:"}
      </p>

      {/* Questions */}
      {questions.map((question) => (
        <QuestionBlock
          key={question.field}
          question={question}
          selected={selections[question.field] ?? []}
          onToggle={(optionId) => toggleOption(question.field, optionId, question.allowMultiple)}
        />
      ))}

      {/* Divider + Surprise me */}
      <div style={{ height: 1, background: "#252525", margin: "14px 0" }} />
      <div style={{ fontSize: 11, color: "#555555" }}>
        Not sure?{" "}
        <button
          onClick={handleSurpriseMe}
          disabled={isSubmitting}
          style={{
            background: "none", border: "none", color: "#6c5fff", fontSize: 11,
            cursor: isSubmitting ? "wait" : "pointer", textDecoration: "underline",
            padding: 0, fontFamily: "inherit",
          }}
        >
          Surprise me
        </button>
        {" "}&mdash; the agent picks sensible defaults.
      </div>

      {/* Continue button */}
      <button
        onClick={handleSubmit}
        disabled={isSubmitting || !isValid}
        style={{
          width: "100%", marginTop: 12, padding: 12,
          background: isValid ? "#6c5fff" : "#3a3a3a",
          border: "none", borderRadius: 8,
          fontSize: 14, fontWeight: 500,
          color: isValid ? "white" : "#666666",
          cursor: isSubmitting || !isValid ? "not-allowed" : "pointer",
          fontFamily: "inherit",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          opacity: isSubmitting ? 0.7 : 1,
          transition: "background 0.15s ease",
        }}
      >
        Continue &rarr;
      </button>
    </div>
  )
}

/* ── Question Block ─────────────────────────────────────────── */

function QuestionBlock({
  question,
  selected,
  onToggle,
}: {
  question: MCQQuestion
  selected: string[]
  onToggle: (optionId: string) => void
}) {
  const icon = FIELD_ICONS[question.field] ?? "\u2753"

  return (
    <div style={{ marginBottom: 16 }}>
      {/* Question title */}
      <div style={{
        fontSize: 12, fontWeight: 600, color: "#e8e8e8",
        marginBottom: 8, display: "flex", alignItems: "center", gap: 6,
      }}>
        <span>{icon}</span>
        <span>{question.title}</span>
        {question.allowMultiple && (
          <span style={{ fontSize: 10, color: "#555555", fontWeight: 400 }}>
            (select multiple)
          </span>
        )}
      </div>

      {/* Options grid */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {question.options.map((option) => {
          const isSelected = selected.includes(option.id)
          const isAgentPick = option.id === "agent_pick" || option.id === "none"
          return (
            <button
              key={option.id}
              onClick={() => onToggle(option.id)}
              title={option.description}
              style={{
                padding: "7px 14px",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: isSelected ? 600 : 400,
                cursor: "pointer",
                fontFamily: "inherit",
                border: isSelected
                  ? "1px solid #6c5fff"
                  : "1px solid #2e2e2e",
                background: isSelected
                  ? "#6c5fff18"
                  : "transparent",
                color: isSelected
                  ? "#6c5fff"
                  : isAgentPick
                    ? "#666666"
                    : "#cccccc",
                transition: "all 0.12s ease",
                fontStyle: isAgentPick ? "italic" : "normal",
              }}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
