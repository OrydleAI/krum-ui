"use client"

import React, { useCallback } from "react"
import { Plus, X, Terminal as TerminalIcon, ChevronDown, ChevronUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useTerminalStore } from "@/lib/stores/terminal-store"
import { TerminalInstance } from "./terminal-instance"

interface TerminalPanelProps {
  projectId: number
  /** Called when user clicks + to create a terminal (parent handles the API call) */
  onCreateTerminal: () => void
}

/**
 * Full terminal panel with tab bar and xterm instances.
 * Renders below the main chat area in a resizable panel.
 */
export function TerminalPanel({ projectId, onCreateTerminal }: TerminalPanelProps) {
  const tabs = useTerminalStore((s) => s.tabs)
  const activeTabId = useTerminalStore((s) => s.activeTabId)
  const isOpen = useTerminalStore((s) => s.isOpen)
  const setActiveTab = useTerminalStore((s) => s.setActiveTab)
  const removeTab = useTerminalStore((s) => s.removeTab)
  const toggleOpen = useTerminalStore((s) => s.toggleOpen)

  const tabEntries = Object.values(tabs)

  const handleCloseTab = useCallback(
    (e: React.MouseEvent, sessionId: string) => {
      e.stopPropagation()
      removeTab(sessionId)
    },
    [removeTab],
  )

  if (tabEntries.length === 0 && !isOpen) return null

  return (
    <div className="flex flex-col h-full bg-[#1a1b26] border-t border-border">
      {/* Tab bar */}
      <div className="flex items-center gap-0.5 px-2 py-1 bg-[#13141f] border-b border-border min-h-[36px]">
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-muted-foreground hover:text-foreground"
          onClick={toggleOpen}
          aria-label={isOpen ? "Collapse terminal" : "Expand terminal"}
        >
          {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </Button>

        <TerminalIcon className="h-3.5 w-3.5 text-muted-foreground ml-1" />
        <span className="text-xs text-muted-foreground ml-1 mr-2 select-none">Terminal</span>

        {tabEntries.map((tab) => (
          <button
            key={tab.session.session_id}
            onClick={() => setActiveTab(tab.session.session_id)}
            className={cn(
              "flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-xs transition-colors",
              tab.session.session_id === activeTabId
                ? "bg-[#1a1b26] text-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-[#1a1b26]/50",
            )}
          >
            <span className="truncate max-w-[120px]">{tab.session.title}</span>
            {tab.session.status === "closed" && (
              <span className="text-[10px] text-red-400">(closed)</span>
            )}
            <X
              className="h-3 w-3 opacity-50 hover:opacity-100"
              onClick={(e) => handleCloseTab(e, tab.session.session_id)}
            />
          </button>
        ))}

        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-muted-foreground hover:text-foreground ml-1"
          onClick={onCreateTerminal}
          aria-label="New terminal"
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Terminal content area */}
      {isOpen && (
        <div className="flex-1 overflow-hidden">
          {tabEntries.map((tab) => (
            <div
              key={tab.session.session_id}
              className={cn(
                "h-full w-full",
                tab.session.session_id === activeTabId ? "block" : "hidden",
              )}
            >
              <TerminalInstance
                projectId={projectId}
                sessionId={tab.session.session_id}
              />
            </div>
          ))}
          {tabEntries.length === 0 && (
            <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
              No terminals open. Click + to create one.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
