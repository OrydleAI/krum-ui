"use client"

import React from "react"
import { motion } from "framer-motion"
import { Check, FileText, Users, Layers, ListTodo, Code } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type WorkflowStep = "brief" | "prd" | "architecture" | "stories" | "implementation"

interface WorkflowProgressProps {
  currentStep: WorkflowStep
  onStepClick?: (step: WorkflowStep) => void
  className?: string
  variant?: "default" | "compact"
  isProcessing?: boolean
}

const steps: Array<{ id: WorkflowStep; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "brief", label: "Brief", icon: FileText },
  { id: "prd", label: "PRD", icon: Users },
  { id: "architecture", label: "Architecture", icon: Layers },
  { id: "stories", label: "Stories", icon: ListTodo },
  { id: "implementation", label: "Implementation", icon: Code },
]

export function WorkflowProgress({ currentStep, onStepClick, className, variant = "default", isProcessing = false }: WorkflowProgressProps) {
  const currentIndex = steps.findIndex((step) => step.id === currentStep)

  if (variant === "compact") {
    return (
      <div className={cn("flex items-center gap-1", className)}>
        {steps.map((step, index) => {
          const isCompleted = index < currentIndex
          const isCurrent = index === currentIndex
          const isClickable = isCompleted || isCurrent

          return (
            <React.Fragment key={step.id}>
              <Button
                variant={isCurrent ? "default" : isCompleted ? "secondary" : "outline"}
                size="sm"
                className={cn(
                  "h-8 w-8 p-0",
                  !isClickable && "opacity-50 cursor-not-allowed",
                  isClickable && "hover:scale-105 transition-transform",
                )}
                disabled={!isClickable}
                onClick={() => isClickable && onStepClick?.(step.id)}
              >
                {isCompleted ? <Check className="h-4 w-4" /> : <step.icon className="h-4 w-4" />}
              </Button>
              {index < steps.length - 1 && (
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: isCompleted ? 1 : 0 }}
                  className="w-4 h-0.5 bg-primary origin-left"
                />
              )}
            </React.Fragment>
          )
        })}
      </div>
    )
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      {steps.map((step, index) => {
          const isCompleted = index < currentIndex
          const isCurrent = index === currentIndex
          const isPending = index > currentIndex
          const isClickable = isCompleted || isCurrent

          return (
            <React.Fragment key={step.id}>
              <Button
                variant={isCurrent ? "default" : isCompleted ? "secondary" : "outline"}
                size="sm"
                className={cn(
                  "flex items-center gap-2",
                  isPending && "opacity-50",
                  isClickable && "hover:scale-105 transition-transform",
                )}
                disabled={!isClickable}
                onClick={() => isClickable && onStepClick?.(step.id)}
              >
                {isCompleted ? <Check className="h-4 w-4" /> : <step.icon className="h-4 w-4" />}
                {step.label}
              </Button>

              {index < steps.length - 1 && (
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: isCompleted ? 1 : 0 }}
                  className="w-8 h-0.5 bg-primary origin-left"
                />
              )}
            </React.Fragment>
          )
        })}
    </div>
  )
}
