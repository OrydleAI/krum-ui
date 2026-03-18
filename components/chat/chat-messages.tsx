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

function mapSdkToolCallToToolCall(
  sdkToolCall: {
    id: string;
    call: any;
    result?: any;
    state: "pending" | "completed" | "error";
  },
): ToolCall {
  const call = sdkToolCall.call ?? {};
  return {
    id: (typeof call.id === "string" && call.id) || sdkToolCall.id,
    name:
      (typeof call.name === "string" && call.name) ||
      (typeof call.function?.name === "string" && call.function.name) ||
      "tool",
    args:
      (call.args && typeof call.args === "object" ? call.args : undefined) ||
      {},
    result: sdkToolCall.result
      ? extractStringFromMessageContent(sdkToolCall.result as Message)
      : undefined,
    status:
      sdkToolCall.state === "error"
        ? "error"
        : sdkToolCall.state === "completed"
          ? "completed"
          : "pending",
  };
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

      // Use SDK subagent path only if the SDK actually has message/toolCall data.
      // When filterSubagentMessages is false (or server doesn't deliver messages-tuple
      // events), SDK subagents exist for status tracking but have empty messages —
      // fall through to the manual nestedMessages attribution path instead.
      const sdkHasMessageData = sdkSubagents.length > 0 && sdkSubagents.some(
        (s) => s.messages.length > 0 || s.toolCalls.length > 0
      );

      if (sdkHasMessageData) {
        for (const sdkSubagent of sdkSubagents) {
          const rawSubagentType =
            (typeof sdkSubagent.toolCall?.args?.subagent_type === "string" &&
              sdkSubagent.toolCall.args.subagent_type) ||
            "subagent";
          const normalizedName = normalizeNodeName(rawSubagentType) || rawSubagentType;
          const parentTaskCall = taskCalls.find((toolCall) => toolCall.id === sdkSubagent.id);
          const status: SubAgent["status"] =
            sdkSubagent.status === "error"
              ? "error"
              : sdkSubagent.status === "running"
                ? "active"
                : sdkSubagent.status === "complete"
                  ? "completed"
                  : "pending";

          const timelineSubAgent: SubAgent = {
            id: sdkSubagent.id,
            name: "task",
            subAgentName: normalizedName,
            input: sdkSubagent.toolCall?.args ?? {},
            output: sdkSubagent.result ?? undefined,
            status,
          };

          if (parentTaskCall) {
            consumedToolCallIds.add(parentTaskCall.id);
          }

          // If SDK subagent has no messages (reload case), try subgraph checkpoint data
          let childSourceMessages = (sdkSubagent.messages as Message[]) ?? [];
          if (childSourceMessages.length === 0 && subgraphMessages?.has(sdkSubagent.id)) {
            childSourceMessages = subgraphMessages.get(sdkSubagent.id) ?? [];
          }

          const childMessages = childSourceMessages
            .map((childMessage, childIndex) => {
              const sdkCallsForMessage =
                childMessage.type === "ai"
                  ? (sdkSubagent as any).getToolCalls?.(childMessage) ?? []
                  : [];

              return {
                id: childMessage.id ?? `${sdkSubagent.id}-msg-${childIndex}`,
                content: extractStringFromMessageContent(childMessage),
                sourceNode:
                  normalizeNodeName(
                    (childMessage as any)?.additional_kwargs?.langgraph_node as string | undefined,
                  ) || normalizedName,
                toolCalls: sdkCallsForMessage.map(mapSdkToolCallToToolCall),
              };
            })
            .filter((child) => child.content.trim().length > 0 || child.toolCalls.length > 0);

          const orphanToolMessageCalls: ToolCall[] = (childSourceMessages as any[])
            .filter((rawChildMessage) => rawChildMessage?.type === "tool")
            .map((rawToolMessage, rawIndex) => {
              const toolCallId =
                (typeof rawToolMessage?.tool_call_id === "string" && rawToolMessage.tool_call_id) ||
                `${sdkSubagent.id}-tool-msg-${rawIndex}`;
              return {
                id: toolCallId,
                name:
                  (typeof rawToolMessage?.name === "string" && rawToolMessage.name) || "tool",
                args: {},
                result: extractStringFromMessageContent(rawToolMessage as Message),
                status:
                  rawToolMessage?.status === "error" ||
                  rawToolMessage?.additional_kwargs?.is_error === true
                    ? "error"
                    : "completed",
              } as ToolCall;
            });

          const childToolCallsFromStream: ToolCall[] = sdkSubagent.toolCalls.map((callWithResult) => {
            consumedToolCallIds.add(callWithResult.id);
            return mapSdkToolCallToToolCall(callWithResult as any);
          });

          const childToolCallById = new Map<string, ToolCall>();
          for (const childMessage of childMessages) {
            for (const call of childMessage.toolCalls) {
              childToolCallById.set(call.id, call);
            }
          }
          for (const streamCall of childToolCallsFromStream) {
            const existing = childToolCallById.get(streamCall.id);
            if (existing) {
              existing.result = streamCall.result ?? existing.result;
              existing.status = streamCall.status === "error" ? "error" : streamCall.status;
              existing.args = Object.keys(existing.args || {}).length > 0 ? existing.args : streamCall.args;
              existing.name = existing.name || streamCall.name;
            } else {
              childToolCallById.set(streamCall.id, streamCall);
            }
          }
          for (const orphanCall of orphanToolMessageCalls) {
            if (!childToolCallById.has(orphanCall.id)) {
              childToolCallById.set(orphanCall.id, orphanCall);
            }
          }

          const allChildToolCalls = Array.from(childToolCallById.values());

          if (childMessages.length === 0 && allChildToolCalls.length === 0 && parentTaskCall) {
            childMessages.push({
              id: `${parentTaskCall.id}-task`,
              content: "",
              sourceNode: normalizedName,
              toolCalls: [parentTaskCall],
            });
          }

          timelines.push({
            subAgent: timelineSubAgent,
            childMessages,
            childThinkCalls: allChildToolCalls.filter(isThinkToolCall),
            childToolCalls: allChildToolCalls.filter((toolCall) => !isThinkToolCall(toolCall)),
          });
        }

        return { timelines, consumedToolCallIds };
      }

      if (subAgents.length > 0) {
        // Build a lookup from SDK subagents for status (pending/running/complete)
        const sdkStatusById = new Map<string, SubAgent["status"]>();
        for (const sdkSub of sdkSubagents) {
          sdkStatusById.set(sdkSub.id,
            sdkSub.status === "error" ? "error"
              : sdkSub.status === "running" ? "active"
              : sdkSub.status === "complete" ? "completed"
              : "pending"
          );
        }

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
          // Override status from SDK subagent if available (more accurate than tool-call-based)
          const sdkStatus = sdkStatusById.get(subAgent.id);
          if (sdkStatus) subAgent.status = sdkStatus;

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
      sdkSubagents,
      subAgents,
      subgraphMessages,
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
            key={message.id}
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
      </div>
    );
  },
);
