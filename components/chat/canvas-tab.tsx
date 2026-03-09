"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import { Save, Download, FileText, Users, Layers, Loader2, Circle, Terminal, FolderOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useProjectStore } from "@/lib/stores/app-store"
import { toast } from "sonner"

const documents = [
  { id: "brief", label: "Project Brief", icon: FileText },
  { id: "prd", label: "PRD", icon: Users },
  { id: "architecture", label: "Architecture", icon: Layers },
] as const

const DOC_PATH_PREFIX = "docs/"
const AUTO_SAVE_DELAY_MS = 2000

interface CanvasTabProps {
  sandboxId?: string | null
}

export function CanvasTab({ sandboxId }: CanvasTabProps) {
  const [activeDoc, setActiveDoc] = useState("brief")
  const [isSaving, setIsSaving] = useState(false)
  const [unsavedDocs, setUnsavedDocs] = useState<Set<string>>(new Set())
  const { fileContents, setFileContent, activeProject } = useProjectStore()
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const resolvedSandboxId = sandboxId ?? activeProject?.sandbox_id

  const saveDocument = useCallback(async (docId: string) => {
    if (!resolvedSandboxId) return

    const content = useProjectStore.getState().fileContents[docId] || ""
    setIsSaving(true)

    try {
      const res = await fetch(`/api/sandbox/${encodeURIComponent(resolvedSandboxId)}/files/write`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: `${DOC_PATH_PREFIX}${docId}.md`, content }),
      })

      const data = await res.json()

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Save failed")
      }

      setUnsavedDocs((prev) => {
        const next = new Set(prev)
        next.delete(docId)
        return next
      })
      toast.success(`${documents.find((d) => d.id === docId)?.label ?? docId} saved`)
    } catch (err) {
      const message = err instanceof Error ? err.message : "Save failed"
      toast.error(message, {
        action: { label: "Retry", onClick: () => saveDocument(docId) },
      })
    } finally {
      setIsSaving(false)
    }
  }, [resolvedSandboxId])

  const handleContentChange = (content: string) => {
    setFileContent(activeDoc, content)
    setUnsavedDocs((prev) => new Set(prev).add(activeDoc))

    // Debounced auto-save
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    const docToSave = activeDoc
    autoSaveTimerRef.current = setTimeout(() => {
      saveDocument(docToSave)
    }, AUTO_SAVE_DELAY_MS)
  }

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    }
  }, [])

  const handleSave = () => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    saveDocument(activeDoc)
  }

  const handleExport = () => {
    const content = fileContents[activeDoc] || ""
    const blob = new Blob([content], { type: "text/markdown" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${activeDoc}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  const hasUnsaved = unsavedDocs.has(activeDoc)

  return (
    <div className="h-full flex flex-col bg-panel rounded-sm border border-border overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-panel shrink-0">
        <Tabs value={activeDoc} onValueChange={setActiveDoc}>
          <TabsList className="h-7 p-0.5">
            {documents.map((doc) => (
              <TabsTrigger
                key={doc.id}
                value={doc.id}
                className="h-6 px-2 text-xs flex items-center gap-1"
              >
                <doc.icon className="h-3 w-3" />
                {doc.label}
                {unsavedDocs.has(doc.id) && (
                  <Circle className="h-2 w-2 fill-current text-orange-400" />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-1.5">
          {/* Placeholder pane buttons — Terminal and File panes not yet implemented */}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            disabled
            title="Terminal pane — coming soon"
          >
            <Terminal className="h-3.5 w-3.5 mr-1" />
            Terminal
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            disabled
            title="File pane — coming soon"
          >
            <FolderOpen className="h-3.5 w-3.5 mr-1" />
            Files
          </Button>

          <div className="w-px h-4 bg-border mx-0.5" />

          {hasUnsaved && (
            <span className="text-xs text-muted-foreground">Unsaved</span>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={handleSave}
            disabled={isSaving || !resolvedSandboxId}
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5 mr-1" />
            )}
            Save
          </Button>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={handleExport}>
            <Download className="h-3.5 w-3.5 mr-1" />
            Export
          </Button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden">
        <Textarea
          value={fileContents[activeDoc] || ""}
          onChange={(e) => handleContentChange(e.target.value)}
          placeholder={`Start writing your ${documents.find((d) => d.id === activeDoc)?.label.toLowerCase()}...`}
          className="h-full w-full resize-none border-0 rounded-none focus-visible:ring-0 bg-transparent text-xs font-mono"
        />
      </div>
    </div>
  )
}
