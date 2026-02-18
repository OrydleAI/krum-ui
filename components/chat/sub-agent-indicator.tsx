"use client";

import React, { useMemo } from "react";
import { Bot, CheckCircle, AlertCircle, Clock, Loader } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SubAgent } from "@/lib/types/agent-state";

interface SubAgentIndicatorProps {
  subAgent: SubAgent;
  isSelected: boolean;
  onClick: (subAgent: SubAgent) => void;
}

/**
 * Sub-Agent Indicator Component following Deep Agents patterns
 * Displays clickable sub-agent status indicators within chat messages
 * All sub-agent execution happens on LangGraph server
 */
export const SubAgentIndicator = React.memo<SubAgentIndicatorProps>(
  ({ subAgent, isSelected, onClick }) => {
    const statusColor = useMemo(() => {
      switch (subAgent.status) {
        case "completed":
          return "bg-green-500 hover:bg-green-600";
        case "error":
          return "bg-red-500 hover:bg-red-600";
        case "interrupted":
          return "bg-orange-500 hover:bg-orange-600";
        case "active":
          return "bg-blue-500 hover:bg-blue-600";
        default:
          return "bg-gray-500 hover:bg-gray-600";
      }
    }, [subAgent.status]);

    const statusIcon = useMemo(() => {
      switch (subAgent.status) {
        case "completed":
          return <CheckCircle size={12} className="text-white" />;
        case "error":
          return <AlertCircle size={12} className="text-white" />;
        case "interrupted":
          return <AlertCircle size={12} className="text-white" />;
        case "active":
          return <Loader size={12} className="text-white animate-spin" />;
        default:
          return <Clock size={12} className="text-white" />;
      }
    }, [subAgent.status]);

    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => onClick(subAgent)}
        className={`h-8 px-3 gap-2 text-xs font-medium transition-colors ${
          isSelected ? "ring-2 ring-primary ring-offset-2" : ""
        }`}
      >
        <div className={`w-4 h-4 rounded-full flex items-center justify-center ${statusColor}`}>
          {statusIcon}
        </div>
        <Bot size={12} className="text-muted-foreground" />
        <span className="truncate max-w-24">{subAgent.subAgentName}</span>
      </Button>
    );
  },
);

SubAgentIndicator.displayName = "SubAgentIndicator";
