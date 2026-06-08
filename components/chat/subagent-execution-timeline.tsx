"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Bot, Clock, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { SubAgent, ToolCall } from "@/lib/types/agent-state";
import { ThinkingIndicator } from "./thinking-indicator";
import { ToolCallBox } from "./tool-call-box";
import { isThinkToolCall, getThinkingContent } from "@/lib/utils/subagent-events";

/** A single chronological event inside a subagent timeline */
export type TimelineEvent =
  | { id: string; type: "message"; content: string; sourceNode?: string }
  | { id: string; type: "tool"; toolCall: ToolCall }
  | { id: string; type: "output"; content: string };

interface SubagentExecutionTimelineProps {
  subAgent: SubAgent;
  /** Single chronological list of all events (text, tools, output interleaved) */
  events: TimelineEvent[];
  onSelectSubAgent?: (subAgent: SubAgent) => void;
  isSelected?: boolean;
}

function getStatusIcon(status: SubAgent["status"]): React.ReactNode {
  switch (status) {
    case "completed":
      return <CheckCircle className="h-4 w-4 text-green-500" />;
    case "error":
      return <AlertCircle className="h-4 w-4 text-red-500" />;
    case "interrupted":
      return <AlertCircle className="h-4 w-4 text-orange-500" />;
    case "active":
      return <Loader2 className="h-4 w-4 text-blue-500 animate-spin" />;
    default:
      return <Clock className="h-4 w-4 text-muted-foreground" />;
  }
}

export const SubagentExecutionTimeline = React.memo<SubagentExecutionTimelineProps>(
  ({ subAgent, events, onSelectSubAgent, isSelected = false }) => {
    const [isExpanded, setIsExpanded] = useState(subAgent.status === "active");

    const taskPrompt = useMemo(() => {
      if (typeof subAgent.input === "string") return subAgent.input;
      if (subAgent.input && typeof subAgent.input === "object") {
        const record = subAgent.input as Record<string, unknown>;
        if (typeof record.description === "string") return record.description;
        if (typeof record.instructions === "string") return record.instructions;
      }
      return "";
    }, [subAgent.input]);

    const hasOutput = events.some(e => e.type === "output");

    return (
      <div className={`rounded-md border ${isSelected ? "border-primary/60" : "border-zinc-700"} bg-zinc-950 text-white`}>
        <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              className="w-full h-auto justify-between px-3 py-2 hover:bg-zinc-900 text-white"
              onClick={() => {
                if (onSelectSubAgent) {
                  onSelectSubAgent(subAgent);
                }
              }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <Bot className="h-4 w-4 text-zinc-300" />
                <span className="truncate text-sm font-medium">{subAgent.subAgentName}</span>
                {hasOutput ? <CheckCircle className="h-4 w-4 text-green-500" /> : getStatusIcon(subAgent.status)}
              </div>
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </div>
            </Button>
          </CollapsibleTrigger>

          <CollapsibleContent>
            <div className="border-t border-zinc-800 px-3 py-3 space-y-3">
              {taskPrompt && (
                <div className="rounded-md border bg-zinc-900 text-white/90 border-zinc-700 px-2 py-2">
                  <div className="text-[11px] uppercase tracking-wide text-zinc-400 mb-1">Task</div>
                  <div className="text-xs whitespace-pre-wrap max-h-40 overflow-y-auto pr-1">{taskPrompt}</div>
                </div>
              )}

              {events.length > 0 && (
                <div className="space-y-2">
                  {events.map((event) => {
                    if (event.type === "message") {
                      return (
                        <div key={event.id} className="rounded-md border border-zinc-700 bg-zinc-900/60 px-2 py-2">
                          <div className="text-[11px] uppercase tracking-wide text-zinc-400 mb-1">
                            {event.sourceNode || subAgent.subAgentName}
                          </div>
                          <div className="text-xs whitespace-pre-wrap max-h-40 overflow-y-auto pr-1">
                            {event.content}
                          </div>
                        </div>
                      );
                    }

                    if (event.type === "output") {
                      return (
                        <div key={event.id} className="rounded-md border bg-zinc-900 text-white/90 border-zinc-700 px-2 py-2">
                          <div className="text-[11px] uppercase tracking-wide text-zinc-400 mb-1">Output</div>
                          <div className="text-xs whitespace-pre-wrap max-h-60 overflow-y-auto pr-1">{event.content}</div>
                        </div>
                      );
                    }

                    return isThinkToolCall(event.toolCall) ? (
                      <ThinkingIndicator
                        key={event.id}
                        content={getThinkingContent(event.toolCall)}
                      />
                    ) : (
                      <ToolCallBox key={event.id} toolCall={event.toolCall} />
                    );
                  })}
                </div>
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    );
  },
);

SubagentExecutionTimeline.displayName = "SubagentExecutionTimeline";
