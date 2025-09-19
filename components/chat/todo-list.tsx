"use client";

import React, { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { CheckCircle, Clock, Circle, ChevronUp, ChevronDown, ListTodo } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { TodoItem } from "@/lib/types/agent-state";

interface TodoListProps {
  todos: TodoItem[];
  className?: string;
}

/**
 * Todo List Component following Deep Agents patterns
 * Bottom-positioned with drop-up for task history
 * Real-time updates from agent workflows via LangGraph stream
 */
export const TodoList = React.memo<TodoListProps>(({ todos, className = "" }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const todoRef = useRef<HTMLDivElement>(null);

  // Handle click outside to close
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (todoRef.current && !todoRef.current.contains(event.target as Node)) {
        setIsExpanded(false);
      }
    };

    if (isExpanded) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExpanded]);

  // Group todos by status following Deep Agents pattern
  const groupedTodos = useMemo(() => {
    return {
      pending: todos.filter(t => t.status === "pending"),
      in_progress: todos.filter(t => t.status === "in_progress"),
      completed: todos.filter(t => t.status === "completed"),
    };
  }, [todos]);

  // Get status icon following Deep Agents pattern
  const getStatusIcon = useCallback((status: TodoItem["status"]) => {
    switch (status) {
      case "completed":
        return <CheckCircle size={16} className="text-green-500" />;
      case "in_progress":
        return <Clock size={16} className="text-blue-500" />;
      default:
        return <Circle size={16} className="text-muted-foreground" />;
    }
  }, []);

  // Count active todos (pending + in_progress)
  const activeTodoCount = groupedTodos.pending.length + groupedTodos.in_progress.length;
  const completedCount = groupedTodos.completed.length;

  if (todos.length === 0) {
    return null;
  }

  const renderTodoGroup = (title: string, todoItems: TodoItem[], isVisible: boolean = true) => {
    if (todoItems.length === 0 || !isVisible) return null;

    return (
      <div className="space-y-2">
        <h4 className="text-sm font-medium text-muted-foreground">{title}</h4>
        {todoItems.map((todo, index) => (
          <div
            key={`${todo.status}_${todo.id}_${index}`}
            className="flex items-start gap-2 p-2 rounded-md bg-muted/30 hover:bg-muted/50 transition-colors max-w-full overflow-hidden"
          >
            <div className="flex-shrink-0 mt-0.5">
              {getStatusIcon(todo.status)}
            </div>
            <span className={`text-sm break-words leading-relaxed flex-1 min-w-0 overflow-hidden ${
              todo.status === "completed" ? "line-through text-muted-foreground" : ""
            }`}>
              {todo.content}
            </span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div ref={todoRef} className={`relative bg-background ${className}`}>
      <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            className="w-full justify-between h-12 px-4 text-sm font-medium hover:bg-muted/50 border-b"
          >
            <div className="flex items-center gap-2">
              <ListTodo size={16} />
              <span>Tasks</span>
              {activeTodoCount > 0 && (
                <span className="bg-blue-500 text-white text-xs px-2 py-0.5 rounded-full">
                  {activeTodoCount}
                </span>
              )}
              {completedCount > 0 && (
                <span className="bg-green-500 text-white text-xs px-2 py-0.5 rounded-full">
                  {completedCount} done
                </span>
              )}
            </div>
            {isExpanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </Button>
        </CollapsibleTrigger>
        
        <CollapsibleContent>
          <div className="absolute top-full left-0 right-0 bg-background border border-border rounded-b-lg shadow-lg z-50 max-w-full overflow-hidden">
            <div className="max-h-64 overflow-y-auto scrollbar-thin scrollbar-thumb-muted-foreground scrollbar-track-muted">
              <div className="p-4 space-y-4 max-w-full overflow-hidden">
                {/* Active tasks (in_progress first, then pending) */}
                {renderTodoGroup("In Progress", groupedTodos.in_progress)}
                {renderTodoGroup("Pending", groupedTodos.pending)}
                
                {/* Completed tasks with toggle */}
                {completedCount > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-medium text-muted-foreground">
                        Completed ({completedCount})
                      </h4>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowCompleted(!showCompleted)}
                        className="h-6 px-2 text-xs"
                      >
                        {showCompleted ? "Hide" : "Show"}
                      </Button>
                    </div>
                    {showCompleted && (
                      <div className="space-y-1">
                        {groupedTodos.completed.map((todo, index) => (
                          <div
                            key={`completed_${todo.id}_${index}`}
                            className="flex items-start gap-2 p-2 rounded-md bg-muted/20 max-w-full overflow-hidden"
                          >
                            <div className="flex-shrink-0 mt-0.5">
                              {getStatusIcon(todo.status)}
                            </div>
                            <span className="text-sm line-through text-muted-foreground break-words leading-relaxed flex-1 min-w-0 overflow-hidden">
                              {todo.content}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                
                {activeTodoCount === 0 && completedCount === 0 && (
                  <div className="text-center py-4 text-muted-foreground">
                    <ListTodo size={24} className="mx-auto mb-2 opacity-50" />
                    <p className="text-sm">No active tasks</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
});

TodoList.displayName = "TodoList";
