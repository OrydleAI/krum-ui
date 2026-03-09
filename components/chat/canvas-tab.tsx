"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import { Save, Download, FileText, Users, Layers, Loader2, Circle } from "lucide-react"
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
    <div className="h-full flex flex-col bg-card rounded-lg border border-border">
      {/* Header */}
      <div className="flex items-center bg-popover justify-between p-4 border-b border-border">
        <Tabs value={activeDoc} onValueChange={setActiveDoc}>
          <TabsList>
            {documents.map((doc) => (
              <TabsTrigger key={doc.id} value={doc.id} className="flex items-center gap-2">
                <doc.icon className="h-4 w-4" />
                {doc.label}
                {unsavedDocs.has(doc.id) && (
                  <Circle className="h-2 w-2 fill-current text-orange-400" />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          {hasUnsaved && (
            <span className="text-xs text-muted-foreground">Unsaved</span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleSave}
            disabled={isSaving || !resolvedSandboxId}
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            Save
          </Button>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1">
        <Textarea
          value={fileContents[activeDoc] || ""}
          onChange={(e) => handleContentChange(e.target.value)}
          placeholder={`Start writing your ${documents.find((d) => d.id === activeDoc)?.label.toLowerCase()}...`}
          className="h-full resize-none border-0 rounded-none focus-visible:ring-0"
        />
      </div>
    </div>
  )
}
