"use client";

import { AgentType } from "@/lib/types/agent-state";
import { cn } from "@/lib/utils";

const agentConfig = {
  supervisor: { label: "Supervisor", color: "bg-blue-500" },
  pm: { label: "PM", color: "bg-purple-500" },
  architect: { label: "Architect", color: "bg-orange-500" },
  engineer: { label: "Engineer", color: "bg-green-500" },
};

interface AgentLabelProps {
  agent: AgentType;
  className?: string;
}

export function AgentLabel({ agent, className }: AgentLabelProps) {
  const config = agentConfig[agent];
  
  return (
    <span
      className={cn(
        "text-xs font-medium text-white px-2 py-0.5 rounded",
        config.color,
        className
      )}
    >
      {config.label}
    </span>
  );
}
