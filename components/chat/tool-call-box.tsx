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

  return (
    <div className="border border-zinc-800 bg-black text-white rounded-md">
      <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            className="w-full justify-between px-2 py-1.5 h-auto text-left hover:bg-zinc-900 text-white rounded-md"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Wrench size={14} className="text-zinc-400 shrink-0" />
              <span className="text-[11px] font-medium truncate">{name}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {statusIcon}
              {isExpanded ? <ChevronDown size={14} className="text-zinc-400" /> : <ChevronRight size={14} className="text-zinc-400" />}
            </div>
          </Button>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <div className="px-2 pb-2 space-y-2">
            {/* Arguments Section */}
            <div className="rounded border border-zinc-700 bg-zinc-900 p-2">
              <div className="flex items-center justify-between mb-1">
                <h4 className="text-[10px] font-medium text-zinc-400 uppercase tracking-wide">Arguments</h4>
                <Button variant="ghost" size="sm" onClick={handleCopyArgs} className="h-5 px-1 text-zinc-300 hover:text-white hover:bg-zinc-800">
                  <Copy size={12} />
                </Button>
              </div>
              <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap text-zinc-100">
                {JSON.stringify(args, null, 2)}
              </pre>
            </div>

            {/* Result Section */}
            {result && (
              <div className="rounded border border-zinc-700 bg-zinc-900 p-2">
                <div className="flex items-center justify-between mb-1">
                  <h4 className="text-[10px] font-medium text-zinc-400 uppercase tracking-wide">Result</h4>
                  <Button variant="ghost" size="sm" onClick={handleCopyResult} className="h-5 px-1 text-zinc-300 hover:text-white hover:bg-zinc-800">
                    <Copy size={12} />
                  </Button>
                </div>
                <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap text-zinc-100">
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
