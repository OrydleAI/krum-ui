"use client"

import { useDraggable } from "@dnd-kit/core"
import { motion } from "framer-motion"
import { GripVertical } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { Story } from "@/lib/stores/scrum-store"

interface StoryCardProps {
  story: Story
  onClick?: () => void
  isDragging?: boolean
}

export function StoryCard({ story, onClick, isDragging = false }: StoryCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging: isBeingDragged,
  } = useDraggable({
    id: story.id,
  })

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined

  return (
    <motion.div
      ref={setNodeRef}
      style={style}
      {...attributes}
      className={`bg-background rounded-lg border border-border shadow-sm cursor-pointer transition-all duration-200 ${
        isBeingDragged || isDragging ? "shadow-lg scale-105 rotate-2 z-50" : "hover:shadow-md hover:scale-[1.02]"
      }`}
      onClick={onClick}
      whileHover={{ scale: isDragging ? 1.05 : 1.02 }}
      whileTap={{ scale: 0.98 }}
    >
      {/* Drag Handle */}
      <div {...listeners} className="flex items-center justify-between p-3 pb-2 cursor-grab active:cursor-grabbing">
        <div className="flex items-center gap-2">
          <GripVertical className="h-4 w-4 text-muted-foreground" />
        </div>
      </div>

      {/* Content */}
      <div className="px-3 pb-3">
        <h5 className="font-medium text-sm mb-2 line-clamp-2">{story.title}</h5>
        <p className="text-xs text-muted-foreground mb-3 line-clamp-2">{story.description}</p>

        {/* Tags */}
        {story.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {story.tags.slice(0, 3).map((tag) => (
              <Badge key={tag} variant="secondary" className="text-xs">
                {tag}
              </Badge>
            ))}
            {story.tags.length > 3 && (
              <Badge variant="secondary" className="text-xs">
                +{story.tags.length - 3}
              </Badge>
            )}
          </div>
        )}
      </div>
    </motion.div>
  )
}
