"use client";

import { TodoItem } from "@/lib/types/agent-state";
import { CheckCircle, Circle, Loader2, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";

interface TodoPanelProps {
  todos: TodoItem[];
}

const statusIcons = {
  pending: Circle,
  in_progress: Loader2,
  completed: CheckCircle,
};

export function TodoPanel({ todos }: TodoPanelProps) {
  if (!todos || todos.length === 0) return null;

  return (
    <div className="rounded-lg border bg-card p-4 @container">
      <h3 className="font-semibold mb-3 flex items-center gap-2 text-[clamp(0.875rem,2cqi,1rem)]">
        <ListChecks className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
        <span>Todo List</span>
      </h3>
      <ul className="space-y-2">
        {todos.map((todo, index) => {
          const Icon = statusIcons[todo.status];
          const stableKey = `${todo.content?.slice(0, 50) || `unknown-${index}`}`;
          return (
            <li
              key={stableKey}
              className={cn(
                "flex items-center gap-2 text-sm",
                todo.status === "completed" && "text-muted-foreground line-through"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 flex-shrink-0",
                  todo.status === "in_progress" && "animate-spin motion-reduce:animate-none text-primary",
                  todo.status === "completed" && "text-green-500"
                )}
                aria-hidden="true"
              />
              <span className="flex-1">{todo.content}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
