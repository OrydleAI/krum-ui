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
    <div className="border border-border rounded-sm bg-muted/30 my-1.5">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        aria-expanded={isExpanded}
        aria-controls={contentId}
        className={cn(
          "w-full px-2.5 py-1.5 flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground",
          "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
          "transition-colors"
        )}
      >
        <Brain 
          className="h-3.5 w-3.5 animate-pulse motion-reduce:animate-none flex-shrink-0" 
          aria-hidden="true"
        />
        <span>Agent Thinking...</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 ml-auto transition-transform motion-reduce:transition-none",
            isExpanded && "rotate-180"
          )}
          aria-hidden="true"
        />
      </button>
      {isExpanded && (
        <div 
          id={contentId}
          className="px-2.5 pb-2.5 text-xs text-muted-foreground border-t border-border pt-2 whitespace-pre-wrap"
          role="region"
          aria-label="Agent thinking process"
        >
          {content}
        </div>
      )}
    </div>
  );
}
