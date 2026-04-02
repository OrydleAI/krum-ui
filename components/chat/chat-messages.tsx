"use client"

import React, { useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button"
import { Copy, User, Bot } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import type { MessageExecutionContext, SubAgent, ToolCall } from "@/lib/types/agent-state"
import { Message } from "@langchain/langgraph-sdk"
import type { SubagentStream } from "@langchain/langgraph-sdk/react"
import { extractStringFromMessageContent } from "@/lib/utils"
import { MarkdownContent } from "./markdown-content"
import { ToolCallBox } from "./tool-call-box";
import { AgentLabel } from "./agent-label";
import { ThinkingIndicator } from "./thinking-indicator";
import { SubagentExecutionTimeline, type TimelineEvent } from "./subagent-execution-timeline";
import { toast } from "sonner";
import {
  isTaskToolCall,
  isThinkToolCall,
  getThinkingContent,
  normalizeNodeName,
  toSubAgent,
} from "@/lib/utils/subagent-events";

interface ChatMessageProps {
  message: Message;
  toolCalls: ToolCall[];
  sdkSubagents?: SubagentStream[];
  nestedMessages?: Array<{
    id: string;
    content: string;
    sourceNode?: string;
    parentTaskId?: string;
    toolCalls: ToolCall[];
  }>;
  messageMetadata?: {
    streamMetadata?: Record<string, unknown>;
  };
  executionContext?: MessageExecutionContext;
  showAvatar: boolean;
  showAgentLabel?: boolean;
  onSelectSubAgent: (subAgent: SubAgent) => void;
  selectedSubAgent: SubAgent | null;
  /** Subgraph checkpoint messages for reload reconstruction (keyed by tool call ID) */
  subgraphMessages?: Map<string, Message[]>;
}

export const ChatMessage = React.memo<ChatMessageProps>(
  ({ message, toolCalls, sdkSubagents = [], nestedMessages = [], messageMetadata, executionContext, showAvatar, showAgentLabel = true, onSelectSubAgent, selectedSubAgent, subgraphMessages }) => {
    const isUser = message.type === "human";
    const messageContent = extractStringFromMessageContent(message);
    const hasContent = messageContent && messageContent.trim() !== "";
    const hasToolCalls = toolCalls.length > 0;
    
    // Detect message source from stream metadata first, then fallback to message fields
    const streamNode = messageMetadata?.streamMetadata?.langgraph_node;
    const rawAgentName =
      (typeof streamNode === "string" && streamNode) ||
      executionContext?.sourceNode ||
      ((message as any).name as string | undefined) ||
      ((message as any).agent as string | undefined) ||
      "supervisor";
    const agentType = normalizeNodeName(rawAgentName) || "supervisor";
    const isSupervisorMessage =
      !isUser && (agentType === "supervisor" || !executionContext?.parentTaskId);

    const taskCalls = useMemo(
      () => toolCalls.filter(isTaskToolCall),
      [toolCalls],
    );
    const thinkToolCalls = useMemo(
      () => toolCalls.filter(isThinkToolCall),
      [toolCalls],
    );
    const subAgents = useMemo(() => {
      return taskCalls.map(toSubAgent);
    }, [taskCalls]);

    const timelineData = useMemo(() => {
      const consumedToolCallIds = new Set<string>();
      const timelines: Array<{
        subAgent: SubAgent;
        /** Single chronological list of all events (text, tools, output interleaved) */
        events: TimelineEvent[];
      }> = [];

      if (subAgents.length > 0) {
        // SDK status lookup (more accurate than tool-call-based status)
        const sdkStatusById = new Map<string, SubAgent["status"]>();
        for (const sdkSub of sdkSubagents) {
          sdkStatusById.set(sdkSub.id,
            sdkSub.status === "error" ? "error"
              : sdkSub.status === "running" ? "active"
              : sdkSub.status === "complete" ? "completed"
              : "pending"
          );
        }

        const timelinesByTaskId = new Map<string, {
          subAgent: SubAgent;
          /** Chronological events: text + tool calls interleaved per-message */
          events: TimelineEvent[];
          seenToolCallIds: Set<string>;
        }>();

        for (const subAgent of subAgents) {
          const sdkStatus = sdkStatusById.get(subAgent.id);
          if (sdkStatus) subAgent.status = sdkStatus;

          consumedToolCallIds.add(subAgent.id);
          timelinesByTaskId.set(subAgent.id, {
            subAgent,
            events: [],
            seenToolCallIds: new Set<string>(),
          });
        }

        // Route nestedMessages to the correct subagent timeline.
        // Build a SINGLE chronological event list: for each nestedMessage,
        // add its text content THEN its tool calls (preserving execution order).
        for (const nested of nestedMessages) {
          const parentTaskId =
            nested.parentTaskId && timelinesByTaskId.has(nested.parentTaskId)
              ? nested.parentTaskId
              : undefined;
          if (!parentTaskId) continue;
          const entry = timelinesByTaskId.get(parentTaskId);
          if (!entry) continue;

          // Add text content event
          if (nested.content.trim().length > 0) {
            entry.events.push({
              id: `${nested.id}-message`,
              type: "message",
              content: nested.content,
              sourceNode: nested.sourceNode,
            });
          }

          // Add tool call events (in order, deduped + merged)
          for (const tc of nested.toolCalls) {
            if (isTaskToolCall(tc)) continue;
            if (entry.seenToolCallIds.has(tc.id)) {
              // Merge: update existing event in-place
              const existingIdx = entry.events.findIndex(
                e => e.type === "tool" && e.toolCall.id === tc.id,
              );
              if (existingIdx >= 0) {
                const existing = (entry.events[existingIdx] as { type: "tool"; toolCall: ToolCall }).toolCall;
                if (tc.result && !existing.result) existing.result = tc.result;
                if (tc.status === "completed" || tc.status === "error") existing.status = tc.status;
                if (tc.args && Object.keys(tc.args as object).length > 0 && (!existing.args || Object.keys(existing.args as object).length === 0)) {
                  existing.args = tc.args;
                }
              }
            } else {
              entry.seenToolCallIds.add(tc.id);
              entry.events.push({
                id: `tool-${tc.id}`,
                type: "tool",
                toolCall: tc,
              });
            }
            consumedToolCallIds.add(tc.id);
          }
        }

        // Build final timelines.
        // Detect the subagent's final response: the LAST text message whose content
        // matches subAgent.output. Re-tag it as "output" type so the timeline
        // component renders it distinctly at the end.
        for (const entry of timelinesByTaskId.values()) {
          const subAgentResult = typeof entry.subAgent.output === "string"
            ? entry.subAgent.output.trim()
            : undefined;

          if (subAgentResult) {
            // Find the last "message" event matching the output and remove it
            // (to avoid showing it twice — once inline, once as output box)
            for (let i = entry.events.length - 1; i >= 0; i -= 1) {
              const evt = entry.events[i];
              if (evt.type === "message" && evt.content.trim() === subAgentResult) {
                entry.events.splice(i, 1);
                break;
              }
            }
            // Always add output at the end (works both during streaming and after reload)
            entry.events.push({
              id: `${entry.subAgent.id}-output`,
              type: "output",
              content: subAgentResult,
            });
          }

          timelines.push({
            subAgent: entry.subAgent,
            events: entry.events,
          });
        }
      }

      return { timelines, consumedToolCallIds };
    }, [nestedMessages, sdkSubagents, subAgents]);

    const copyMessage = async (content: string) => {
      try {
        await navigator.clipboard.writeText(content)
        toast.success("Copied to clipboard!", {
          duration: 2000,
        })
      } catch (err) {
        toast.error("Failed to copy message", {
          duration: 2000,
        })
      }
    }
    
    const subAgentsString = useMemo(() => {
      return JSON.stringify(subAgents);
    }, [subAgents]);

    const selectedSubAgentRef = useRef<SubAgent | null>(selectedSubAgent);
    selectedSubAgentRef.current = selectedSubAgent;
    const lastSyncedSubAgentSignatureRef = useRef<string | null>(null);

    useEffect(() => {
      const currentSelected = selectedSubAgentRef.current;
      if (!currentSelected) return;

      const fresh = subAgents.find(
        (subAgent: SubAgent) => subAgent.id === currentSelected.id,
      );
      if (!fresh) return;

      const signature = JSON.stringify({
        id: fresh.id,
        status: fresh.status,
        input: fresh.input,
        output: fresh.output,
      });

      if (lastSyncedSubAgentSignatureRef.current === signature) return;
      lastSyncedSubAgentSignatureRef.current = signature;
      onSelectSubAgent(fresh);
    }, [onSelectSubAgent, subAgentsString]);

    return (
      <div
            className={`flex gap-2.5 group ${isUser ? "flex-row-reverse" : ""}`}
          >
            <div className={`flex-shrink-0 mt-0.5 ${!showAvatar ? "invisible" : ""}`}>
              {isUser ? (
                <div className="h-7 w-7 rounded-sm bg-primary/10 flex items-center justify-center">
                  <User className="h-3.5 w-3.5 text-primary" />
                </div>
              ) : (
                <div className="h-7 w-7 rounded-sm bg-muted flex items-center justify-center">
                  <Bot className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
              )}
            </div>
        {/* Message Content */}
            <div className={`flex flex-col ${isUser ? "items-end" : "items-start"} min-w-0 max-w-[72%]`}>
              {/* Agent Label - show for AI messages */}
              {!isUser && showAgentLabel && (
                <div className="flex items-center gap-2 mb-1">
                  <AgentLabel agent={agentType} />
                  <span className="text-[10px] text-muted-foreground">
                    {(message as any).created_at ? formatDistanceToNow(new Date((message as any).created_at), { addSuffix: true }) : ""}
                  </span>
                </div>
              )}
              
              {/* Message Bubble - Only show if there's actual content (Deep Agents pattern) */}
              {hasContent && (
                <div
                  className={`relative px-3 py-2 rounded-sm text-xs ${
                    isUser
                      ? "bg-primary text-primary-foreground"
                      : isSupervisorMessage
                        ? "bg-panel text-foreground border border-border"
                        : "bg-muted/60 text-foreground"
                  }`}
                >
                  <div className={isUser ? "whitespace-pre-wrap leading-relaxed" : ""}>
                    {isUser ? (
                      messageContent
                    ) : (
                      <MarkdownContent content={messageContent} />
                    )}
                  </div>

                  {/* Copy Button */}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="absolute -top-7 right-0 opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6 p-0"
                    onClick={() => copyMessage(messageContent)}
                  >
                    <Copy className="h-3 w-3" />
                  </Button>
                </div>
              )}
              
              {!isUser && timelineData.timelines.length > 0 && (
                <div className="mt-2 w-full space-y-2">
                  {timelineData.timelines.map((timeline) => (
                    <SubagentExecutionTimeline
                      key={`${timeline.subAgent.id}-${timeline.subAgent.subAgentName}`}
                      subAgent={timeline.subAgent}
                      events={timeline.events}
                      onSelectSubAgent={onSelectSubAgent}
                      isSelected={selectedSubAgent?.id === timeline.subAgent.id}
                    />
                  ))}
                </div>
              )}

              {/* Standalone thinking indicators (when not attached to a subagent timeline) */}
              {!isUser && thinkToolCalls.length > 0 && (
                <div className="mt-2 w-full">
                  {thinkToolCalls
                    .filter((toolCall) => !timelineData.consumedToolCallIds.has(toolCall.id))
                    .map((toolCall) => (
                      <ThinkingIndicator
                        key={toolCall.id}
                        content={getThinkingContent(toolCall)}
                      />
                    ))}
                </div>
              )}
              
          {hasToolCalls && (
            <div className="mt-2 space-y-2 w-full">
              {toolCalls.map((toolCall: ToolCall) => {
                if (timelineData.consumedToolCallIds.has(toolCall.id)) return null;
                if (isThinkToolCall(toolCall)) return null;
                return <ToolCallBox key={toolCall.id} toolCall={toolCall} />;
              })}
            </div>
          )}
        </div>
      </div>
    );
  },
);
