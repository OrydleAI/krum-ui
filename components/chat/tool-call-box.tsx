"use client";

import React, { useState, useMemo } from "react";
import { ChevronDown, ChevronRight, Wrench, CheckCircle, AlertCircle, Clock, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ToolCall } from "@/lib/types/agent-state";
import { toast } from "sonner";

interface ToolCallBoxProps {
  toolCall: ToolCall;
}

/**
 * Tool Call Box Component following Deep Agents patterns
 * Expandable tool call details with arguments and results
 * All tool execution happens on LangGraph server
 */
export const ToolCallBox = React.memo<ToolCallBoxProps>(({ toolCall }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const { name, args, result, status } = useMemo(() => {
    const toolName = toolCall.name || "Unknown Tool";
    const toolArgs = toolCall.args || {};
    let parsedArgs = {};
    
    try {
      parsedArgs = typeof toolArgs === "string" ? JSON.parse(toolArgs) : toolArgs;
    } catch {
      parsedArgs = { raw: toolArgs };
    }
    
    return {
      name: toolName,
      args: parsedArgs,
      result: toolCall.result || null,
      status: toolCall.status || "completed",
    };
  }, [toolCall]);

  const statusConfig = useMemo(() => {
    switch (status) {
      case "completed":
        return {
          icon: <CheckCircle size={16} className="text-green-500" />,
          label: "completed",
          borderClass: "border-green-500/20",
          bgClass: "bg-green-500/5",
        };
      case "error":
        return {
          icon: <AlertCircle size={16} className="text-red-500" />,
          label: "failed",
          borderClass: "border-red-500/30",
          bgClass: "bg-red-500/10",
        };
      case "pending":
        return {
          icon: <Clock size={16} className="text-blue-500 animate-pulse" />,
          label: "running...",
          borderClass: "border-blue-500/20",
          bgClass: "bg-blue-500/5",
        };
      default:
        return {
          icon: <CheckCircle size={16} className="text-green-500" />,
          label: "completed",
          borderClass: "",
          bgClass: "",
        };
    }
  }, [status]);

  const handleCopyArgs = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(args, null, 2));
      toast.success("Arguments copied to clipboard");
    } catch {
      toast.error("Failed to copy arguments");
    }
  };

  const handleCopyResult = async () => {
    if (result) {
      try {
        await navigator.clipboard.writeText(result);
        toast.success("Result copied to clipboard");
      } catch {
        toast.error("Failed to copy result");
      }
    }
  };

  return (
    <div className={`border rounded-lg my-2 ${statusConfig.borderClass} ${statusConfig.bgClass}`}>
      <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            className="w-full justify-between p-3 h-auto text-left hover:bg-muted/50"
          >
            <div className="flex items-center gap-3">
              <Wrench size={16} className="text-muted-foreground" />
              <div className="flex flex-col items-start">
                <span className="text-sm font-medium">{name}</span>
                <div className="flex items-center gap-2 mt-1">
                  {statusConfig.icon}
                  <span className={`text-xs capitalize ${status === 'error' ? 'text-red-500' : 'text-muted-foreground'}`}>
                    {statusConfig.label}
                  </span>
                </div>
              </div>
            </div>
            {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </Button>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <div className="px-3 pb-3 space-y-4">
            {/* Arguments Section */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-medium text-muted-foreground">Arguments</h4>
                <Button variant="ghost" size="sm" onClick={handleCopyArgs} className="h-6 px-2">
                  <Copy size={12} />
                </Button>
              </div>
              <div className="bg-background border rounded p-3">
                <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap">
                  {JSON.stringify(args, null, 2)}
                </pre>
              </div>
            </div>

            {/* Result Section */}
            {result && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-medium text-muted-foreground">Result</h4>
                  <Button variant="ghost" size="sm" onClick={handleCopyResult} className="h-6 px-2">
                    <Copy size={12} />
                  </Button>
                </div>
                <div className="bg-background border rounded p-3">
                  <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap">
                    {result}
                  </pre>
                </div>
              </div>
            )}

            {/* Status indicator for pending/error states */}
            {status === "pending" && (
              <div className="text-xs text-blue-600 font-medium">
                Tool is executing...
              </div>
            )}
            {status === "error" && (
              <div className="text-xs text-red-600 font-medium">
                Tool execution failed
              </div>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
});

ToolCallBox.displayName = "ToolCallBox";
