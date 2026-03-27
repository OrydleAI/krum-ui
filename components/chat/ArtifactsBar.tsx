"use client"

import React, { useState, useCallback, useRef, useEffect, useMemo } from "react"
import { FileText, ChevronUp, ArrowRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { useArtifactPanelStore } from "@/lib/stores/artifact-panel-store"
import { useFileSystemStore } from "@/lib/stores/file-system-store"
import { useUIStore } from "@/lib/stores/app-store"
import { AGENT_STYLES, type AgentName } from "@/components/hitl/hitl-tokens"
import {
  triggerLabel,
  fileTypeLabel,
  relativeTime,
} from "@/lib/utils/artifact-utils"
import type { FileNode, FileType } from "@/lib/types/sandbox"

/* ── Data model ────────────────────────────────────────────────── */

interface ArtifactEntry {
  path: string
  name: string
  fileType: FileType
  agentName: AgentName | null
  updatedAt: string | null
  isPendingReview: boolean
}

/* ── Helpers ───────────────────────────────────────────────────── */

/** Recursively collect all file nodes from the tree */
function collectFiles(node: FileNode): FileNode[] {
  const result: FileNode[] = []
  if (node.type === "file") result.push(node)
  if (node.children) {
    for (const child of node.children) result.push(...collectFiles(child))
  }
  return result
}

/* ── Component ─────────────────────────────────────────────────── */

export function ArtifactsBar() {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const barRef = useRef<HTMLDivElement>(null)

  // Artifact panel store
  const isReviewOpen = useArtifactPanelStore((s) => s.isOpen)
  const autoOpenedFilePath = useArtifactPanelStore((s) => s.autoOpenedFilePath)
  const interrupt = useArtifactPanelStore((s) => s.interrupt)

  // File system store
  const fileTrees = useFileSystemStore((s) => s.fileTrees)
  const selectFile = useFileSystemStore((s) => s.selectFile)

  // UI store
  const setActiveTab = useUIStore((s) => s.setActiveTab)

  // Derive agent for review file
  const reviewAgentName: AgentName | null = useMemo(() => {
    const agents = interrupt?.context?.agents
    if (agents && agents.length > 0 && agents[0] in AGENT_STYLES) {
      return agents[0] as AgentName
    }
    return null
  }, [interrupt])

  // Collect all persistent files from all trees
  const persistentFiles = useMemo(() => {
    const files: FileNode[] = []
    for (const tree of fileTrees.values()) {
      const allFiles = collectFiles(tree)
      for (const f of allFiles) {
        if (f.fileType === "persistent") files.push(f)
      }
    }
    return files
  }, [fileTrees])

  // Build merged artifact list
  const artifacts: ArtifactEntry[] = useMemo(() => {
    const entries: ArtifactEntry[] = []
    const pendingPath = isReviewOpen ? autoOpenedFilePath : null
    const alreadySeen = new Set<string>()

    // Pending review file first
    if (pendingPath) {
      entries.push({
        path: pendingPath,
        name: pendingPath.split("/").pop() || pendingPath,
        fileType: "temporary" as FileType,
        agentName: reviewAgentName,
        updatedAt: new Date().toISOString(),
        isPendingReview: true,
      })
      alreadySeen.add(pendingPath)
    }

    // Persistent files
    for (const f of persistentFiles) {
      if (alreadySeen.has(f.path)) {
        // Already added as pending review — mark it pending
        const existing = entries.find((e) => e.path === f.path)
        if (existing) existing.isPendingReview = true
        continue
      }
      entries.push({
        path: f.path,
        name: f.name,
        fileType: (f.fileType ?? "persistent") as FileType,
        agentName: null,
        updatedAt: f.modified ? f.modified.toString() : null,
        isPendingReview: false,
      })
      alreadySeen.add(f.path)
    }

    return entries
  }, [isReviewOpen, autoOpenedFilePath, reviewAgentName, persistentFiles])

  const artifactCount = artifacts.length

  // Close dropdown on outside click
  useEffect(() => {
    if (!isDropdownOpen) return
    const handleClick = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClick)
    return () => document.removeEventListener("mousedown", handleClick)
  }, [isDropdownOpen])

  const handleSelectEntry = useCallback(
    (entry: ArtifactEntry) => {
      selectFile(entry.path)
      setActiveTab("files")
      setIsDropdownOpen(false)
    },
    [selectFile, setActiveTab],
  )

  const handleReviewClick = useCallback(() => {
    if (autoOpenedFilePath) {
      selectFile(autoOpenedFilePath)
      setActiveTab("files")
    }
  }, [autoOpenedFilePath, selectFile, setActiveTab])

  const toggleDropdown = useCallback(() => {
    setIsDropdownOpen((prev) => !prev)
  }, [])

  // Hide bar when nothing to show
  if (artifactCount === 0 && !isReviewOpen) return null

  const reviewLabel =
    isReviewOpen && interrupt
      ? `${triggerLabel(interrupt.trigger)} Changes`
      : ""

  return (
    <div ref={barRef} className="relative shrink-0 border-t border-border/50 bg-muted">
      <div className="flex items-center gap-2 px-2.5 py-1.5">
        {/* Artifacts pill */}
        <button
          type="button"
          onClick={toggleDropdown}
          className={cn(
            "flex items-center gap-1.5 rounded-md border border-border/60 bg-card px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-card/80 hover:text-foreground",
            isDropdownOpen && "bg-card/80 text-foreground",
          )}
        >
          <FileText className="h-3 w-3 shrink-0" />
          <span className="font-medium">Artifacts</span>
          <span className="rounded-full bg-muted px-1.5 py-px text-[10px] font-medium leading-none">
            {artifactCount}
          </span>
          <ChevronUp
            className={cn(
              "h-2.5 w-2.5 shrink-0 transition-transform",
              !isDropdownOpen && "rotate-180",
            )}
          />
        </button>

        {/* Divider */}
        {isReviewOpen && autoOpenedFilePath && (
          <div className="h-3.5 w-px bg-border/60 shrink-0" />
        )}

        {/* Review Changes button */}
        {isReviewOpen && autoOpenedFilePath && interrupt && (
          <button
            type="button"
            onClick={handleReviewClick}
            className="flex items-center gap-1.5 rounded-md border border-green-800/60 bg-green-950/30 px-2.5 py-1 text-[11px] font-medium text-green-400 transition-colors hover:bg-green-950/50"
          >
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            {reviewLabel}
          </button>
        )}
      </div>

      {/* Dropdown — opens upward */}
      {isDropdownOpen && (
        <div className="absolute bottom-full left-0 mb-1 ml-2 w-80 rounded-lg border border-border bg-card shadow-xl z-50 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-2 border-b border-border/50">
            <span className="text-[11px] font-medium text-muted-foreground">
              Project artifacts
            </span>
            <span className="text-[10px] text-muted-foreground/70">
              {artifactCount} {artifactCount === 1 ? "file" : "files"}
            </span>
          </div>

          {/* File list */}
          <div className="max-h-64 overflow-y-auto">
            {artifacts.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                No artifacts yet
              </div>
            ) : (
              artifacts.map((entry, idx) => (
                <ArtifactRow
                  key={entry.path}
                  entry={entry}
                  onSelect={handleSelectEntry}
                  isLast={idx === artifacts.length - 1}
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/* ── Artifact row ──────────────────────────────────────────────── */

function ArtifactRow({
  entry,
  onSelect,
  isLast,
}: {
  entry: ArtifactEntry
  onSelect: (entry: ArtifactEntry) => void
  isLast: boolean
}) {
  const agentStyle = entry.agentName ? AGENT_STYLES[entry.agentName] : null
  const agentLabel = agentStyle?.label ?? ""
  const time = relativeTime(entry.updatedAt)
  const meta = [agentLabel, time].filter(Boolean).join(" · ")

  const badgeLabel = entry.isPendingReview
    ? fileTypeLabel("pending_review")
    : fileTypeLabel(entry.fileType)

  return (
    <button
      type="button"
      onClick={() => onSelect(entry)}
      className={cn(
        "group flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-muted/50",
        !isLast && "border-b border-border/30",
      )}
    >
      {/* Agent icon area */}
      <div
        className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md text-[10px] font-bold"
        style={
          agentStyle
            ? { backgroundColor: agentStyle.bg, color: agentStyle.color }
            : { backgroundColor: "var(--muted)", color: "var(--muted-foreground)" }
        }
      >
        {agentStyle ? agentStyle.label.charAt(0) : <FileText className="h-3 w-3" />}
      </div>

      {/* Name + meta */}
      <div className="flex-1 min-w-0">
        <div className="text-xs font-medium text-foreground truncate">{entry.name}</div>
        {meta && (
          <div className="text-[10px] text-muted-foreground truncate">{meta}</div>
        )}
      </div>

      {/* Badge */}
      <span
        className={cn(
          "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium leading-none border",
          entry.isPendingReview
            ? "bg-amber-950/30 text-amber-400 border-amber-800/40"
            : "bg-green-950/30 text-green-400 border-green-800/40",
        )}
      >
        {badgeLabel}
      </span>

      {/* Arrow on hover */}
      <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground/0 group-hover:text-muted-foreground transition-colors" />
    </button>
  )
}
