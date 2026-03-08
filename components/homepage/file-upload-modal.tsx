"use client"

import type React from "react"

import { useState, useCallback } from "react"
import { motion } from "framer-motion"
import { Upload, Github, File, X } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface FileUploadModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function FileUploadModal({ open, onOpenChange }: FileUploadModalProps) {
  const [dragActive, setDragActive] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [githubUrl, setGithubUrl] = useState("")

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true)
    } else if (e.type === "dragleave") {
      setDragActive(false)
    }
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const newFiles = Array.from(e.dataTransfer.files).filter((file) =>
        [".md", ".txt", ".pdf", ".docx"].some((ext) => file.name.toLowerCase().endsWith(ext)),
      )
      setFiles((prev) => [...prev, ...newFiles])
    }
  }, [])

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files).filter((file) =>
        [".md", ".txt", ".pdf", ".docx"].some((ext) => file.name.toLowerCase().endsWith(ext)),
      )
      setFiles((prev) => [...prev, ...newFiles])
    }
  }

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-panel border-border">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">Upload Project Files</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Add existing documentation, requirements, or connect your GitHub repository
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="files" className="w-full">
          <TabsList className="grid w-full grid-cols-2 bg-muted/40 h-8 rounded-sm p-0.5">
            <TabsTrigger value="files" className="text-xs rounded-sm h-7">Upload Files</TabsTrigger>
            <TabsTrigger value="github" className="text-xs rounded-sm h-7">GitHub</TabsTrigger>
          </TabsList>

          <TabsContent value="files" className="space-y-3 mt-3">
            {/* File drop zone */}
            <div
              className={`relative border border-dashed rounded-sm p-6 transition-colors ${
                dragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
              }`}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
            >
              <div className="text-center">
                <Upload className="mx-auto h-8 w-8 text-muted-foreground mb-3" />
                <p className="text-xs text-muted-foreground mb-1">Drag and drop files here, or click to browse</p>
                <p className="text-[10px] text-muted-foreground/60">Supports: .md, .txt, .pdf, .docx</p>
              </div>
              <input
                type="file"
                multiple
                accept=".md,.txt,.pdf,.docx"
                onChange={handleFileInput}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            {/* File list */}
            {files.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Selected Files</Label>
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {files.map((file, index) => (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex items-center justify-between p-2 bg-muted/40 rounded-sm border border-border"
                    >
                      <div className="flex items-center gap-2">
                        <File className="h-3 w-3 text-muted-foreground" />
                        <span className="text-xs truncate">{file.name}</span>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => removeFile(index)} className="h-5 w-5 p-0 text-muted-foreground hover:text-foreground">
                        <X className="h-3 w-3" />
                      </Button>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="github" className="space-y-3 mt-3">
            <div className="space-y-1.5">
              <Label htmlFor="github-url" className="text-xs text-muted-foreground">Repository URL</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Github className="absolute left-3 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                  <Input
                    id="github-url"
                    placeholder="https://github.com/username/repository"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                <Button variant="outline" className="h-8 text-xs">Connect</Button>
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground">
              We'll analyze your repository structure and existing documentation
            </p>
          </TabsContent>
        </Tabs>

        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => onOpenChange(false)}>Continue</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
