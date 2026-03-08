"use client"

import type React from "react"

import { useState } from "react"
import { motion } from "framer-motion"
import { MoreHorizontal, Star, Clock, Users } from "lucide-react"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { formatDistanceToNow } from "date-fns"
import { cn } from "@/lib/utils"

interface Project {
  id: string
  name: string
  description: string
  lastActivity: Date
  status: "active" | "completed" | "archived"
  workflowStep: "brief" | "prd" | "architecture" | "stories" | "implementation"
  progress?: number
  teamSize?: number
  isFavorite?: boolean
}

interface ProjectCardProps {
  project: Project
  variant?: "grid" | "list"
  onClick?: (project: Project) => void
  onFavorite?: (projectId: string) => void
  onArchive?: (projectId: string) => void
  onDelete?: (projectId: string) => void
  className?: string
}

const workflowSteps = {
  brief: { label: "Brief", progress: 20 },
  prd: { label: "PRD", progress: 40 },
  architecture: { label: "Architecture", progress: 60 },
  stories: { label: "Stories", progress: 80 },
  implementation: { label: "Implementation", progress: 100 },
}

const statusConfig = {
  active: { color: "bg-[rgba(76,195,138,0.12)] text-[#4CC38A] border border-[rgba(76,195,138,0.3)]", label: "Active" },
  completed: { color: "bg-[rgba(59,130,246,0.12)] text-[#3B82F6] border border-[rgba(59,130,246,0.3)]", label: "Completed" },
  archived: { color: "bg-[rgba(136,136,136,0.12)] text-[#888888] border border-[rgba(136,136,136,0.3)]", label: "Archived" },
}

export function ProjectCard({
  project,
  variant = "grid",
  onClick,
  onFavorite,
  onArchive,
  onDelete,
  className,
}: ProjectCardProps) {
  const [isHovered, setIsHovered] = useState(false)

  const currentStep = workflowSteps[project.workflowStep]
  const progress = project.progress ?? currentStep.progress
  const status = statusConfig[project.status]

  const handleCardClick = () => {
    onClick?.(project)
  }

  const handleFavorite = (e: React.MouseEvent) => {
    e.stopPropagation()
    onFavorite?.(project.id)
  }

  if (variant === "list") {
    return (
      <motion.div
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.99 }}
        onHoverStart={() => setIsHovered(true)}
        onHoverEnd={() => setIsHovered(false)}
      >
        <Card
          className={cn("cursor-pointer transition-all duration-200 rounded-none", className)}
          onClick={handleCardClick}
        >
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4 flex-1">
                {/* Project Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-semibold text-foreground truncate">{project.name}</h3>
                    <Badge variant="outline" className={status.color}>
                      {status.label}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground truncate">{project.description}</p>
                </div>

                {/* Progress */}
                <div className="flex items-center gap-2 min-w-[120px]">
                  <Progress value={progress} className="flex-1" />
                  <span className="text-xs text-muted-foreground">{progress}%</span>
                </div>

                {/* Metadata */}
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDistanceToNow(project.lastActivity, { addSuffix: true })}
                  </div>
                  {project.teamSize && (
                    <div className="flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      {project.teamSize}
                    </div>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn(
                    "h-8 w-8 p-0 transition-colors",
                    project.isFavorite ? "text-yellow-500" : "text-muted-foreground",
                  )}
                  onClick={handleFavorite}
                >
                  <Star className={cn("h-4 w-4", project.isFavorite && "fill-current")} />
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => onArchive?.(project.id)}>Archive Project</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => onDelete?.(project.id)} className="text-destructive">
                      Delete Project
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    )
  }

  return (
    <motion.div
      whileHover={{ scale: 1.02, y: -2 }}
      whileTap={{ scale: 0.98 }}
      onHoverStart={() => setIsHovered(true)}
      onHoverEnd={() => setIsHovered(false)}
    >
      <Card
        className={cn("cursor-pointer transition-all duration-200 rounded-none", className)}
        onClick={handleCardClick}
      >
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-foreground truncate mb-1">{project.name}</h3>
              <Badge variant="outline" className={status.color}>
                {status.label}
              </Badge>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "h-8 w-8 p-0 transition-colors",
                project.isFavorite ? "text-yellow-500" : "text-muted-foreground",
              )}
              onClick={handleFavorite}
            >
              <Star className={cn("h-4 w-4", project.isFavorite && "fill-current")} />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-0">
          <p className="text-sm text-muted-foreground mb-4 line-clamp-2">{project.description}</p>

          {/* Progress */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-muted-foreground">{currentStep.label}</span>
              <span className="text-xs text-muted-foreground">{progress}%</span>
            </div>
            <Progress value={progress} className="h-2" />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {formatDistanceToNow(project.lastActivity, { addSuffix: true })}
            </div>

            {project.teamSize && (
              <div className="flex items-center gap-1">
                <Users className="h-3 w-3" />
                {project.teamSize} members
              </div>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                  <MoreHorizontal className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onArchive?.(project.id)}>Archive Project</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => onDelete?.(project.id)} className="text-destructive">
                  Delete Project
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
