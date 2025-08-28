"use client"

import type React from "react"

import { useState, useCallback } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Upload, File, X, Github, Link } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

interface UploadedFile {
  id: string
  name: string
  size: number
  type: string
  progress: number
  status: "uploading" | "completed" | "error"
}

interface FileUploadZoneProps {
  onFilesSelected?: (files: File[]) => void
  onGitHubConnect?: (url: string) => void
  acceptedTypes?: string[]
  maxFiles?: number
  maxSize?: number // in MB
  className?: string
}

const defaultAcceptedTypes = [".md", ".txt", ".pdf", ".docx"]

export function FileUploadZone({
  onFilesSelected,
  onGitHubConnect,
  acceptedTypes = defaultAcceptedTypes,
  maxFiles = 10,
  maxSize = 10,
  className,
}: FileUploadZoneProps) {
  const [dragActive, setDragActive] = useState(false)
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([])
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

  const validateFile = (file: File): string | null => {
    if (!acceptedTypes.some((type) => file.name.toLowerCase().endsWith(type))) {
      return `File type not supported. Accepted types: ${acceptedTypes.join(", ")}`
    }
    if (file.size > maxSize * 1024 * 1024) {
      return `File too large. Maximum size: ${maxSize}MB`
    }
    return null
  }

  const processFiles = (files: FileList) => {
    const validFiles: File[] = []
    const errors: string[] = []

    Array.from(files).forEach((file) => {
      const error = validateFile(file)
      if (error) {
        errors.push(`${file.name}: ${error}`)
      } else if (validFiles.length < maxFiles) {
        validFiles.push(file)
      } else {
        errors.push(`Maximum ${maxFiles} files allowed`)
      }
    })

    if (validFiles.length > 0) {
      // Simulate upload process
      const newFiles: UploadedFile[] = validFiles.map((file) => ({
        id: crypto.randomUUID(),
        name: file.name,
        size: file.size,
        type: file.type,
        progress: 0,
        status: "uploading",
      }))

      setUploadedFiles((prev) => [...prev, ...newFiles])

      // Simulate upload progress
      newFiles.forEach((uploadFile) => {
        const interval = setInterval(() => {
          setUploadedFiles((prev) =>
            prev.map((f) => {
              if (f.id === uploadFile.id) {
                const newProgress = Math.min(f.progress + 10, 100)
                return {
                  ...f,
                  progress: newProgress,
                  status: newProgress === 100 ? "completed" : "uploading",
                }
              }
              return f
            }),
          )
        }, 200)

        setTimeout(() => clearInterval(interval), 2000)
      })

      onFilesSelected?.(validFiles)
    }

    if (errors.length > 0) {
      console.error("File upload errors:", errors)
    }
  }

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files)
    }
  }, [])

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files)
    }
  }

  const removeFile = (id: string) => {
    setUploadedFiles((prev) => prev.filter((f) => f.id !== id))
  }

  const handleGitHubConnect = () => {
    if (githubUrl.trim()) {
      onGitHubConnect?.(githubUrl.trim())
      setGithubUrl("")
    }
  }

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 Bytes"
    const k = 1024
    const sizes = ["Bytes", "KB", "MB", "GB"]
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i]
  }

  return (
    <div className={cn("w-full", className)}>
      <Tabs defaultValue="files" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="files">Upload Files</TabsTrigger>
          <TabsTrigger value="github">GitHub</TabsTrigger>
        </TabsList>

        <TabsContent value="files" className="space-y-4">
          {/* Drop Zone */}
          <div
            className={cn(
              "relative border-2 border-dashed rounded-lg p-8 transition-colors text-center",
              dragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
            )}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
          >
            <input
              type="file"
              multiple
              accept={acceptedTypes.join(",")}
              onChange={handleFileInput}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />

            <motion.div animate={{ scale: dragActive ? 1.05 : 1 }} transition={{ duration: 0.2 }}>
              <Upload className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
              <p className="text-lg font-medium mb-2">{dragActive ? "Drop files here" : "Drag and drop files here"}</p>
              <p className="text-sm text-muted-foreground mb-4">or click to browse files</p>
              <p className="text-xs text-muted-foreground">
                Supports: {acceptedTypes.join(", ")} • Max {maxFiles} files • {maxSize}MB each
              </p>
            </motion.div>
          </div>

          {/* File List */}
          <AnimatePresence>
            {uploadedFiles.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="space-y-2"
              >
                <Label>Uploaded Files</Label>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {uploadedFiles.map((file) => (
                    <motion.div
                      key={file.id}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 20 }}
                      className="flex items-center gap-3 p-3 bg-muted rounded-lg"
                    >
                      <File className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{file.name}</p>
                        <p className="text-xs text-muted-foreground">{formatFileSize(file.size)}</p>
                        {file.status === "uploading" && <Progress value={file.progress} className="h-1 mt-1" />}
                      </div>
                      <div className="flex items-center gap-2">
                        {file.status === "completed" && <div className="h-2 w-2 bg-green-500 rounded-full" />}
                        {file.status === "error" && <div className="h-2 w-2 bg-red-500 rounded-full" />}
                        <Button variant="ghost" size="sm" onClick={() => removeFile(file.id)} className="h-6 w-6 p-0">
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </TabsContent>

        <TabsContent value="github" className="space-y-4">
          <div className="space-y-4">
            <div>
              <Label htmlFor="github-url">Repository URL</Label>
              <div className="flex gap-2 mt-2">
                <div className="relative flex-1">
                  <Github className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="github-url"
                    placeholder="https://github.com/username/repository"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <Button onClick={handleGitHubConnect} disabled={!githubUrl.trim()}>
                  <Link className="h-4 w-4 mr-2" />
                  Connect
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              We'll analyze your repository structure and existing documentation to better understand your project
              context.
            </p>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
