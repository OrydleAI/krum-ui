"use client";

import React, { useEffect, useMemo } from "react";
import { User, Bot } from "lucide-react";
import { MarkdownContent } from "./markdown-content";
import type { SubAgent, ToolCall } from "@/lib/types/agent-state";
import { Message } from "@langchain/langgraph-sdk";
import { extractStringFromMessageContent } from "@/lib/utils";

interface ChatMessageProps {
  message: Message;
  toolCalls: ToolCall[];
  showAvatar: boolean;
  onSelectSubAgent: (subAgent: SubAgent) => void;
  selectedSubAgent: SubAgent | null;
}

export const ChatMessage = React.memo<ChatMessageProps>(
  ({ message, toolCalls, showAvatar, onSelectSubAgent, selectedSubAgent }) => {
    console.log('🎯 ChatMessage received:', {
      messageId: message.id,
      messageType: message.type,
      rawContent: message.content,
      toolCallsCount: toolCalls.length,
      showAvatar,
    });

    const isUser = message.type === "human";
    const messageContent = extractStringFromMessageContent(message);
    const hasContent = messageContent && messageContent.trim() !== "";
    const hasToolCalls = toolCalls.length > 0;

    console.log('🎯 ChatMessage processed:', {
      isUser,
      messageContent: messageContent?.substring(0, 200) + (messageContent?.length > 200 ? '...' : ''),
      hasContent,
      hasToolCalls,
      extractedContentType: typeof messageContent,
      originalContentType: typeof message.content,
    });

    // Extract sub-agents from tool calls (exactly like Deep Agents)
    const subAgents = useMemo(() => {
      return toolCalls
        .filter((toolCall: ToolCall) => {
          return (
            toolCall.name === "task" &&
            toolCall.args && 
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
          } as SubAgent;
        });
    }, [toolCalls]);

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
      <div className={`flex gap-3 w-full ${isUser ? "flex-row-reverse" : ""}`}>
        {/* Avatar */}
        <div 
          className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
            !showAvatar ? "invisible" : ""
          } ${
            isUser 
              ? "bg-primary text-primary-foreground" 
              : "bg-muted text-muted-foreground"
          }`}
        >
          {showAvatar && (
            isUser ? (
              <User className="w-4 h-4" />
            ) : (
              <Bot className="w-4 h-4" />
            )
          )}
        </div>

        {/* Content */}
        <div className={`flex flex-col ${isUser ? "items-end" : "items-start"} max-w-[70%] min-w-0`}>
          {/* Message Bubble - Only show if there's actual content (Deep Agents pattern) */}
          {hasContent && (
            <div 
              className={`px-3 py-2 rounded-lg break-words ${
                isUser
                  ? "bg-primary text-primary-foreground rounded-tr-sm"
                  : "bg-muted text-muted-foreground rounded-tl-sm"
              }`}
            >
              {isUser ? (
                <p className="text-sm whitespace-pre-wrap">{messageContent}</p>
              ) : (
                <MarkdownContent content={messageContent} />
              )}
            </div>
          )}

          {/* Tool Calls Display - Exactly like Deep Agents */}
          {hasToolCalls && (
            <div className="mt-2 space-y-2 w-full">
              {toolCalls.map((toolCall: ToolCall) => {
                // Skip "task" tool calls for sub-agents (Deep Agents pattern)
                if (toolCall.name === "task") return null;
                
                return (
                  <div
                    key={toolCall.id}
                    className={`px-3 py-2 rounded-lg border text-xs ${
                      toolCall.status === "completed"
                        ? "bg-green-50 border-green-200 text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-200"
                        : toolCall.status === "error"
                        ? "bg-red-50 border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200"
                        : "bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-200"
                    }`}
                  >
                    <div className="font-medium mb-1 flex items-center gap-2">
                      <span>🛠️ {toolCall.name}</span>
                      <span className={`px-1.5 py-0.5 rounded text-xs font-normal ${
                        toolCall.status === "completed" 
                          ? "bg-green-100 text-green-800 dark:bg-green-800 dark:text-green-100"
                          : toolCall.status === "error"
                          ? "bg-red-100 text-red-800 dark:bg-red-800 dark:text-red-100"
                          : "bg-blue-100 text-blue-800 dark:bg-blue-800 dark:text-blue-100"
                      }`}>
                        {toolCall.status}
                      </span>
                    </div>
                    {toolCall.args && Object.keys(toolCall.args).length > 0 && (
                      <div className="text-xs opacity-75 mb-1 font-mono">
                        <strong>Args:</strong> {JSON.stringify(toolCall.args, null, 2)}
                      </div>
                    )}
                    {toolCall.result && (
                      <div className="text-xs mt-1">
                        <strong>Result:</strong> {String(toolCall.result)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Sub-Agent Indicators - Exactly like Deep Agents */}
          {!isUser && subAgents.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {subAgents.map((subAgent: SubAgent) => (
                <div
                  key={subAgent.id}
                  onClick={() => onSelectSubAgent(subAgent)}
                  className={`px-2 py-1 rounded text-xs cursor-pointer transition-colors ${
                    selectedSubAgent?.id === subAgent.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                  }`}
                >
                  🤖 {subAgent.subAgentName}
                  {subAgent.status && (
                    <span className={`ml-1 px-1 py-0.5 rounded text-xs ${
                      subAgent.status === "completed"
                        ? "bg-green-100 text-green-800"
                        : subAgent.status === "error"
                        ? "bg-red-100 text-red-800"
                        : "bg-blue-100 text-blue-800"
                    }`}>
                      {subAgent.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  },
);

ChatMessage.displayName = "ChatMessage";
