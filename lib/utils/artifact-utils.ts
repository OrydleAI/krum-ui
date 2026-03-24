import type { MCQTrigger, MCQQuestion, MCQClarificationInterrupt } from "@/lib/types/agent-state"
import type { AgentName } from "@/components/hitl/hitl-tokens"
import { AGENT_STYLES } from "@/components/hitl/hitl-tokens"

/**
 * Converts a MCQTrigger value to a human-readable display label.
 * Derives purely from the trigger string — no hardcoded lookup table.
 * "code_review" → "Code Review", "doc_review" → "Doc Review"
 */
export const triggerLabel = (trigger: MCQTrigger | string): string =>
  trigger
    .split("_")
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")

/**
 * Returns the first key of AGENT_STYLES as the default AgentName.
 * Used when interrupt.context.agents is empty or undefined.
 * Derived from the type — never a hardcoded string.
 */
export const defaultAgentName = (): AgentName =>
  Object.keys(AGENT_STYLES)[0] as AgentName

/**
 * Given an ArtifactDecision and the interrupt's questions, finds the matching
 * option label by normalizing both sides to lowercase with underscores.
 * Falls back to triggerLabel(decision) if no match found.
 */
export const findOptionLabel = (
  decision: string,
  questions: MCQQuestion[],
): string => {
  const normalized = decision.toLowerCase().replace(/\s+/g, "_")
  for (const q of questions) {
    const match = q.options.find(
      o => o.label.toLowerCase().replace(/\s+/g, "_") === normalized,
    )
    if (match) return match.label
  }
  return triggerLabel(decision)
}

/**
 * Given an ArtifactDecision and the interrupt's questions, finds the matching
 * option ID for building MCQAnswer payloads.
 * Returns undefined if no match — caller must handle this case.
 */
export const findOptionId = (
  decision: string,
  questions: MCQQuestion[],
): string | undefined => {
  const normalized = decision.toLowerCase().replace(/\s+/g, "_")
  for (const q of questions) {
    const match = q.options.find(
      o => o.label.toLowerCase().replace(/\s+/g, "_") === normalized,
    )
    if (match) return match.id
  }
  return undefined
}

/**
 * Risk level map derived from MCQTrigger values.
 * Extend by adding MCQTrigger values — never by hardcoding strings.
 */
export const TRIGGER_RISK = {
  code_review: "LOW",
  doc_review: "LOW",
  plan_review: "LOW",
  risky_op: "HIGH",
  blocked: "HIGH",
  error: "HIGH",
  clarification: "LOW",
} as const satisfies Partial<Record<MCQTrigger, "LOW" | "HIGH" | "CRITICAL">>

export type RiskLevel = (typeof TRIGGER_RISK)[keyof typeof TRIGGER_RISK]

/**
 * Returns lines added/removed counts by parsing a unified diff string.
 * Pure function — no side effects, no hardcoded numbers.
 */
export const parseDiffStats = (diff: string): { added: number; removed: number } => ({
  added: diff.split("\n").filter(l => l.startsWith("+") && !l.startsWith("+++")).length,
  removed: diff.split("\n").filter(l => l.startsWith("-") && !l.startsWith("---")).length,
})

/**
 * Derives the active file path, diff string, and old content from interrupt context.
 * All access through this function — no direct property access scattered across components.
 */
export const getActiveFileData = (
  interrupt: MCQClarificationInterrupt,
  activeFileIndex: number,
) => {
  const files = interrupt.context?.files ?? []
  const path = files[activeFileIndex] ?? ""
  const diff = interrupt.context?.diffs?.[path] ?? ""
  const content = interrupt.context?.file_contents?.[path] ?? ""
  return { path, diff, content, files }
}
