"use client"

import { useState, useCallback, useMemo } from "react"
import type {
  MCQClarificationInterrupt,
  MCQQuestion,
  MCQAnswer,
} from "@/lib/types/agent-state"

/* ── Props ──────────────────────────────────────────────────── */

interface MCQCardProps {
  interrupt: MCQClarificationInterrupt
  checkpointId: string
  onSubmit: (answers: MCQAnswer[], checkpointId: string) => void | Promise<void>
}

/* ── Trigger label / icon ───────────────────────────────────── */

const TRIGGER_META: Record<string, { icon: string; label: string }> = {
  preflight:        { icon: "🚀", label: "Before we begin" },
  conversational:   { icon: "💬", label: "Quick clarification" },
  pm_open_questions:{ icon: "📋", label: "Open questions" },
  blocked:          { icon: "🚧", label: "Action needed" },
  error:            { icon: "⚠️", label: "Something went wrong" },
}

const FIELD_ICONS: Record<string, string> = {
  tech_stack: "⚙️",
  scope:      "🎯",
  nfr:        "🛡️",
  ui_style:   "🎨",
}

/* ── Main component ─────────────────────────────────────────── */

export function MCQCard({ interrupt, checkpointId, onSubmit }: MCQCardProps) {
  const { questions, trigger, message } = interrupt
  const meta = TRIGGER_META[trigger] ?? { icon: "❓", label: "Clarification" }

  // Per-question state: selected option ids
  const [selected, setSelected] = useState<Record<string, string[]>>({})
  // Per-question custom text input
  const [customText, setCustomText] = useState<Record<string, string>>({})
  // Skipped questions
  const [skipped, setSkipped] = useState<Set<string>>(new Set())

  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  /* ── selection helpers ────────────────────────────────────── */

  const toggleOption = useCallback(
    (field: string, optionId: string, allowMultiple: boolean) => {
      // Un-skip when user picks an option
      setSkipped((prev) => {
        if (!prev.has(field)) return prev
        const next = new Set(prev)
        next.delete(field)
        return next
      })

      setSelected((prev) => {
        const current = prev[field] ?? []

        if (allowMultiple) {
          if (optionId === "agent_pick" || optionId === "none") {
            return { ...prev, [field]: [optionId] }
          }
          const filtered = current.filter((id) => id !== "agent_pick" && id !== "none")
          const next = filtered.includes(optionId)
            ? filtered.filter((id) => id !== optionId)
            : [...filtered, optionId]
          return { ...prev, [field]: next }
        }

        // Single select — toggle
        return { ...prev, [field]: current[0] === optionId ? [] : [optionId] }
      })
    },
    [],
  )

  const handleCustomChange = useCallback((field: string, value: string) => {
    setCustomText((prev) => ({ ...prev, [field]: value }))
    // Un-skip
    setSkipped((prev) => {
      if (!prev.has(field)) return prev
      const next = new Set(prev)
      next.delete(field)
      return next
    })
  }, [])

  const handleSkip = useCallback((field: string) => {
    setSkipped((prev) => {
      const next = new Set(prev)
      if (next.has(field)) {
        next.delete(field)
      } else {
        next.add(field)
      }
      return next
    })
    // Clear selections for skipped question
    setSelected((prev) => ({ ...prev, [field]: [] }))
    setCustomText((prev) => ({ ...prev, [field]: "" }))
  }, [])

  /* ── build answers ────────────────────────────────────────── */

  const buildAnswers = useCallback((): MCQAnswer[] => {
    return questions.map((q) => ({
      field: q.field,
      selected: skipped.has(q.field) ? ["agent_pick"] : (selected[q.field] ?? []),
      customValue: skipped.has(q.field) ? "" : (customText[q.field] ?? ""),
    }))
  }, [questions, selected, customText, skipped])

  /* ── validation ───────────────────────────────────────────── */

  const isValid = useMemo(() => {
    return questions.every((q) => {
      if (!q.required || skipped.has(q.field)) return true
      const sel = selected[q.field] ?? []
      const custom = (customText[q.field] ?? "").trim()
      return sel.length > 0 || custom.length > 0
    })
  }, [questions, selected, customText, skipped])

  /* ── submit ───────────────────────────────────────────────── */

  const handleSubmit = useCallback(async () => {
    if (submitting || !isValid) return
    setSubmitting(true)
    try {
      await onSubmit(buildAnswers(), checkpointId)
      setSubmitted(true)
    } finally {
      setSubmitting(false)
    }
  }, [submitting, isValid, buildAnswers, onSubmit, checkpointId])

  const handleSurpriseMe = useCallback(async () => {
    if (submitting) return
    const defaults: MCQAnswer[] = questions.map((q) => ({
      field: q.field,
      selected: ["agent_pick"],
      customValue: "",
    }))
    setSubmitting(true)
    try {
      await onSubmit(defaults, checkpointId)
      setSubmitted(true)
    } finally {
      setSubmitting(false)
    }
  }, [submitting, questions, onSubmit, checkpointId])

  /* ── submitted state ──────────────────────────────────────── */

  if (submitted) {
    return (
      <div
        style={{
          background: "#1a2e20",
          borderRadius: 8,
          borderBottomLeftRadius: 2,
          padding: 14,
          opacity: 0.7,
        }}
      >
        <span style={{ fontSize: 13, color: "#3a9e6a", fontWeight: 500 }}>
          ✓ Answers submitted — continuing…
        </span>
      </div>
    )
  }

  /* ── render ───────────────────────────────────────────────── */

  return (
    <div
      style={{
        background: "#212121",
        borderRadius: 8,
        borderBottomLeftRadius: 2,
        padding: 16,
        maxWidth: 560,
      }}
    >
      {/* Trigger badge + message */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          marginBottom: 4,
          fontSize: 11,
          color: "#6c5fff",
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: 0.5,
        }}
      >
        <span>{meta.icon}</span>
        <span>{meta.label}</span>
      </div>
      <p
        style={{
          fontSize: 13,
          color: "#888888",
          lineHeight: 1.65,
          margin: 0,
          marginBottom: 16,
          whiteSpace: "pre-line",
        }}
      >
        {message}
      </p>

      {/* Questions */}
      {questions.map((q) => (
        <QuestionBlock
          key={q.field}
          question={q}
          selected={selected[q.field] ?? []}
          customValue={customText[q.field] ?? ""}
          isSkipped={skipped.has(q.field)}
          onToggle={(id) => toggleOption(q.field, id, q.allowMultiple)}
          onCustomChange={(v) => handleCustomChange(q.field, v)}
          onSkip={() => handleSkip(q.field)}
        />
      ))}

      {/* Divider + surprise-me */}
      <div style={{ height: 1, background: "#252525", margin: "14px 0" }} />
      <div style={{ fontSize: 11, color: "#555555" }}>
        Not sure?{" "}
        <button
          onClick={handleSurpriseMe}
          disabled={submitting}
          style={{
            background: "none",
            border: "none",
            color: "#6c5fff",
            fontSize: 11,
            cursor: submitting ? "wait" : "pointer",
            textDecoration: "underline",
            padding: 0,
            fontFamily: "inherit",
          }}
        >
          Surprise me
        </button>
        {" "}&mdash; the agent picks sensible defaults.
      </div>

      {/* Submit */}
      <button
        onClick={handleSubmit}
        disabled={submitting || !isValid}
        style={{
          width: "100%",
          marginTop: 12,
          padding: 12,
          background: isValid ? "#6c5fff" : "#3a3a3a",
          border: "none",
          borderRadius: 8,
          fontSize: 14,
          fontWeight: 500,
          color: isValid ? "white" : "#666666",
          cursor: submitting || !isValid ? "not-allowed" : "pointer",
          fontFamily: "inherit",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          opacity: submitting ? 0.7 : 1,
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
  customValue,
  isSkipped,
  onToggle,
  onCustomChange,
  onSkip,
}: {
  question: MCQQuestion
  selected: string[]
  customValue: string
  isSkipped: boolean
  onToggle: (optionId: string) => void
  onCustomChange: (value: string) => void
  onSkip: () => void
}) {
  const icon = FIELD_ICONS[question.field] ?? "❓"

  return (
    <div style={{ marginBottom: 16, opacity: isSkipped ? 0.45 : 1, transition: "opacity 0.15s ease" }}>
      {/* Title row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 8,
        }}
      >
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: "#e8e8e8",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span>{icon}</span>
          <span>{question.title}</span>
          {question.allowMultiple && (
            <span style={{ fontSize: 10, color: "#555555", fontWeight: 400 }}>
              (select multiple)
            </span>
          )}
        </div>
        {!question.required && (
          <button
            onClick={onSkip}
            style={{
              background: "none",
              border: "none",
              fontSize: 10,
              color: isSkipped ? "#6c5fff" : "#555555",
              cursor: "pointer",
              padding: "2px 6px",
              fontFamily: "inherit",
              textDecoration: isSkipped ? "underline" : "none",
            }}
          >
            {isSkipped ? "unskip" : "skip"}
          </button>
        )}
      </div>

      {/* Option chips */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {question.options.map((opt) => {
          const isSelected = selected.includes(opt.id)
          const isSpecial = opt.id === "agent_pick" || opt.id === "none"
          return (
            <button
              key={opt.id}
              onClick={() => onToggle(opt.id)}
              disabled={isSkipped}
              title={opt.description}
              style={{
                padding: "7px 14px",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: isSelected ? 600 : 400,
                cursor: isSkipped ? "default" : "pointer",
                fontFamily: "inherit",
                border: isSelected ? "1px solid #6c5fff" : "1px solid #2e2e2e",
                background: isSelected ? "#6c5fff18" : "transparent",
                color: isSelected ? "#6c5fff" : isSpecial ? "#666666" : "#cccccc",
                fontStyle: isSpecial ? "italic" : "normal",
                transition: "all 0.12s ease",
              }}
            >
              {opt.label}
            </button>
          )
        })}
      </div>

      {/* Custom input */}
      {question.allowCustom && !isSkipped && (
        <input
          type="text"
          value={customValue}
          onChange={(e) => onCustomChange(e.target.value)}
          placeholder="Or type your own…"
          style={{
            marginTop: 8,
            width: "100%",
            padding: "8px 12px",
            background: "#181818",
            border: customValue ? "1px solid #6c5fff55" : "1px solid #2e2e2e",
            borderRadius: 6,
            fontSize: 12,
            color: "#d0d0d0",
            fontFamily: "inherit",
            outline: "none",
            boxSizing: "border-box",
            transition: "border-color 0.15s ease",
          }}
        />
      )}
    </div>
  )
}
