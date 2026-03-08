"use client";

import { cn } from "@/lib/utils";

const agentConfig: Record<string, { label: string; color: string }> = {
  supervisor: { label: "Supervisor", color: "bg-blue-500" },
  pm: { label: "PM", color: "bg-purple-500" },
  architect: { label: "Architect", color: "bg-orange-500" },
  engineer: { label: "Engineer", color: "bg-green-500" },
  diagram: { label: "Diagram", color: "bg-teal-500" },
};

interface AgentLabelProps {
  agent: string;
  className?: string;
}

function toPrettyLabel(agent: string): string {
  if (!agent) return "Agent";
  return agent
    .replace(/[_-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function AgentLabel({ agent, className }: AgentLabelProps) {
  const normalizedAgent = agent.toLowerCase();
  const config = agentConfig[normalizedAgent] ?? {
    label: toPrettyLabel(agent),
    color: "bg-gray-500",
  };

  return (
    <span
      className={cn(
        "text-xs font-medium text-white px-2 py-0.5 rounded",
        config.color,
        className,
      )}
    >
      {config.label}
    </span>
  );
}
