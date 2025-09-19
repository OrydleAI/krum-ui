"use client"

import { useState } from "react"
import { DndContext, type DragEndEvent, DragOverlay, type DragStartEvent, closestCorners } from "@dnd-kit/core"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { KanbanColumn } from "./kanban-column"
import { StoryCard } from "./story-card"
import { AddStoryModal } from "./add-story-modal"
import { useScrumStore, type Story } from "@/lib/stores/scrum-store"

const columns = [
  { id: "backlog", title: "Backlog", color: "border-t-gray-400", bgColor: "bg-gray-50" },
  { id: "todo", title: "To Do", color: "border-t-blue-400", bgColor: "bg-blue-50" },
  { id: "in-progress", title: "In Progress", color: "border-t-yellow-400", bgColor: "bg-yellow-50" },
  { id: "done", title: "Done", color: "border-t-green-400", bgColor: "bg-green-50" },
] as const

export function KanbanBoard() {
  const [selectedStory, setSelectedStory] = useState<Story | null>(null)
  const [showAddStory, setShowAddStory] = useState(false)

  const { stories, draggedStory, moveStory, setDraggedStory, getStoriesByStatus } = useScrumStore()

  const handleDragStart = (event: DragStartEvent) => {
    const story = stories.find((s) => s.id === event.active.id)
    if (story) {
      setDraggedStory(story)
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setDraggedStory(null)

    if (!over) return

    const storyId = active.id as string
    const newStatus = over.id as Story["status"]

    if (["backlog", "todo", "in-progress", "done"].includes(newStatus)) {
      moveStory(storyId, newStatus)
    }
  }

  return (
    <div className="h-full flex flex-col bg-card rounded-lg border border-border">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border">
        <div className="flex items-center gap-4">
          <h3 className="text-lg font-semibold">Scrum Board</h3>
        </div>

        <div className="flex items-center gap-2">
          {/* Filters */}
          <Button size="sm" onClick={() => setShowAddStory(true)}>
            <Plus className="h-4 w-4 mr-2" />
            Add Story
          </Button>
        </div>
      </div>

      {/* Board */}
      <div className="flex-1 p-4 overflow-hidden">
        <DndContext collisionDetection={closestCorners} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 h-full overflow-x-auto min-w-0">
            {columns.map((column) => (
              <KanbanColumn
                key={column.id}
                id={column.id}
                title={column.title}
                color={column.color}
                bgColor={column.bgColor}
                stories={getStoriesByStatus(column.id)}
                onStoryClick={setSelectedStory}
                showAddButton={column.id === "backlog"}
                onAddStory={() => setShowAddStory(true)}
              />
            ))}
          </div>

          <DragOverlay>{draggedStory ? <StoryCard story={draggedStory} isDragging /> : null}</DragOverlay>
        </DndContext>
      </div>

      {/* Modals */}
      <AddStoryModal open={showAddStory} onOpenChange={setShowAddStory} />
    </div>
  )
}
