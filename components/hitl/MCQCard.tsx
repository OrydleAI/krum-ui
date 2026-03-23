"use client"

import { useState, useCallback } from "react"
import type {
  MCQClarificationInterrupt,
  MCQQuestion,
  MCQAnswer,
  MCQContext,
} from "@/lib/types/agent-state"

/* ── Props ──────────────────────────────────────────────────── */

interface MCQCardProps {
  interrupt: MCQClarificationInterrupt
  checkpointId: string
  onSubmit: (answers: MCQAnswer[], checkpointId: string) => void | Promise<void>
}

/* ── Trigger label — derived from trigger name ───────────────── */

function triggerMeta(trigger: string): { label: string } {
  const label = trigger
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
  return { label }
}

/* ── Main component (slideshow) ─────────────────────────────── */

export function MCQCard({ interrupt, checkpointId, onSubmit }: MCQCardProps) {
  const { questions, trigger, message, context } = interrupt
  const meta = triggerMeta(trigger)
  const total = questions.length

  // Current slide index
  const [step, setStep] = useState(0)
  // Per-question answers stored as we go
  const [answers, setAnswers] = useState<Record<string, { selected: string[]; custom: string }>>({})
  // Current slide selection state
  const [curSelected, setCurSelected] = useState<string[]>([])
  const [curCustom, setCurCustom] = useState("")

  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const currentQ = questions[step] as MCQQuestion | undefined

  /* ── save current answer and advance ──────────────────────── */

  const commitCurrent = useCallback(() => {
    if (!currentQ) return
    setAnswers((prev) => ({
      ...prev,
      [currentQ.field]: { selected: curSelected, custom: curCustom },
    }))
  }, [currentQ, curSelected, curCustom])

  const loadSlide = useCallback((idx: number) => {
    const q = questions[idx]
    if (!q) return
    const saved = answers[q.field]
    setCurSelected(saved?.selected ?? [])
    setCurCustom(saved?.custom ?? "")
  }, [questions, answers])

  const goNext = useCallback(() => {
    commitCurrent()
    if (step < total - 1) {
      const next = step + 1
      setStep(next)
      // Load saved answer for next slide
      const q = questions[next]
      const saved = answers[q.field]
      setCurSelected(saved?.selected ?? [])
      setCurCustom(saved?.custom ?? "")
    }
  }, [commitCurrent, step, total, questions, answers])

  const goBack = useCallback(() => {
    commitCurrent()
    if (step > 0) {
      const prev = step - 1
      setStep(prev)
      const q = questions[prev]
      const saved = answers[q.field]
      setCurSelected(saved?.selected ?? [])
      setCurCustom(saved?.custom ?? "")
    }
  }, [commitCurrent, step, questions, answers])

  /* ── option toggle for current slide ──────────────────────── */

  const toggleOption = useCallback(
    (optionId: string) => {
      if (!currentQ) return
      setCurSelected((prev) => {
        if (currentQ.allowMultiple) {
          if (optionId === "agent_pick" || optionId === "none") return [optionId]
          const filtered = prev.filter((id) => id !== "agent_pick" && id !== "none")
          return filtered.includes(optionId)
            ? filtered.filter((id) => id !== optionId)
            : [...filtered, optionId]
        }
        return prev[0] === optionId ? [] : [optionId]
      })
    },
    [currentQ],
  )

  /* ── has answer for current slide ─────────────────────────── */

  const currentHasAnswer = curSelected.length > 0 || curCustom.trim().length > 0
  const isLastSlide = step === total - 1

  /* ── submit all answers ───────────────────────────────────── */

  const handleSubmit = useCallback(async () => {
    if (submitting) return
    // Merge current slide before submitting
    const finalAnswers: Record<string, { selected: string[]; custom: string }> = {
      ...answers,
      ...(currentQ ? { [currentQ.field]: { selected: curSelected, custom: curCustom } } : {}),
    }
    const payload: MCQAnswer[] = questions.map((q) => ({
      field: q.field,
      selected: finalAnswers[q.field]?.selected ?? [],
      customValue: finalAnswers[q.field]?.custom ?? "",
    }))
    setSubmitting(true)
    try {
      await onSubmit(payload, checkpointId)
      setSubmitted(true)
    } finally {
      setSubmitting(false)
    }
  }, [submitting, answers, currentQ, curSelected, curCustom, questions, onSubmit, checkpointId])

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
      {/* Header: trigger badge + progress */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 4,
        }}
      >
        <span
          style={{
            fontSize: 11,
            color: "#6c5fff",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: 0.5,
          }}
        >
          {meta.label}
        </span>
        {total > 1 && (
          <span style={{ fontSize: 11, color: "#555", fontWeight: 500 }}>
            {step + 1} / {total}
          </span>
        )}
      </div>

      {/* Progress bar */}
      {total > 1 && (
        <div
          style={{
            height: 3,
            background: "#2e2e2e",
            borderRadius: 2,
            marginBottom: 14,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${((step + 1) / total) * 100}%`,
              background: "#6c5fff",
              borderRadius: 2,
              transition: "width 0.25s ease",
            }}
          />
        </div>
      )}

      {/* Message — show only on first slide */}
      {step === 0 && message && (
        <p
          style={{
            fontSize: 13,
            color: "#888888",
            lineHeight: 1.65,
            margin: 0,
            marginBottom: 14,
            whiteSpace: "pre-line",
          }}
        >
          {message}
        </p>
      )}

      {/* Context panel — show only on first slide */}
      {step === 0 && context && <ContextPanel context={context} />}

      {/* Current question */}
      {currentQ && (
        <div key={currentQ.field} style={{ minHeight: 100 }}>
          {/* Question title */}
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "#e8e8e8",
              marginBottom: 10,
              lineHeight: 1.5,
            }}
          >
            {currentQ.title}
            {currentQ.allowMultiple && (
              <span style={{ fontSize: 10, color: "#555555", fontWeight: 400, marginLeft: 6 }}>
                (select multiple)
              </span>
            )}
          </div>

          {/* Option chips */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {currentQ.options.map((opt) => {
              const isSelected = curSelected.includes(opt.id)
              const isSpecial = opt.id === "agent_pick" || opt.id === "none"
              return (
                <button
                  key={opt.id}
                  onClick={() => toggleOption(opt.id)}
                  title={opt.description}
                  style={{
                    padding: "8px 16px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: isSelected ? 600 : 400,
                    cursor: "pointer",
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
          {currentQ.allowCustom && (
            <input
              type="text"
              value={curCustom}
              onChange={(e) => setCurCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && currentHasAnswer) {
                  isLastSlide ? handleSubmit() : goNext()
                }
              }}
              placeholder="Or type your own…"
              style={{
                marginTop: 10,
                width: "100%",
                padding: "8px 12px",
                background: "#181818",
                border: curCustom ? "1px solid #6c5fff55" : "1px solid #2e2e2e",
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
      )}

      {/* Navigation */}
      <div style={{ height: 1, background: "#252525", margin: "14px 0" }} />

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {/* Left: back + surprise me */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {step > 0 && (
            <button
              onClick={goBack}
              style={{
                background: "none",
                border: "none",
                color: "#888",
                fontSize: 12,
                cursor: "pointer",
                padding: 0,
                fontFamily: "inherit",
              }}
            >
              &larr; Back
            </button>
          )}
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
            Skip all &mdash; agent decides
          </button>
        </div>

        {/* Right: next / submit */}
        <button
          onClick={isLastSlide ? handleSubmit : goNext}
          disabled={submitting}
          style={{
            padding: "8px 24px",
            background: currentHasAnswer ? "#6c5fff" : "#3a3a3a",
            border: "none",
            borderRadius: 6,
            fontSize: 13,
            fontWeight: 500,
            color: currentHasAnswer ? "white" : "#666",
            cursor: submitting ? "wait" : "pointer",
            fontFamily: "inherit",
            opacity: submitting ? 0.7 : 1,
            transition: "background 0.15s ease",
          }}
        >
          {isLastSlide ? "Submit" : "Next"} &rarr;
        </button>
      </div>
    </div>
  )
}

/* ── Context Panel ──────────────────────────────────────────── */

const AGENT_COLORS: Record<string, string> = {
  pm:        "#5090c8",
  architect: "#8060c8",
  diagram:   "#3a9e6a",
  engineer:  "#c4882a",
}

function ContextPanel({ context }: { context: MCQContext }) {
  const [expanded, setExpanded] = useState(false)

  const hasDetail =
    context.file_contents || context.diffs || context.error_message

  return (
    <div
      style={{
        background: "#1a1a1a",
        border: "1px solid #2e2e2e",
        borderRadius: 6,
        padding: 12,
        marginBottom: 14,
        fontSize: 12,
      }}
    >
      {/* Summary */}
      {context.summary && (
        <p style={{ color: "#cccccc", margin: 0, lineHeight: 1.6 }}>
          {context.summary}
        </p>
      )}

      {/* Agent tags */}
      {context.agents && context.agents.length > 0 && (
        <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
          {context.agents.map((a) => (
            <span
              key={a}
              style={{
                padding: "2px 8px",
                borderRadius: 4,
                fontSize: 11,
                fontWeight: 600,
                background: `${AGENT_COLORS[a] ?? "#555"}20`,
                color: AGENT_COLORS[a] ?? "#888",
              }}
            >
              {a}
            </span>
          ))}
        </div>
      )}

      {/* File list */}
      {context.files && context.files.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <span style={{ color: "#888888", fontSize: 11 }}>Files:</span>
          <div style={{ marginTop: 4, display: "flex", flexWrap: "wrap", gap: 4 }}>
            {context.files.map((f) => (
              <code
                key={f}
                style={{
                  padding: "2px 6px",
                  borderRadius: 3,
                  fontSize: 11,
                  background: "#252525",
                  color: "#aaaaaa",
                }}
              >
                {f}
              </code>
            ))}
          </div>
        </div>
      )}

      {/* Error message */}
      {context.error_message && (
        <div
          style={{
            marginTop: 8,
            padding: 8,
            background: "#2a1515",
            borderRadius: 4,
            border: "1px solid #c94f4f33",
          }}
        >
          <span style={{ color: "#c94f4f", fontSize: 11, fontWeight: 600 }}>Error: </span>
          <span style={{ color: "#cccccc", fontSize: 11 }}>{context.error_message}</span>
          {context.failing_agent && (
            <span style={{ color: "#888888", fontSize: 11 }}> ({context.failing_agent})</span>
          )}
        </div>
      )}

      {/* Expandable diffs / file contents */}
      {hasDetail && (
        <button
          onClick={() => setExpanded(!expanded)}
          style={{
            marginTop: 8,
            background: "none",
            border: "none",
            color: "#6c5fff",
            fontSize: 11,
            cursor: "pointer",
            padding: 0,
            fontFamily: "inherit",
          }}
        >
          {expanded ? "▾ Hide details" : "▸ Show details"}
        </button>
      )}

      {expanded && context.diffs && (
        <div style={{ marginTop: 8 }}>
          {Object.entries(context.diffs).map(([path, diff]) => (
            <div key={path} style={{ marginBottom: 8 }}>
              <code style={{ fontSize: 11, color: "#888888" }}>{path}</code>
              <pre
                style={{
                  marginTop: 4,
                  padding: 8,
                  background: "#0d0d0d",
                  borderRadius: 4,
                  fontSize: 11,
                  color: "#cccccc",
                  overflow: "auto",
                  maxHeight: 200,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-all",
                }}
              >
                {diff}
              </pre>
            </div>
          ))}
        </div>
      )}

      {expanded && context.file_contents && !context.diffs && (
        <div style={{ marginTop: 8 }}>
          {Object.entries(context.file_contents).map(([path, content]) => (
            <div key={path} style={{ marginBottom: 8 }}>
              <code style={{ fontSize: 11, color: "#888888" }}>{path}</code>
              <pre
                style={{
                  marginTop: 4,
                  padding: 8,
                  background: "#0d0d0d",
                  borderRadius: 4,
                  fontSize: 11,
                  color: "#cccccc",
                  overflow: "auto",
                  maxHeight: 200,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-all",
                }}
              >
                {content}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
