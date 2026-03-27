import type { MCQTrigger, MCQQuestion, MCQClarificationInterrupt } from "@/lib/types/agent-state"
import type { AgentName } from "@/components/hitl/hitl-tokens"
import { AGENT_STYLES } from "@/components/hitl/hitl-tokens"
import type { ArtifactDecision } from "@/lib/stores/artifact-panel-store"

/** All recognised decision IDs — used to filter backend options */
const KNOWN_DECISIONS = new Set<string>(["approve", "reject", "request_changes"])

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
 * View type map derived from MCQTrigger values.
 * "diff" → show unified diff; "content" → show file content only.
 */
export const TRIGGER_VIEW_TYPE = {
  code_review: "diff",
  doc_review: "content",
  plan_review: "content",
  risky_op: "diff",
  blocked: "content",
  error: "content",
  clarification: "content",
} as const satisfies Partial<Record<MCQTrigger, "diff" | "content">>

export type ViewType = "diff" | "content"

/**
 * Derives whether the file viewer should show a diff or plain content.
 * Reads from the TRIGGER_VIEW_TYPE map; falls back to "content".
 */
export const deriveViewType = (trigger: MCQTrigger | string): ViewType =>
  (TRIGGER_VIEW_TYPE as Record<string, ViewType>)[trigger] ?? "content"

/**
 * Derives valid action buttons from the interrupt's own questions.
 * Reads option IDs from the first question and keeps only those that
 * map to a known ArtifactDecision. Fully dynamic — the backend is the
 * single source of truth; no hardcoded trigger→actions map.
 * Falls back to ["approve", "request_changes"] when no options match.
 */
export const deriveActions = (
  interrupt: MCQClarificationInterrupt,
): ArtifactDecision[] => {
  const options = interrupt.questions?.[0]?.options ?? []
  const matched = options
    .map(o => o.id)
    .filter((id): id is ArtifactDecision => KNOWN_DECISIONS.has(id))
  return matched.length > 0 ? matched : ["approve", "request_changes"]
}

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
 *
 * Resilient: if `context.files` is absent / empty but `file_contents` or `diffs`
 * have keys, we derive the file list from those maps so content still renders.
 */
export const getActiveFileData = (
  interrupt: MCQClarificationInterrupt,
  activeFileIndex: number,
) => {
  const ctx = interrupt.context
  const filesFromContext  = ctx?.files ?? []
  const filesFromDiffs    = Object.keys(ctx?.diffs ?? {})
  const filesFromContents = Object.keys(ctx?.file_contents ?? {})

  // Prefer context.files, fall back to diffs keys, then file_contents keys
  const files = filesFromContext.length > 0
    ? filesFromContext
    : filesFromDiffs.length > 0
      ? filesFromDiffs
      : filesFromContents

  const path = files[activeFileIndex] ?? ""
  const diff = ctx?.diffs?.[path] ?? ""
  const content = ctx?.file_contents?.[path] ?? ""
  return { path, diff, content, files }
}

/**
 * Human-readable label for a FileType value.
 * "pending_review" → "Pending review"
 * "persistent"     → "Persistent"
 * "temporary"      → "Temporary"
 * Derived — never hardcoded in components.
 */
export const fileTypeLabel = (fileType: string): string =>
  fileType
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase())

/**
 * Returns a human-readable relative time string.
 * Derived from timestamp — never hardcoded.
 */
export const relativeTime = (isoString: string | null): string => {
  if (!isoString) return ""
  const diff = Date.now() - new Date(isoString).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return "just now"
  if (mins < 60) return `${mins} min ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}
