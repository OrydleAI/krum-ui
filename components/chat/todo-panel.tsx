"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { TodoItem } from "@/lib/types/agent-state";
import { cn } from "@/lib/utils";

interface TodoPanelProps {
  todos: TodoItem[];
}

type FilterTab = "todo" | "done";

// Agent avatar colors — cycle through by index
const AVATAR_COLORS = [
  { bg: "bg-purple-500/20", text: "text-purple-400", letter: "I" },
  { bg: "bg-blue-500/20", text: "text-blue-400", letter: "B" },
  { bg: "bg-orange-500/20", text: "text-orange-400", letter: "Q" },
  { bg: "bg-green-500/20", text: "text-green-400", letter: "E" },
  { bg: "bg-pink-500/20", text: "text-pink-400", letter: "A" },
];

export function TodoPanel({ todos }: TodoPanelProps) {
  const [activeFilter, setActiveFilter] = useState<FilterTab | null>("todo");

  if (!todos || todos.length === 0) return null;

  // Pending + in-progress both go under TODO tab
  const todoItems = todos.filter((t) => t.status === "pending" || t.status === "in_progress");
  const doneTodos = todos.filter((t) => t.status === "completed");

  const filtered =
    activeFilter === "todo"
      ? todoItems
      : activeFilter === "done"
        ? doneTodos
        : [];

  const tabs: { key: FilterTab; label: string; count: number }[] = [
    { key: "todo", label: `TODO (${todoItems.length})`, count: todoItems.length },
    { key: "done", label: "DONE", count: doneTodos.length },
  ];

  const handleTabClick = (key: FilterTab): void => {
    // Toggle: clicking active tab closes the panel
    setActiveFilter((prev) => (prev === key ? null : key));
  };

  const isOpen = activeFilter !== null;

  return (
    <div className="relative shrink-0 border-t border-border bg-panel">
      {/* Filter tabs header — always in flow */}
      <div className="flex items-center gap-4 px-3 py-2 border-b border-border">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => handleTabClick(tab.key)}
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

        {/* Close button on right — only when panel is open */}
        {isOpen && (
          <button
            onClick={() => setActiveFilter(null)}
            className="ml-auto text-muted-foreground hover:text-white transition-colors p-0.5 rounded-sm hover:bg-muted"
            title="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Task list — overlays chat content, doesn't push it */}
      {isOpen && (
        <div className="absolute left-0 right-0 top-full z-20 overflow-y-auto p-2 space-y-1 bg-panel border-b border-border shadow-lg max-h-[240px]">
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
                    "border p-2 rounded-sm flex gap-2 cursor-pointer transition-colors",
                    isDone
                      ? "bg-card border-border opacity-60"
                      : isInProgress
                        ? "bg-primary/5 border-primary/40 hover:border-primary/60"
                        : "bg-card border-border hover:border-muted-foreground/40"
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
                      <div className="flex items-center gap-1.5">
                        {isInProgress && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-primary/15 text-primary text-[10px] font-mono font-medium">
                            <span className="inline-flex h-1 w-1 rounded-full bg-primary animate-pulse" />
                            In progress
                          </span>
                        )}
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
                    </div>
                    <p
                      className={cn(
                        "text-xs leading-tight truncate",
                        isDone ? "line-through text-muted-foreground" : "text-foreground"
                      )}
                    >
                      {todo.content}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
