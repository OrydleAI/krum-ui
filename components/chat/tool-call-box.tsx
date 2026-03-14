"use client";

import React, { useState, useMemo } from "react";
import { ChevronDown, ChevronRight, Wrench, CheckCircle, AlertCircle, Clock, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ToolCall } from "@/lib/types/agent-state";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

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

  const statusIcon = useMemo(() => {
    switch (status) {
      case "completed":
        return <CheckCircle size={14} className="text-green-500" />;
      case "error":
        return <AlertCircle size={14} className="text-red-500" />;
      case "pending":
        return <Clock size={14} className="text-blue-400 animate-pulse" />;
      case "interrupted":
        return <AlertCircle size={14} className="text-orange-400" />;
      default:
        return <CheckCircle size={14} className="text-green-500" />;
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

  const riskLevel = useMemo(() => {
    const toolName = name;
    if (["write_file", "edit_file", "write_todos", "update_arch_canvas"].includes(toolName)) return "HIGH";
    if (toolName === "execute") {
      const cmd = String((args as any).command || "");
      if (cmd.includes("rm ") || cmd.includes("delete")) return "CRITICAL";
      return "HIGH";
    }
    if (["task", "think_tool"].includes(toolName)) return "MEDIUM";
    return "LOW";
  }, [name, args]);

  const riskColor = {
    LOW: "bg-green-500/50",
    MEDIUM: "bg-yellow-500",
    HIGH: "bg-orange-500",
    CRITICAL: "bg-red-500",
  }[riskLevel];

  return (
    <div className="border border-border bg-panel text-foreground rounded-sm">
      <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            className="w-full justify-between px-2 py-1.5 h-auto text-left hover:bg-muted/30 text-foreground rounded-sm"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Wrench size={13} className="text-muted-foreground shrink-0" />
              <div className={cn("w-1.5 h-1.5 rounded-full shrink-0", riskColor)} title={`Risk: ${riskLevel}`} />
              <span className="text-[11px] font-mono truncate">{name}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {statusIcon}
              {isExpanded ? <ChevronDown size={13} className="text-muted-foreground" /> : <ChevronRight size={13} className="text-muted-foreground" />}
            </div>
          </Button>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <div className="px-2 pb-2 space-y-1.5">
            {/* Arguments Section */}
            <div className="rounded-sm border border-border bg-muted/30 p-2">
              <div className="flex items-center justify-between mb-1">
                <h4 className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Arguments</h4>
                <Button variant="ghost" size="sm" onClick={handleCopyArgs} className="h-5 px-1 text-muted-foreground hover:text-foreground hover:bg-muted/40">
                  <Copy size={11} />
                </Button>
              </div>
              <pre className="text-[11px] font-mono overflow-x-auto whitespace-pre-wrap text-foreground/80">
                {JSON.stringify(args, null, 2)}
              </pre>
            </div>

            {/* Result Section */}
            {result && (
              <div className="rounded-sm border border-border bg-muted/30 p-2">
                <div className="flex items-center justify-between mb-1">
                  <h4 className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Result</h4>
                  <Button variant="ghost" size="sm" onClick={handleCopyResult} className="h-5 px-1 text-muted-foreground hover:text-foreground hover:bg-muted/40">
                    <Copy size={11} />
                  </Button>
                </div>
                <pre className="text-[11px] font-mono overflow-x-auto whitespace-pre-wrap text-foreground/80">
                  {result}
                </pre>
              </div>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
});

ToolCallBox.displayName = "ToolCallBox";
