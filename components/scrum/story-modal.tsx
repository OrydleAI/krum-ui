"use client"

import { useState } from "react"
import { Edit, Trash2, Calendar, User, Tag } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import { useScrumStore, type Story } from "@/lib/stores/scrum-store"

interface StoryModalProps {
  story: Story | null
  onClose: () => void
}

export function StoryModal({ story, onClose }: StoryModalProps) {
  const { deleteStory } = useScrumStore()
  const [isDeleting, setIsDeleting] = useState(false)

  if (!story) return null

  const handleDelete = async () => {
    setIsDeleting(true)
    // Simulate API call
    await new Promise((resolve) => setTimeout(resolve, 500))
    deleteStory(story.id)
    setIsDeleting(false)
    onClose()
  }

  const getPriorityColor = (priority: Story["priority"]) => {
    switch (priority) {
      case "high":
        return "bg-red-100 text-red-800 border-red-200"
      case "medium":
        return "bg-yellow-100 text-yellow-800 border-yellow-200"
      case "low":
        return "bg-green-100 text-green-800 border-green-200"
    }
  }

  const getStatusColor = (status: Story["status"]) => {
    switch (status) {
      case "backlog":
        return "bg-gray-100 text-gray-800"
      case "todo":
        return "bg-blue-100 text-blue-800"
      case "in-progress":
        return "bg-yellow-100 text-yellow-800"
      case "done":
        return "bg-green-100 text-green-800"
    }
  }

  return (
    <Dialog open={!!story} onOpenChange={() => onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <DialogTitle className="text-xl mb-2">{story.title}</DialogTitle>
              <div className="flex items-center gap-2 mb-4">
                <Badge className={getPriorityColor(story.priority)}>{story.priority} priority</Badge>
                <Badge variant="outline" className={getStatusColor(story.status)}>
                  {story.status.replace("-", " ")}
                </Badge>
                <Badge variant="outline">{story.points} story points</Badge>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm">
                <Edit className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleDelete}
                disabled={isDeleting}
                className="text-destructive hover:text-destructive bg-transparent"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-6">
          {/* Description */}
          <div>
            <h4 className="font-medium mb-2">Description</h4>
            <p className="text-muted-foreground leading-relaxed">{story.description}</p>
          </div>

          <Separator />

          {/* Details */}
          <div className="grid grid-cols-2 gap-6">
            {/* Assignee */}
            <div>
              <h4 className="font-medium mb-2 flex items-center gap-2">
                <User className="h-4 w-4" />
                Assignee
              </h4>
              {story.assignee ? (
                <div className="flex items-center gap-2">
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="bg-primary text-primary-foreground">
                      {story.assignee
                        .split(" ")
                        .map((n) => n[0])
                        .join("")}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-sm">{story.assignee}</span>
                </div>
              ) : (
                <span className="text-sm text-muted-foreground">Unassigned</span>
              )}
            </div>

            {/* Dates */}
            <div>
              <h4 className="font-medium mb-2 flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                Timeline
              </h4>
              <div className="space-y-1 text-sm text-muted-foreground">
                <div>Created: {new Date(story.createdAt).toLocaleDateString()}</div>
                <div>Updated: {new Date(story.updatedAt).toLocaleDateString()}</div>
              </div>
            </div>
          </div>

          {/* Tags */}
          {story.tags.length > 0 && (
            <>
              <Separator />
              <div>
                <h4 className="font-medium mb-2 flex items-center gap-2">
                  <Tag className="h-4 w-4" />
                  Tags
                </h4>
                <div className="flex flex-wrap gap-2">
                  {story.tags.map((tag) => (
                    <Badge key={tag} variant="secondary">
                      {tag}
                    </Badge>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
