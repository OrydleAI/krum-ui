"use client";

import React, { useState, useMemo, useCallback } from "react";
import { CheckCircle, Clock, Circle, ChevronUp, ChevronDown, ListTodo } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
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
            className="flex items-start gap-2 p-2 rounded-md bg-muted/30 hover:bg-muted/50 transition-colors"
          >
            {getStatusIcon(todo.status)}
            <span className={`text-sm flex-1 ${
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
    <div className={`border-t bg-background ${className}`}>
      <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            className="w-full justify-between h-12 px-4 text-sm font-medium hover:bg-muted/50"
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
          <div className="border-t">
            <ScrollArea className="max-h-64">
              <div className="p-4 space-y-4">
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
                            className="flex items-start gap-2 p-2 rounded-md bg-muted/20"
                          >
                            {getStatusIcon(todo.status)}
                            <span className="text-sm flex-1 line-through text-muted-foreground">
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
            </ScrollArea>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
});

TodoList.displayName = "TodoList";
