"use client"

import { useState } from "react"
import { Save, Download, FileText, Users, Layers } from "lucide-react"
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
    <div className="h-full flex flex-col bg-card rounded-lg border border-border">
      {/* Header */}
      <div className="flex items-center bg-popover justify-between p-4 border-b border-border">
        <Tabs value={activeDoc} onValueChange={setActiveDoc}>
          <TabsList>
            {documents.map((doc) => (
              <TabsTrigger key={doc.id} value={doc.id} className="flex items-center gap-2">
                <doc.icon className="h-4 w-4" />
                {doc.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={handleSave}>
            <Save className="h-4 w-4 mr-2" />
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
