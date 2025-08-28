"use client"

import React from "react"
import { motion } from "framer-motion"
import { Check, Loader2 } from "lucide-react"

interface WorkflowProgressProps {
  currentStep: "brief" | "prd" | "architecture" | "stories" | "implementation"
  isProcessing?: boolean
}

const steps = [
  { id: "brief", label: "Brief" },
  { id: "prd", label: "PRD" },
  { id: "architecture", label: "Architecture" },
  { id: "stories", label: "Stories" },
  { id: "implementation", label: "Implementation" },
] as const

export function WorkflowProgress({ currentStep, isProcessing = false }: WorkflowProgressProps) {
  const currentIndex = steps.findIndex((step) => step.id === currentStep)

  return (
    <div className="flex items-center gap-4">
      {steps.map((step, index) => {
        const isCompleted = index < currentIndex
        const isCurrent = index === currentIndex
        const isPending = index > currentIndex

        return (
          <React.Fragment key={step.id}>
            <div className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center border-2 ${
                  isCompleted
                    ? "bg-green-500 border-green-500 text-white"
                    : isCurrent
                      ? "bg-blue-500 border-blue-500 text-white"
                      : "bg-gray-100 border-gray-300 text-gray-400"
                }`}
              >
                {isCompleted ? (
                  <Check className="h-4 w-4" />
                ) : isCurrent && isProcessing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span className="text-sm font-medium">{index + 1}</span>
                )}
              </div>
              <span
                className={`text-sm font-medium ${
                  isCompleted || isCurrent ? "text-foreground" : "text-muted-foreground"
                }`}
              >
                {step.label}
              </span>
            </div>

            {index < steps.length - 1 && (
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: isCompleted ? 1 : 0 }}
                className="w-8 h-0.5 bg-green-500 origin-left"
              />
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}
