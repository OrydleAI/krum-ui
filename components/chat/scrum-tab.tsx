"use client"

import { KanbanBoard } from "@/components/scrum/kanban-board"

export function ScrumTab() {
  return (
    <div className="h-full overflow-hidden">
      <KanbanBoard />
    </div>
  )
}
