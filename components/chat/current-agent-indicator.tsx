"use client"

import React from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Loader2, CheckCircle2, AlertCircle, Brain, FileText, Palette, Code2, ListChecks, Shield, Users, Wrench, ClipboardCheck } from "lucide-react"
import { cn } from "@/lib/utils"
import type { AgentType, WorkflowStatus } from "@/lib/types/agent-state"

// Re-export for backward compatibility
export type AgentStatus = "idle" | "thinking" | "working" | "completed" | "waiting_approval" | "error"
export type AgentName = AgentType

interface CurrentAgentIndicatorProps {
  currentAgent: AgentName | null
  status: AgentStatus
  statusMessage?: string
  workflowStatus?: WorkflowStatus | string | null
  className?: string
}

const agentConfig: Record<AgentName, {
  name: string
  icon: React.ElementType
  color: string
  bgColor: string
  description: string
}> = {
  manager: {
    name: "Manager",
    icon: Brain,
    color: "text-purple-600",
    bgColor: "bg-purple-100",
    description: "Coordinating workflow"
  },
  analyst: {
    name: "Business Analyst",
    icon: FileText,
    color: "text-blue-600",
    bgColor: "bg-blue-100",
    description: "Analyzing requirements"
  },
  pm: {
    name: "Product Manager",
    icon: ListChecks,
    color: "text-green-600",
    bgColor: "bg-green-100",
    description: "Creating PRD and user stories"
  },
  ux_expert: {
    name: "UX Expert",
    icon: Palette,
    color: "text-pink-600",
    bgColor: "bg-pink-100",
    description: "Designing user experience"
  },
  architect: {
    name: "Technical Architect",
    icon: Code2,
    color: "text-indigo-600",
    bgColor: "bg-indigo-100",
    description: "Designing system architecture"
  },
  planner: {
    name: "Planner",
    icon: ClipboardCheck,
    color: "text-cyan-600",
    bgColor: "bg-cyan-100",
    description: "Planning implementation"
  },
  scrum_master: {
    name: "Scrum Master",
    icon: Users,
    color: "text-orange-600",
    bgColor: "bg-orange-100",
    description: "Planning sprint"
  },
  po: {
    name: "Product Owner",
    icon: Shield,
    color: "text-teal-600",
    bgColor: "bg-teal-100",
    description: "Validating requirements"
  },
  programmer: {
    name: "Programmer",
    icon: Wrench,
    color: "text-violet-600",
    bgColor: "bg-violet-100",
    description: "Implementing features"
  },
  qa: {
    name: "QA Engineer",
    icon: CheckCircle2,
    color: "text-red-600",
    bgColor: "bg-red-100",
    description: "Testing and validation"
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
  workflowStatus,
  className
}: CurrentAgentIndicatorProps) {
  if (!currentAgent) {
    return (
      <div className={cn("flex items-center gap-3 p-4 rounded-lg border border-border bg-muted/30", className)}>
        <div className="flex items-center gap-2 text-muted-foreground">
          <Brain className="h-4 w-4" />
          <span className="text-sm font-medium">No active agent</span>
        </div>
      </div>
    )
  }

  const agent = agentConfig[currentAgent]
  const statusInfo = statusConfig[status]
  const Icon = agent?.icon || Brain
  const StatusIcon = statusInfo.icon

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`${currentAgent}-${status}`}
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ duration: 0.2 }}
        className={cn(
          "flex items-center gap-3 p-4 rounded-lg border border-border bg-card shadow-sm",
          className
        )}
      >
        {/* Agent Icon */}
        <div className={cn("p-2 rounded-full", agent?.bgColor)}>
          <Icon className={cn("h-5 w-5", agent?.color)} />
        </div>

        {/* Agent Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground truncate">
              {agent?.name}
            </h3>
            {/* Status Badge */}
            <div className={cn("flex items-center gap-1.5 text-xs font-medium", statusInfo.color)}>
              {StatusIcon && (
                <StatusIcon className={cn("h-3.5 w-3.5", status === "thinking" || status === "working" ? "animate-spin" : "")} />
              )}
              <span>{statusInfo.label}</span>
            </div>
          </div>
          
          <p className="text-xs text-muted-foreground mt-0.5">
            {statusMessage || agent?.description}
          </p>
          
          {workflowStatus && (
            <p className="text-xs text-muted-foreground mt-1 font-mono">
              Status: {workflowStatus}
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
