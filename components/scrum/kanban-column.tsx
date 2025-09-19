"use client"

import { useDroppable } from "@dnd-kit/core"
import { motion } from "framer-motion"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StoryCard } from "./story-card"
import type { Story } from "@/lib/stores/scrum-store"

interface KanbanColumnProps {
  id: string
  title: string
  color: string
  bgColor: string
  stories: Story[]
  onStoryClick: (story: Story) => void
  showAddButton?: boolean
  onAddStory?: () => void
}

export function KanbanColumn({
  id,
  title,
  color,
  bgColor,
  stories,
  onStoryClick,
  showAddButton,
  onAddStory,
}: KanbanColumnProps) {
  const { isOver, setNodeRef } = useDroppable({ id })

  return (
    <div className="flex flex-col h-full min-w-[200px]">
      {/* Column Header */}
      <div className={`bg-muted rounded-t-xl p-3 border-t-4 ${color}`}>
        <div className="flex items-center justify-between">
          <h4 className="font-semibold text-sm truncate">{title}</h4>
          <span className="text-xs text-muted-foreground bg-background px-2 py-1 rounded shrink-0">{stories.length}</span>
        </div>
      </div>

      {/* Column Content */}
      <div
        ref={setNodeRef}
        className={`flex-1 rounded-b-xl p-2 space-y-2 min-h-[200px] transition-colors ${
          isOver ? `${bgColor} border-2 border-dashed border-primary` : "bg-muted/30"
        }`}
      >
        {stories.map((story, index) => (
          <motion.div
            key={story.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
          >
            <StoryCard story={story} onClick={() => onStoryClick(story)} />
          </motion.div>
        ))}

        {/* Add Story Button */}
        {showAddButton && (
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start bg-transparent border-dashed hover:bg-background"
            onClick={onAddStory}
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Story
          </Button>
        )}

        {/* Empty State */}
        {stories.length === 0 && !showAddButton && (
          <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">Drop stories here</div>
        )}
      </div>
    </div>
  )
}
