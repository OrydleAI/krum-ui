"use client"

import React from "react"
import dynamic from "next/dynamic"
import { AlertTriangle, FolderOpen } from "lucide-react"
import { SandboxFileExplorer } from "@/components/file-system/sandbox-file-explorer"
import { ScrumTab } from "./scrum-tab"
import { PreviewTab } from "./preview-tab"

const LazyArchTab = dynamic(
  () => import("./arch-tab").then((mod) => mod.ArchTab),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Loading Arch tab...
      </div>
    ),
  }
)

type TabId = "files" | "scrum" | "arch" | "preview"

interface ChatRightPanelProps {
  activeTab: TabId
  setActiveTab: (tab: TabId) => void
  isRuntimeDisabled: boolean
  sandboxId?: string | null
  projectId?: number | null
  detectedPreviewPort?: number | null
}

const TAB_ITEMS: { id: TabId; label: string }[] = [
  { id: "files", label: "Files" },
  { id: "scrum", label: "Scrum" },
  { id: "arch", label: "Arch" },
  { id: "preview", label: "Preview" },
]

function RuntimeDisabledBanner() {
  return (
    <div className="mb-2 rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>Sandbox-dependent features are disabled in this environment.</span>
      </div>
    </div>
  )
}

export const ChatRightPanel = React.memo<ChatRightPanelProps>(function ChatRightPanel({
  activeTab,
  setActiveTab,
  isRuntimeDisabled,
  sandboxId,
  projectId,
  detectedPreviewPort,
}) {
  return (
    <div className="flex flex-col overflow-hidden border-l border-border flex-1 min-w-0 p-2">
      {/* Tab navigation */}
      <div className="flex w-full bg-muted text-muted-foreground h-9 items-center justify-center rounded-lg p-[3px] shrink-0 mb-2">
        {TAB_ITEMS.map((tab) => (
          <button
            key={tab.id}
            className={`flex-1 h-[calc(100%-1px)] items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] disabled:pointer-events-none disabled:opacity-50 inline-flex ${
              activeTab === tab.id
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Files tab */}
      {activeTab === "files" && (
        <div className="flex h-full min-h-0 flex-col">
          {isRuntimeDisabled && <RuntimeDisabledBanner />}
          <div className="flex-1 overflow-hidden min-h-0">
            {isRuntimeDisabled ? (
              <div className="flex items-center justify-center h-full">
                <div className="text-center space-y-2 max-w-sm">
                  <FolderOpen className="h-12 w-12 mx-auto text-muted-foreground/50" />
                  <p className="text-sm text-muted-foreground">
                    Files view is disabled because sandbox runtime is turned off.
                  </p>
                </div>
              </div>
            ) : sandboxId ? (
              <SandboxFileExplorer sandboxId={sandboxId} className="h-full" />
            ) : (
              <div className="flex items-center justify-center h-full">
                <div className="text-center space-y-2">
                  <FolderOpen className="h-12 w-12 mx-auto text-muted-foreground/50" />
                  <p className="text-sm text-muted-foreground">
                    No sandbox connected to this project
                  </p>
                  <p className="text-xs text-muted-foreground/70">
                    Create a Daytona sandbox for this project to view files
                  </p>
                  {process.env.NODE_ENV === "development" && (
                    <p className="text-xs text-muted-foreground/50 mt-4">
                      Debug: sandbox_id = {JSON.stringify(sandboxId)}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Scrum tab */}
      {activeTab === "scrum" && (
        <div className="flex h-full min-h-0 flex-col">
          {isRuntimeDisabled && <RuntimeDisabledBanner />}
          <div className="flex-1 overflow-hidden min-h-0">
            <ScrumTab />
          </div>
        </div>
      )}

      {/* Preview tab */}
      {activeTab === "preview" && (
        <div className="flex h-full min-h-0 flex-col">
          {isRuntimeDisabled && <RuntimeDisabledBanner />}
          <div className="flex-1 overflow-hidden min-h-0">
            {isRuntimeDisabled ? (
              <div className="flex items-center justify-center h-full">
                <div className="text-center space-y-2 max-w-sm">
                  <p className="text-sm text-muted-foreground">
                    Preview is unavailable while sandbox runtime is disabled.
                  </p>
                </div>
              </div>
            ) : (
              <PreviewTab sandboxId={sandboxId} detectedPort={detectedPreviewPort} />
            )}
          </div>
        </div>
      )}

      {/* Arch tab */}
      {activeTab === "arch" && (
        <div className="flex-1 overflow-hidden min-h-0">
          <LazyArchTab projectId={projectId ?? null} />
        </div>
      )}
    </div>
  )
})
