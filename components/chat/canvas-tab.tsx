"use client"

import { useState } from "react"
import { Save, Download, FileText, Users, Layers, Terminal, FolderOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useProjectStore } from "@/lib/stores/app-store"

const documents = [
  { id: "brief", label: "Project Brief", icon: FileText },
  { id: "prd", label: "PRD", icon: Users },
  { id: "architecture", label: "Architecture", icon: Layers },
] as const

export function CanvasTab() {
  const [activeDoc, setActiveDoc] = useState("brief")
  const { fileContents, setFileContent } = useProjectStore()

  const handleContentChange = (content: string) => {
    setFileContent(activeDoc, content)
  }

  const handleSave = () => {
    console.log("Saving document:", activeDoc)
    // TODO: Implement save functionality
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

          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={handleSave}>
            <Save className="h-3.5 w-3.5 mr-1" />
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
