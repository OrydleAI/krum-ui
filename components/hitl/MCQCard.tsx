"use client"

import { useState, useCallback } from "react"
import { ChevronLeft, ChevronRight, ArrowRight, Pencil, X } from "lucide-react"
import { cn } from "@/lib/utils"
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
  const [showCustom, setShowCustom] = useState(false)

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
      setShowCustom(false)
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
      setShowCustom(false)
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
  const shouldShowCustomInput = showCustom || curCustom.trim().length > 0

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
      <div className="bg-green-950/30 rounded-lg rounded-bl-sm px-4 py-3 opacity-70">
        <span className="text-[13px] text-green-500 font-medium">
          ✓ Answers submitted — continuing…
        </span>
      </div>
    )
  }

  /* ── render ───────────────────────────────────────────────── */

  return (
    <div className="bg-[#161616] border border-[#2a2a2a] rounded-xl rounded-bl-sm p-5 max-w-[480px]">
      {/* Header: trigger badge + question title + navigation + close */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6c5fff] mb-1.5">
            {meta.label}
          </div>
          {currentQ && (
            <h3 className="text-[15px] font-medium text-[#e5e5e5] leading-snug m-0">
              {currentQ.title}
              {currentQ.allowMultiple && (
                <span className="text-[11px] text-[#555] font-normal ml-2">
                  (select multiple)
                </span>
              )}
            </h3>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0 mt-0.5">
        {total > 1 && (
          <div className="flex items-center gap-0.5">
            <button
              onClick={goBack}
              disabled={step === 0}
              className="w-6 h-6 flex items-center justify-center rounded hover:bg-[#252525] text-[#666] disabled:opacity-30 disabled:cursor-default transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] text-[#666] font-medium tabular-nums min-w-[3.5rem] text-center select-none">
              {step + 1} of {total}
            </span>
            <button
              onClick={goNext}
              disabled={isLastSlide}
              className="w-6 h-6 flex items-center justify-center rounded hover:bg-[#252525] text-[#666] disabled:opacity-30 disabled:cursor-default transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
          <button
            onClick={handleSurpriseMe}
            disabled={submitting}
            className="w-6 h-6 flex items-center justify-center rounded hover:bg-[#252525] text-[#555] hover:text-[#999] transition-colors disabled:cursor-wait"
            title="Dismiss — agent decides"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Message — show only on first slide */}
      {step === 0 && message && (
        <p className="text-[13px] text-[#888] leading-relaxed m-0 mb-3.5 whitespace-pre-line">
          {message}
        </p>
      )}

      {/* Context panel — show only on first slide */}
      {step === 0 && context && <ContextPanel context={context} />}

      {/* Current question — numbered option rows */}
      {currentQ && (
        <div key={currentQ.field} className="flex flex-col gap-1.5 min-h-[100px]">
          {currentQ.options.map((opt, idx) => {
            const isSelected = curSelected.includes(opt.id)
            return (
              <button
                key={opt.id}
                onClick={() => toggleOption(opt.id)}
                title={opt.description}
                className={cn(
                  "w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] font-normal cursor-pointer border transition-all text-left",
                  isSelected
                    ? "bg-[#252525] border-[#444] text-white"
                    : "bg-transparent border-[#2a2a2a] text-[#999] hover:bg-[#1e1e1e] hover:border-[#333] hover:text-[#ccc]",
                )}
              >
                <span
                  className={cn(
                    "w-5 h-5 rounded-full text-[11px] font-medium flex items-center justify-center shrink-0",
                    isSelected ? "bg-[#6c5fff] text-white" : "bg-[#2a2a2a] text-[#888]",
                  )}
                >
                  {idx + 1}
                </span>
                <span className="flex-1 truncate">{opt.label}</span>
                {isSelected && <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[#888]" />}
              </button>
            )
          })}

          {/* "Something else" row — only when allowCustom */}
          {currentQ.allowCustom && (
            <>
              <button
                onClick={() => setShowCustom(!showCustom)}
                className={cn(
                  "w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] cursor-pointer border transition-all text-left",
                  shouldShowCustomInput
                    ? "bg-[#252525] border-[#444] text-white"
                    : "bg-transparent border-[#2a2a2a] text-[#666] hover:bg-[#1e1e1e] hover:border-[#333] hover:text-[#999]",
                )}
              >
                <span
                  className={cn(
                    "w-5 h-5 rounded-full flex items-center justify-center shrink-0",
                    shouldShowCustomInput ? "bg-[#6c5fff] text-white" : "bg-[#2a2a2a] text-[#888]",
                  )}
                >
                  <Pencil className="w-3 h-3" />
                </span>
                <span className="flex-1">Something else</span>
              </button>
              {shouldShowCustomInput && (
                <input
                  type="text"
                  value={curCustom}
                  onChange={(e) => setCurCustom(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && currentHasAnswer) {
                      isLastSlide ? handleSubmit() : goNext()
                    }
                  }}
                  placeholder="Type your own…"
                  autoFocus
                  className="w-full px-3.5 py-2.5 bg-[#111] border border-[#2a2a2a] focus:border-[#6c5fff55] rounded-lg text-[13px] text-[#d0d0d0] outline-none transition-colors"
                />
              )}
            </>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#252525]">
        {/* Left: back + skip all */}
        <div className="flex items-center gap-3">
          {step > 0 && (
            <button
              onClick={goBack}
              className="text-[12px] text-[#888] hover:text-[#ccc] cursor-pointer bg-transparent border-none p-0 transition-colors"
            >
              ← Back
            </button>
          )}
          <button
            onClick={handleSurpriseMe}
            disabled={submitting}
            className="text-[11px] text-[#6c5fff] hover:text-[#8a82ff] underline cursor-pointer bg-transparent border-none p-0 transition-colors disabled:cursor-wait"
          >
            Skip all — agent decides
          </button>
        </div>

        {/* Right: skip (if optional) + next/submit */}
        <div className="flex items-center gap-2">
          {currentQ && !currentQ.required && (
            <button
              onClick={isLastSlide ? handleSubmit : goNext}
              className="text-[12px] text-[#666] hover:text-[#999] cursor-pointer bg-transparent border-none p-0 transition-colors"
            >
              Skip
            </button>
          )}
          <button
            onClick={isLastSlide ? handleSubmit : goNext}
            disabled={submitting}
            className={cn(
              "px-5 py-2 rounded-lg text-[13px] font-medium border-none cursor-pointer transition-all",
              currentHasAnswer
                ? "bg-[#6c5fff] text-white hover:bg-[#5b4ee0]"
                : "bg-[#2a2a2a] text-[#666]",
              submitting && "opacity-70 cursor-wait",
            )}
          >
            {isLastSlide ? "Submit" : "Next"} →
          </button>
        </div>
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
    <div className="bg-[#1a1a1a] border border-[#2a2a2a] rounded-md p-3 mb-3.5 text-[12px]">
      {/* Summary */}
      {context.summary && (
        <p className="text-[#ccc] m-0 leading-relaxed">{context.summary}</p>
      )}

      {/* Agent tags */}
      {context.agents && context.agents.length > 0 && (
        <div className="flex gap-1.5 mt-2 flex-wrap">
          {context.agents.map((a) => (
            <span
              key={a}
              className="px-2 py-0.5 rounded text-[11px] font-semibold"
              style={{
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
        <div className="mt-2">
          <span className="text-[#888] text-[11px]">Files:</span>
          <div className="mt-1 flex flex-wrap gap-1">
            {context.files.map((f) => (
              <code
                key={f}
                className="px-1.5 py-0.5 rounded-sm text-[11px] bg-[#252525] text-[#aaa]"
              >
                {f}
              </code>
            ))}
          </div>
        </div>
      )}

      {/* Error message */}
      {context.error_message && (
        <div className="mt-2 p-2 bg-[#2a1515] rounded border border-[#c94f4f33]">
          <span className="text-[#c94f4f] text-[11px] font-semibold">Error: </span>
          <span className="text-[#ccc] text-[11px]">{context.error_message}</span>
          {context.failing_agent && (
            <span className="text-[#888] text-[11px]"> ({context.failing_agent})</span>
          )}
        </div>
      )}

      {/* Expandable diffs / file contents */}
      {hasDetail && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-2 bg-transparent border-none text-[#6c5fff] text-[11px] cursor-pointer p-0"
        >
          {expanded ? "▾ Hide details" : "▸ Show details"}
        </button>
      )}

      {expanded && context.diffs && (
        <div className="mt-2">
          {Object.entries(context.diffs).map(([path, diff]) => (
            <div key={path} className="mb-2">
              <code className="text-[11px] text-[#888]">{path}</code>
              <pre className="mt-1 p-2 bg-[#0d0d0d] rounded text-[11px] text-[#ccc] overflow-auto max-h-[200px] whitespace-pre-wrap break-all">
                {diff}
              </pre>
            </div>
          ))}
        </div>
      )}

      {expanded && context.file_contents && !context.diffs && (
        <div className="mt-2">
          {Object.entries(context.file_contents).map(([path, content]) => (
            <div key={path} className="mb-2">
              <code className="text-[11px] text-[#888]">{path}</code>
              <pre className="mt-1 p-2 bg-[#0d0d0d] rounded text-[11px] text-[#ccc] overflow-auto max-h-[200px] whitespace-pre-wrap break-all">
                {content}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
