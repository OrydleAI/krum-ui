"use client";

import { useState } from "react";
import { TodoItem } from "@/lib/types/agent-state";
import { cn } from "@/lib/utils";

interface TodoPanelProps {
  todos: TodoItem[];
}

type FilterTab = "todo" | "in_progress" | "done";

// Agent avatar colors — cycle through by index
const AVATAR_COLORS = [
  { bg: "bg-purple-500/20", text: "text-purple-400", letter: "I" },
  { bg: "bg-blue-500/20", text: "text-blue-400", letter: "B" },
  { bg: "bg-orange-500/20", text: "text-orange-400", letter: "Q" },
  { bg: "bg-green-500/20", text: "text-green-400", letter: "E" },
  { bg: "bg-pink-500/20", text: "text-pink-400", letter: "A" },
];

export function TodoPanel({ todos }: TodoPanelProps) {
  const [activeFilter, setActiveFilter] = useState<FilterTab>("todo");

  if (!todos || todos.length === 0) return null;

  const pendingTodos = todos.filter((t) => t.status === "pending");
  const inProgressTodos = todos.filter((t) => t.status === "in_progress");
  const doneTodos = todos.filter((t) => t.status === "completed");

  const filtered =
    activeFilter === "todo"
      ? pendingTodos
      : activeFilter === "in_progress"
        ? inProgressTodos
        : doneTodos;

  const tabs: { key: FilterTab; label: string; count: number }[] = [
    { key: "todo", label: `TODO (${pendingTodos.length})`, count: pendingTodos.length },
    { key: "in_progress", label: "IN-PROG", count: inProgressTodos.length },
    { key: "done", label: "DONE", count: doneTodos.length },
  ];

  return (
    <div className="flex flex-col border-t border-border bg-panel shrink-0 max-h-[280px]">
      {/* Filter tabs header */}
      <div className="flex items-center gap-4 px-3 py-2 border-b border-border">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveFilter(tab.key)}
            className={cn(
              "text-xs font-bold font-mono tracking-wider transition-colors whitespace-nowrap border-b-2 pb-0.5",
              activeFilter === tab.key
                ? "text-white border-primary"
                : "text-muted-foreground hover:text-white border-transparent"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Task list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1 bg-muted/20">
        {filtered.length === 0 ? (
          <div className="py-4 text-center">
            <p className="text-xs text-muted-foreground font-mono">No tasks</p>
          </div>
        ) : (
          filtered.map((todo, index) => {
            const avatar = AVATAR_COLORS[index % AVATAR_COLORS.length];
            const taskId = `TSK-${String(100 + index + 1)}`;
            const isDone = todo.status === "completed";
            const isInProgress = todo.status === "in_progress";

            return (
              <div
                key={`${todo.content?.slice(0, 50)}-${index}`}
                className={cn(
                  "bg-card border border-border p-2 rounded-sm flex gap-2 cursor-pointer hover:border-muted-foreground/40 transition-colors",
                  isDone && "opacity-60"
                )}
              >
                {/* Checkbox */}
                <div className="mt-0.5 shrink-0">
                  <div
                    className={cn(
                      "size-3 rounded-sm border",
                      isDone
                        ? "bg-green-600/30 border-green-600"
                        : isInProgress
                          ? "border-primary bg-primary/10"
                          : "border-muted-foreground"
                    )}
                  />
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start mb-1">
                    <span className="text-[10px] font-mono text-muted-foreground">{taskId}</span>
                    <div
                      className={cn(
                        "size-4 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0",
                        avatar.bg,
                        avatar.text
                      )}
                      title="Agent"
                    >
                      {avatar.letter}
                    </div>
                  </div>
                  <p
                    className={cn(
                      "text-xs leading-tight truncate",
                      isDone ? "line-through text-muted-foreground" : "text-foreground"
                    )}
                  >
                    {todo.content}
                  </p>
                  {isInProgress && (
                    <div className="mt-1 flex items-center gap-1">
                      <span className="inline-flex h-1 w-1 rounded-full bg-primary animate-pulse" />
                      <span className="text-[10px] font-mono text-primary">In progress</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
