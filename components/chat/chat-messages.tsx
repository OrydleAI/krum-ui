"use client"

import React, { useEffect, useMemo } from "react";
import { motion } from "framer-motion"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Copy, User, Bot } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import type { MessageExecutionContext, SubAgent, ToolCall } from "@/lib/types/agent-state"
import { Message } from "@langchain/langgraph-sdk"
import { extractStringFromMessageContent } from "@/lib/utils"
import { MarkdownContent } from "./markdown-content"
import { ToolCallBox } from "./tool-call-box";
import { AgentLabel } from "./agent-label";
import { ThinkingIndicator } from "./thinking-indicator";
import { SubagentExecutionTimeline } from "./subagent-execution-timeline";
import { toast } from "sonner";
import {
  isTaskToolCall,
  isThinkToolCall,
  normalizeNodeName,
  toSubAgent,
} from "@/lib/utils/subagent-events";

interface ChatMessageProps {
  message: Message;
  toolCalls: ToolCall[];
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
  onSelectSubAgent: (subAgent: SubAgent) => void;
  selectedSubAgent: SubAgent | null;
}

function getFirstStringValue(
  input: Record<string, unknown> | undefined,
  keys: string[],
): string | undefined {
  if (!input) return undefined;
  for (const key of keys) {
    const value = input[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }
  return undefined;
}

function getThinkingContent(toolCall: ToolCall): string {
  const args =
    toolCall.args && typeof toolCall.args === "object"
      ? (toolCall.args as Record<string, unknown>)
      : undefined;
  const fromArgs = getFirstStringValue(args, [
    "reflection",
    "thought",
    "thinking",
    "reasoning",
    "description",
    "content",
    "raw",
  ]);

  if (fromArgs) return fromArgs;
  if (typeof toolCall.result === "string" && toolCall.result.trim().length > 0) {
    return toolCall.result;
  }
  if (typeof toolCall.args === "string" && toolCall.args.trim().length > 0) {
    return toolCall.args;
  }
  return "Processing...";
}

export const ChatMessage = React.memo<ChatMessageProps>(
  ({ message, toolCalls, nestedMessages = [], messageMetadata, executionContext, showAvatar, onSelectSubAgent, selectedSubAgent }) => {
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
    const nonTaskNonThinkToolCalls = useMemo(
      () => toolCalls.filter((toolCall) => !isTaskToolCall(toolCall) && !isThinkToolCall(toolCall)),
      [toolCalls],
    );
    
    const subAgents = useMemo(() => {
      return taskCalls.map(toSubAgent);
    }, [taskCalls]);

    const timelineData = useMemo(() => {
      const consumedToolCallIds = new Set<string>();
      const timelines: Array<{
        subAgent: SubAgent;
        childMessages: Array<{
          id: string;
          content: string;
          sourceNode?: string;
          toolCalls: ToolCall[];
        }>;
        childThinkCalls: ToolCall[];
        childToolCalls: ToolCall[];
      }> = [];

      if (subAgents.length > 0) {
        const timelinesByTaskId = new Map<
          string,
          {
            subAgent: SubAgent;
            childMessages: Array<{
              id: string;
              content: string;
              sourceNode?: string;
              toolCalls: ToolCall[];
            }>;
            childThinkCalls: ToolCall[];
            childToolCalls: ToolCall[];
          }
        >();
        const taskIdBySubagentType = new Map<string, string>();
        const seenToolCallIdsByTaskId = new Map<string, Set<string>>();

        for (const subAgent of subAgents) {
          consumedToolCallIds.add(subAgent.id);
          const timeline = {
            subAgent,
            childMessages: [] as Array<{
              id: string;
              content: string;
              sourceNode?: string;
              toolCalls: ToolCall[];
            }>,
            childThinkCalls: [] as ToolCall[],
            childToolCalls: [] as ToolCall[],
          };
          timelines.push(timeline);
          timelinesByTaskId.set(subAgent.id, timeline);
          seenToolCallIdsByTaskId.set(subAgent.id, new Set());
          const normalizedSubagent = normalizeNodeName(subAgent.subAgentName) || subAgent.subAgentName.toLowerCase();
          taskIdBySubagentType.set(normalizedSubagent, subAgent.id);
        }

        const resolveParentTaskId = (toolCall: ToolCall): string | undefined => {
          const metadataNode = normalizeNodeName(toolCall.metadata?.langgraph_node);
          if (metadataNode) {
            const nodeMappedTaskId = taskIdBySubagentType.get(metadataNode);
            if (nodeMappedTaskId) return nodeMappedTaskId;
          }
          const args =
            toolCall.args && typeof toolCall.args === "object"
              ? (toolCall.args as Record<string, unknown>)
              : undefined;
          const explicitParentTaskId = getFirstStringValue(args, ["parent_task_id", "task_id"]);
          if (explicitParentTaskId && timelinesByTaskId.has(explicitParentTaskId)) {
            return explicitParentTaskId;
          }

          if (subAgents.length === 1) {
            return subAgents[0].id;
          }

          return undefined;
        };

        const appendToolCallAsChildMessage = (
          targetTimeline: {
            subAgent: SubAgent;
            childMessages: Array<{
              id: string;
              content: string;
              sourceNode?: string;
              toolCalls: ToolCall[];
            }>;
          },
          parentTaskId: string,
          toolCall: ToolCall,
        ) => {
          const seenToolCallIds = seenToolCallIdsByTaskId.get(parentTaskId);
          if (seenToolCallIds?.has(toolCall.id)) return;
          seenToolCallIds?.add(toolCall.id);
          targetTimeline.childMessages.push({
            id: `${toolCall.id}-event`,
            content: "",
            sourceNode:
              normalizeNodeName(toolCall.metadata?.langgraph_node) ||
              targetTimeline.subAgent.subAgentName,
            toolCalls: [toolCall],
          });
        };

        for (const nestedMessage of nestedMessages) {
          const parentTaskId =
            nestedMessage.parentTaskId && timelinesByTaskId.has(nestedMessage.parentTaskId)
              ? nestedMessage.parentTaskId
              : subAgents.length === 1
                ? subAgents[0].id
                : undefined;
          if (!parentTaskId) continue;
          const targetTimeline = timelinesByTaskId.get(parentTaskId);
          if (!targetTimeline) continue;
          const seenToolCallIds = seenToolCallIdsByTaskId.get(parentTaskId);
          const dedupedToolCalls = nestedMessage.toolCalls.filter((toolCall) => {
            if (seenToolCallIds?.has(toolCall.id)) return false;
            seenToolCallIds?.add(toolCall.id);
            return true;
          });

          if (nestedMessage.content.trim().length > 0 || dedupedToolCalls.length > 0) {
            targetTimeline.childMessages.push({
              id: nestedMessage.id,
              content: nestedMessage.content,
              sourceNode: nestedMessage.sourceNode,
              toolCalls: dedupedToolCalls,
            });
          }
        }

        for (const thinkCall of thinkToolCalls) {
          const parentTaskId = resolveParentTaskId(thinkCall);
          if (!parentTaskId) continue;
          const targetTimeline = timelinesByTaskId.get(parentTaskId);
          if (!targetTimeline) continue;
          appendToolCallAsChildMessage(targetTimeline, parentTaskId, thinkCall);
          consumedToolCallIds.add(thinkCall.id);
        }

        for (const toolCall of nonTaskNonThinkToolCalls) {
          const parentTaskId = resolveParentTaskId(toolCall);
          if (!parentTaskId) continue;
          const targetTimeline = timelinesByTaskId.get(parentTaskId);
          if (!targetTimeline) continue;
          appendToolCallAsChildMessage(targetTimeline, parentTaskId, toolCall);
          consumedToolCallIds.add(toolCall.id);
        }
      } else if (
        executionContext?.parentTaskId &&
        (thinkToolCalls.length > 0 || nonTaskNonThinkToolCalls.length > 0)
      ) {
        const inferredSubagentType =
          executionContext.parentSubagentType ||
          executionContext.sourceNode ||
          "subagent";

        const syntheticSubAgent: SubAgent = {
          id: executionContext.parentTaskId,
          name: "task",
          subAgentName: inferredSubagentType,
          input: messageContent || `Running ${inferredSubagentType} step`,
          status: [...thinkToolCalls, ...nonTaskNonThinkToolCalls].some((toolCall) => toolCall.status === "error")
            ? "error"
            : [...thinkToolCalls, ...nonTaskNonThinkToolCalls].some((toolCall) => toolCall.status === "interrupted")
              ? "interrupted"
              : [...thinkToolCalls, ...nonTaskNonThinkToolCalls].some((toolCall) => toolCall.status === "pending")
                ? "active"
                : "completed",
        };

        const syntheticChildMessages: Array<{
          id: string;
          content: string;
          sourceNode?: string;
          toolCalls: ToolCall[];
        }> = [];
        for (const toolCall of thinkToolCalls) {
          consumedToolCallIds.add(toolCall.id);
          syntheticChildMessages.push({
            id: `${toolCall.id}-event`,
            content: "",
            sourceNode: executionContext.sourceNode || inferredSubagentType,
            toolCalls: [toolCall],
          });
        }
        for (const toolCall of nonTaskNonThinkToolCalls) {
          consumedToolCallIds.add(toolCall.id);
          syntheticChildMessages.push({
            id: `${toolCall.id}-event`,
            content: "",
            sourceNode: executionContext.sourceNode || inferredSubagentType,
            toolCalls: [toolCall],
          });
        }

        timelines.push({
          subAgent: syntheticSubAgent,
          childMessages: [
            ...(messageContent
            ? [{
                id: `${executionContext.parentTaskId}-message`,
                content: messageContent,
                sourceNode: executionContext.sourceNode,
                toolCalls: [],
              }]
            : []),
            ...syntheticChildMessages,
          ],
          childThinkCalls: [],
          childToolCalls: [],
        });
      }

      return { timelines, consumedToolCallIds };
    }, [
      executionContext?.parentSubagentType,
      executionContext?.parentTaskId,
      executionContext?.sourceNode,
      messageContent,
      nonTaskNonThinkToolCalls,
      nestedMessages,
      subAgents,
      thinkToolCalls,
    ]);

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

    useEffect(() => {
      if (
        subAgents.some(
          (subAgent: SubAgent) => subAgent.id === selectedSubAgent?.id,
        )
      ) {
        onSelectSubAgent(
          subAgents.find(
            (subAgent: SubAgent) => subAgent.id === selectedSubAgent?.id,
          )!,
        );
      }
    }, [selectedSubAgent, onSelectSubAgent, subAgentsString]);

    return (
      <motion.div
            key={message.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className={`flex gap-3 group ${isUser ? "flex-row-reverse" : ""}`}
          >
            <div className={`flex-shrink-0 ${!showAvatar ? "invisible" : ""}`}>
              {isUser ? (
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                    <User className="h-4 w-4" />
                  </AvatarFallback>
                </Avatar>
              ) : (
                <Avatar className="h-8 w-8">
                  <AvatarFallback className={`text-white text-xs ${"bg-gray-500"}`}>
                    {<Bot className="h-4 w-4" />}
                  </AvatarFallback>
                </Avatar>
              )}
            </div>
        {/* Message Content */}
            <div className={`flex flex-col ${isUser ? "items-end" : "items-start"} min-w-0 max-w-[70%]`}>
              {/* Agent Label - show for AI messages */}
              {!isUser && (
                <div className="flex items-center gap-2 mb-1">
                  <AgentLabel agent={agentType} />
                  <span className="text-xs text-muted-foreground">
                    {(message as any).created_at ? formatDistanceToNow(new Date((message as any).created_at), { addSuffix: true }) : ""}
                  </span>
                </div>
              )}
              
              {/* Message Bubble - Only show if there's actual content (Deep Agents pattern) */}
              {hasContent && (
                <div
                  className={`relative px-4 py-2 rounded-2xl ${
                    isUser
                      ? "bg-primary text-primary-foreground rounded-tr-sm"
                      : isSupervisorMessage
                        ? "bg-zinc-950 text-white border border-zinc-700 rounded-sm"
                        : "bg-muted text-muted-foreground rounded-md"
                  }`}
                >
                  <div className="text-sm whitespace-pre-wrap">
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
                    className="absolute -top-8 right-0 opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6 p-0"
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
                      childMessages={timeline.childMessages}
                      childThinkCalls={timeline.childThinkCalls}
                      childToolCalls={timeline.childToolCalls}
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
      </motion.div>
    );
  },
);
