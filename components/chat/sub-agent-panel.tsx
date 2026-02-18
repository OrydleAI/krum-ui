"use client";

import React, { useMemo } from "react";
import { Bot, CheckCircle, AlertCircle, Clock, Loader, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SubAgent } from "@/lib/types/agent-state";

interface SubAgentPanelProps {
  subAgent: SubAgent;
  onClose: () => void;
}

/**
 * Sub-Agent Panel Component following Deep Agents patterns
 * Detailed view of sub-agent execution with input/output inspection
 * All sub-agent data comes from LangGraph server memory state
 */
export const SubAgentPanel = React.memo<SubAgentPanelProps>(
  ({ subAgent, onClose }) => {
    const statusIcon = useMemo(() => {
      switch (subAgent.status) {
        case "completed":
          return <CheckCircle className="w-5 h-5 text-green-500" />;
        case "error":
          return <AlertCircle className="w-5 h-5 text-red-500" />;
        case "interrupted":
          return <AlertCircle className="w-5 h-5 text-orange-500" />;
        case "active":
          return <Loader className="w-5 h-5 text-blue-500 animate-spin" />;
        default:
          return <Clock className="w-5 h-5 text-gray-500" />;
      }
    }, [subAgent.status]);

    const statusText = useMemo(() => {
      switch (subAgent.status) {
        case "completed":
          return "Completed";
        case "error":
          return "Error";
        case "interrupted":
          return "Interrupted";
        case "active":
          return "Running";
        default:
          return "Pending";
      }
    }, [subAgent.status]);

    const formatContent = (content: any) => {
      if (typeof content === "string") {
        return content;
      }
      return JSON.stringify(content, null, 2);
    };

    return (
      <div className="flex flex-col h-full border rounded-lg bg-card">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b bg-muted/50">
          <div className="flex items-center gap-3">
            <Bot className="w-5 h-5 text-muted-foreground" />
            <div>
              <h3 className="text-sm font-semibold">{subAgent.subAgentName}</h3>
              <div className="flex items-center gap-2 mt-1">
                {statusIcon}
                <span className="text-xs text-muted-foreground">{statusText}</span>
              </div>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>

        {/* Content */}
        <ScrollArea className="flex-1 p-4">
          <div className="space-y-6">
            {/* Input Section */}
            <div>
              <h4 className="text-sm font-medium mb-2 text-muted-foreground">Input</h4>
              <div className="bg-muted/30 rounded-md p-3 border">
                <pre className="text-xs font-mono whitespace-pre-wrap overflow-x-auto">
                  {formatContent(subAgent.input)}
                </pre>
              </div>
            </div>

            {/* Output Section */}
            {subAgent.output && (
              <div>
                <h4 className="text-sm font-medium mb-2 text-muted-foreground">Output</h4>
                <div className="bg-muted/30 rounded-md p-3 border">
                  <pre className="text-xs font-mono whitespace-pre-wrap overflow-x-auto">
                    {formatContent(subAgent.output)}
                  </pre>
                </div>
              </div>
            )}

            {/* Status Details */}
            <div>
              <h4 className="text-sm font-medium mb-2 text-muted-foreground">Details</h4>
              <div className="text-xs space-y-1 text-muted-foreground">
                <div>ID: {subAgent.id}</div>
                <div>Name: {subAgent.name}</div>
                <div>Status: {subAgent.status}</div>
              </div>
            </div>
          </div>
        </ScrollArea>
      </div>
    );
  },
);

// Performance optimization with custom comparison
export default React.memo(
  SubAgentPanel,
  (prevProps, nextProps) => {
    const inputEqual = JSON.stringify(prevProps.subAgent.input) === JSON.stringify(nextProps.subAgent.input);
    const outputEqual = JSON.stringify(prevProps.subAgent.output) === JSON.stringify(nextProps.subAgent.output);
    return (
      inputEqual &&
      outputEqual &&
      prevProps.subAgent.status === nextProps.subAgent.status &&
      prevProps.subAgent.id === nextProps.subAgent.id &&
      prevProps.onClose === nextProps.onClose
    );
  },
);

SubAgentPanel.displayName = "SubAgentPanel";
