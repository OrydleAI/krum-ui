"use client"

import React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Loader2, CheckCircle2, AlertCircle, Brain, ListChecks, Code2, Wrench, PenTool } from "lucide-react"
import { cn } from "@/lib/utils"
import type { AgentType } from "@/lib/types/agent-state"

// Re-export for backward compatibility
export type AgentStatus = "idle" | "thinking" | "working" | "completed" | "waiting_approval" | "waiting_preflight" | "waiting_plan" | "error"
export type AgentName = AgentType

interface CurrentAgentIndicatorProps {
  currentAgent: AgentName | null
  status: AgentStatus
  statusMessage?: string
  workingOnFile?: string | null  // File path currently being worked on
  className?: string
}

// Simplified agent config for krum-langgraph (5 agents)
const agentConfig: Record<AgentName, {
  name: string
  icon: React.ElementType
  color: string
  bgColor: string
  description: string
}> = {
  supervisor: {
    name: "Supervisor",
    icon: Brain,
    color: "text-purple-400",
    bgColor: "bg-purple-950/30",
    description: "Coordinating workflow"
  },
  pm: {
    name: "Product Manager",
    icon: ListChecks,
    color: "text-green-400",
    bgColor: "bg-green-950/30",
    description: "Gathering requirements"
  },
  architect: {
    name: "Architect",
    icon: Code2,
    color: "text-indigo-400",
    bgColor: "bg-indigo-950/30",
    description: "Designing system architecture"
  },
  engineer: {
    name: "Engineer",
    icon: Wrench,
    color: "text-violet-400",
    bgColor: "bg-violet-950/30",
    description: "Planning implementation"
  },
  diagram: {
    name: "Diagram Agent",
    icon: PenTool,
    color: "text-teal-600",
    bgColor: "bg-teal-100",
    description: "Generating architecture diagrams"
  }
}

const statusConfig: Record<AgentStatus, {
  label: string
  color: string
  icon?: React.ElementType
}> = {
  idle: {
    label: "Ready",
    color: "text-gray-500"
  },
  thinking: {
    label: "Thinking",
    color: "text-blue-500",
    icon: Loader2
  },
  working: {
    label: "Working",
    color: "text-yellow-500",
    icon: Loader2
  },
  completed: {
    label: "Completed",
    color: "text-green-500",
    icon: CheckCircle2
  },
  waiting_approval: {
    label: "Awaiting Approval",
    color: "text-orange-500"
  },
  waiting_preflight: {
    label: "Awaiting Preflight",
    color: "text-orange-500"
  },
  waiting_plan: {
    label: "Awaiting Plan Approval",
    color: "text-orange-500"
  },
  error: {
    label: "Error",
    color: "text-red-500",
    icon: AlertCircle
  }
}

export function CurrentAgentIndicator({
  currentAgent,
  status,
  statusMessage,
  workingOnFile,
  className
}: CurrentAgentIndicatorProps) {
  if (!currentAgent) {
    return null
  }

  const agent = agentConfig[currentAgent]
  const statusInfo = statusConfig[status]
  const Icon = agent?.icon || Brain
  const StatusIcon = statusInfo.icon
  
  // Extract just the filename for display
  const displayFileName = workingOnFile 
    ? workingOnFile.split('/').pop() || workingOnFile 
    : null

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`${currentAgent}-${status}`}
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ duration: 0.2 }}
        className={cn(
          "flex items-center gap-2.5 p-2.5 rounded-sm border border-border bg-card/50",
          className
        )}
      >
        {/* Agent Icon */}
        <div className={cn("p-1.5 rounded-sm", agent?.bgColor)}>
          <Icon className={cn("h-3.5 w-3.5", agent?.color)} />
        </div>

        {/* Agent Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-medium text-foreground truncate">
              {agent?.name}
            </h3>
            {/* Status Badge */}
            <div className={cn("flex items-center gap-1 text-xs font-medium", statusInfo.color)}>
              {StatusIcon && (
                <StatusIcon className={cn("h-3 w-3", status === "thinking" || status === "working" ? "animate-spin" : "")} />
              )}
              <span>{statusInfo.label}</span>
            </div>
          </div>
          
          {/* Working on file */}
          {displayFileName && (status === "thinking" || status === "working") && (
            <p className="text-xs text-muted-foreground mt-0.5 truncate flex items-center gap-1">
              <span className="text-muted-foreground/70">Working on:</span>
              <code className="px-1 py-0.5 rounded bg-muted text-foreground/80 font-mono text-[10px]">
                {displayFileName}
              </code>
            </p>
          )}
          
          {statusMessage && !displayFileName && (
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {statusMessage}
            </p>
          )}
        </div>

        {/* Activity Indicator */}
        {(status === "thinking" || status === "working") && (
          <motion.div
            animate={{ scale: [1, 1.2, 1] }}
            transition={{ repeat: Infinity, duration: 1.5 }}
            className="w-2 h-2 rounded-full bg-blue-500"
          />
        )}
      </motion.div>
    </AnimatePresence>
  )
}
