"use client"

import React from "react"
import { motion } from "framer-motion"
import { Check, Loader2, Clock, Brain, FileText, ListChecks, Palette, Code2, Users, Shield, Wrench, CheckCircle2, Play, CircleDot } from "lucide-react"
import { cn } from "@/lib/utils"
import type { WorkflowStatus } from "@/lib/types/agent-state"

// Re-export WorkflowStatus as WorkflowStep for backward compatibility
export type WorkflowStep = WorkflowStatus

interface AgentStep {
  id: string
  label: string
  icon: React.ElementType
  color: string
  activeStatuses: WorkflowStatus[]
  completedStatuses: WorkflowStatus[]
}

const agentSteps: AgentStep[] = [
  {
    id: "analyst",
    label: "Analyst",
    icon: FileText,
    color: "blue",
    activeStatuses: ["analyzing"],
    completedStatuses: ["analyzed"]
  },
  {
    id: "pm",
    label: "PM",
    icon: ListChecks,
    color: "green",
    activeStatuses: ["planning"],
    completedStatuses: ["planned"]
  },
  {
    id: "ux",
    label: "UX",
    icon: Palette,
    color: "pink",
    activeStatuses: ["designing"],
    completedStatuses: ["designed"]
  },
  {
    id: "architect",
    label: "Architect",
    icon: Code2,
    color: "indigo",
    activeStatuses: ["architecting"],
    completedStatuses: ["architected"]
  },
  {
    id: "scrum",
    label: "Scrum",
    icon: Users,
    color: "orange",
    activeStatuses: ["scrum_planning"],
    completedStatuses: ["scrum_planned"]
  },
  {
    id: "po",
    label: "PO",
    icon: Shield,
    color: "teal",
    activeStatuses: ["po_validation"],
    completedStatuses: ["po_validated"]
  },
  {
    id: "programmer",
    label: "Programmer",
    icon: Wrench,
    color: "violet",
    activeStatuses: ["programming"],
    completedStatuses: ["programmed"]
  },
  {
    id: "qa",
    label: "QA",
    icon: CheckCircle2,
    color: "red",
    activeStatuses: ["qa_review"],
    completedStatuses: ["qa_reviewed"]
  }
]

interface EnhancedWorkflowProgressProps {
  currentStep: WorkflowStatus
  isProcessing?: boolean
  showLabels?: boolean
  size?: "sm" | "md" | "lg"
  orientation?: "horizontal" | "vertical"
  className?: string
}

export function EnhancedWorkflowProgress({
  currentStep,
  isProcessing = false,
  showLabels = true,
  size = "md",
  orientation = "horizontal",
  className
}: EnhancedWorkflowProgressProps) {
  // Define the order of completion for status comparison
  const statusOrder: WorkflowStatus[] = [
    "idle",
    "analyzing", "analyzed",
    "planning", "planned", "awaiting_approval",
    "designing", "designed",
    "architecting", "architected",
    "scrum_planning", "scrum_planned",
    "po_validation", "po_validated",
    "programming", "programmed",
    "qa_review", "qa_reviewed",
    "completed", "error", "paused"
  ]

  const getStepStatus = (step: AgentStep, index: number) => {
    // Check if this step is active
    const isActive = step.activeStatuses.includes(currentStep)
    
    // Check if this step is completed - compare positions in the workflow
    const currentIndex = statusOrder.indexOf(currentStep)
    const isCompleted = step.completedStatuses.some(status => {
      const statusIndex = statusOrder.indexOf(status)
      return currentIndex > statusIndex || currentStep === status
    })
    
    // Special handling for completed status
    if (currentStep === "completed") {
      return { isActive: false, isCompleted: true, isPending: false }
    }
    
    return { isActive, isCompleted, isPending: !isActive && !isCompleted }
  }

  const sizeClasses = {
    sm: { icon: "h-4 w-4", circle: "w-8 h-8", text: "text-xs", connector: "h-0.5" },
    md: { icon: "h-5 w-5", circle: "w-10 h-10", text: "text-sm", connector: "h-1" },
    lg: { icon: "h-6 w-6", circle: "w-12 h-12", text: "text-base", connector: "h-1" }
  }

  const sizes = sizeClasses[size]

  const isHorizontal = orientation === "horizontal"

  return (
    <div className={cn(
      "flex gap-2 p-4 rounded-lg bg-muted/30 border border-border",
      isHorizontal ? "flex-row items-center overflow-x-auto" : "flex-col items-start",
      className
    )}>
      {agentSteps.map((step, index) => {
        const { isActive, isCompleted, isPending } = getStepStatus(step, index)
        const Icon = step.icon
        const colorClasses = {
          blue: { bg: "bg-blue-500", text: "text-blue-600", border: "border-blue-500" },
          green: { bg: "bg-green-500", text: "text-green-600", border: "border-green-500" },
          pink: { bg: "bg-pink-500", text: "text-pink-600", border: "border-pink-500" },
          indigo: { bg: "bg-indigo-500", text: "text-indigo-600", border: "border-indigo-500" },
          orange: { bg: "bg-orange-500", text: "text-orange-600", border: "border-orange-500" },
          teal: { bg: "bg-teal-500", text: "text-teal-600", border: "border-teal-500" },
          violet: { bg: "bg-violet-500", text: "text-violet-600", border: "border-violet-500" },
          red: { bg: "bg-red-500", text: "text-red-600", border: "border-red-500" }
        }
        const colors = colorClasses[step.color as keyof typeof colorClasses]

        return (
          <React.Fragment key={step.id}>
            <div className={cn(
              "flex items-center gap-2",
              isHorizontal ? "flex-row" : "flex-col items-start"
            )}>
              {/* Circle with Icon */}
              <motion.div
                initial={false}
                animate={isActive && isProcessing ? { scale: [1, 1.1, 1] } : { scale: 1 }}
                transition={{ repeat: isActive && isProcessing ? Infinity : 0, duration: 1.5 }}
                className={cn(
                  "rounded-full flex items-center justify-center border-2 transition-all",
                  sizes.circle,
                  isCompleted && `${colors.bg} ${colors.border} text-white shadow-md`,
                  isActive && `${colors.bg} ${colors.border} text-white shadow-lg`,
                  isPending && "bg-gray-100 border-gray-300 text-gray-400 dark:bg-gray-800 dark:border-gray-700"
                )}
              >
                {isCompleted && !isActive ? (
                  <Check className={sizes.icon} />
                ) : isActive && isProcessing ? (
                  <Loader2 className={cn(sizes.icon, "animate-spin")} />
                ) : (
                  <Icon className={sizes.icon} />
                )}
              </motion.div>

              {/* Label */}
              {showLabels && (
                <div className={cn(
                  "flex flex-col",
                  !isHorizontal && "ml-2"
                )}>
                  <span className={cn(
                    "font-medium whitespace-nowrap",
                    sizes.text,
                    isCompleted || isActive ? "text-foreground" : "text-muted-foreground"
                  )}>
                    {step.label}
                  </span>
                  {isActive && (
                    <span className="text-xs text-muted-foreground">
                      {isProcessing ? "In progress..." : "Active"}
                    </span>
                  )}
                  {isCompleted && !isActive && (
                    <span className="text-xs text-green-600 dark:text-green-400">
                      ✓ Completed
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Connector Line */}
            {index < agentSteps.length - 1 && (
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: isCompleted ? 1 : 0 }}
                transition={{ duration: 0.3 }}
                className={cn(
                  isHorizontal ? `${sizes.connector} flex-shrink-0 origin-left` : "w-0.5 h-8 ml-5 origin-top",
                  isCompleted ? `${colors.bg}` : "bg-gray-300 dark:bg-gray-700",
                  isHorizontal ? "w-8" : ""
                )}
                style={isHorizontal ? {} : { scaleY: isCompleted ? 1 : 0 }}
              />
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}

// Compact version for smaller spaces
export function CompactWorkflowProgress({
  currentStep,
  isProcessing = false,
  className
}: {
  currentStep: WorkflowStatus
  isProcessing?: boolean
  className?: string
}) {
  return (
    <EnhancedWorkflowProgress
      currentStep={currentStep}
      isProcessing={isProcessing}
      showLabels={false}
      size="sm"
      orientation="horizontal"
      className={className}
    />
  )
}
