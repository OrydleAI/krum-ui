"use client";

import { ChevronDown, Brain } from "lucide-react";
import { useState, useId } from "react";
import { cn } from "@/lib/utils";

interface ThinkingIndicatorProps {
  content: string;
}

export function ThinkingIndicator({ content }: ThinkingIndicatorProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const contentId = useId();

  return (
    <div className="border rounded-lg bg-muted/50 my-2">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        aria-expanded={isExpanded}
        aria-controls={contentId}
        className={cn(
          "w-full px-3 py-2 flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          "transition-colors"
        )}
      >
        <Brain 
          className="h-4 w-4 animate-pulse motion-reduce:animate-none flex-shrink-0" 
          aria-hidden="true"
        />
        <span>Agent Thinking...</span>
        <ChevronDown
          className={cn(
            "h-4 w-4 ml-auto transition-transform motion-reduce:transition-none",
            isExpanded && "rotate-180"
          )}
          aria-hidden="true"
        />
      </button>
      {isExpanded && (
        <div 
          id={contentId}
          className="px-3 pb-3 text-sm text-muted-foreground border-t pt-2 whitespace-pre-wrap"
          role="region"
          aria-label="Agent thinking process"
        >
          {content}
        </div>
      )}
    </div>
  );
}
