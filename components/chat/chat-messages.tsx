"use client"

import React, { useEffect, useMemo } from "react";
import { motion } from "framer-motion"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Copy, AlertCircle, User, Bot } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import type { SubAgent, ToolCall } from "@/lib/types/agent-state"
import { Message } from "@langchain/langgraph-sdk"
import { extractStringFromMessageContent } from "@/lib/utils"
import { MarkdownContent } from "./markdown-content"
import { SubAgentIndicator } from "./sub-agent-indicator";
import { ToolCallBox } from "./tool-call-box";
import { AgentLabel } from "./agent-label";
import { ThinkingIndicator } from "./thinking-indicator";
import { toast } from "sonner";

interface ChatMessageProps {
  message: Message;
  toolCalls: ToolCall[];
  showAvatar: boolean;
  onSelectSubAgent: (subAgent: SubAgent) => void;
  selectedSubAgent: SubAgent | null;
}

export const ChatMessage = React.memo<ChatMessageProps>(
  ({ message, toolCalls, showAvatar, onSelectSubAgent, selectedSubAgent }) => {
    const isUser = message.type === "human";
    const messageContent = extractStringFromMessageContent(message);
    const hasContent = messageContent && messageContent.trim() !== "";
    const hasToolCalls = toolCalls.length > 0;
    
    // Detect agent type from message metadata or default to supervisor
    const agentType = (message as any).agent || "supervisor";
    
    // Detect think_tool calls for thinking indicator
    const thinkToolCalls = toolCalls.filter((tc) => tc.name === "think_tool");
    
    const subAgents = useMemo(() => {
      return toolCalls
        .filter((toolCall: ToolCall) => {
          return (
            toolCall.name === "task" &&
            toolCall.args["subagent_type"] &&
            toolCall.args["subagent_type"] !== "" &&
            toolCall.args["subagent_type"] !== null
          );
        })
        .map((toolCall: ToolCall) => {
          return {
            id: toolCall.id,
            name: toolCall.name,
            subAgentName: toolCall.args["subagent_type"],
            input: toolCall.args["description"],
            output: toolCall.result,
            status: toolCall.status,
          };
        });
    }, [toolCalls]);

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
            <div className={`flex flex-col ${isUser ? "items-end" : "items-start"} max-w-[70%]`}>
              {/* Agent Label - show for AI messages */}
              {!isUser && (
                <div className="flex items-center gap-2 mb-1">
                  <AgentLabel agent={agentType as any} />
                  <span className="text-xs text-muted-foreground">
                    {message.created_at ? formatDistanceToNow(new Date(message.created_at), { addSuffix: true }) : ""}
                  </span>
                </div>
              )}
              
              {/* Message Bubble - Only show if there's actual content (Deep Agents pattern) */}
              {hasContent && (
                <div
                  className={`relative px-4 py-2 rounded-2xl ${
                    isUser
                      ? "bg-primary text-primary-foreground rounded-tr-sm"
                      : "bg-muted text-muted-foreground rounded-tl-sm"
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
              
              {/* Thinking Indicators - show for think_tool calls */}
              {!isUser && thinkToolCalls.length > 0 && (
                <div className="mt-2 w-full">
                  {thinkToolCalls.map((toolCall) => (
                    <ThinkingIndicator 
                      key={toolCall.id} 
                      content={toolCall.args?.reflection || "Processing..."} 
                    />
                  ))}
                </div>
              )}
              
          {hasToolCalls && (
            <div className="mt-2 space-y-2 w-full">
              {toolCalls.map((toolCall: ToolCall) => {
                if (toolCall.name === "task") return null;
                return <ToolCallBox key={toolCall.id} toolCall={toolCall} />;
              })}
            </div>
          )}
          {!isUser && subAgents.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {subAgents.map((subAgent: SubAgent) => (
                <SubAgentIndicator
                  key={subAgent.id}
                  subAgent={subAgent}
                  onClick={() => onSelectSubAgent(subAgent)}
                  isSelected={selectedSubAgent?.id === subAgent.id}
                />
              ))}
            </div>
          )}
        </div>
      </motion.div>
    );
  },
);
