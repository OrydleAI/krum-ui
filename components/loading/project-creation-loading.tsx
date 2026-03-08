"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Loader2, FileText, Search, File, Check } from "lucide-react"
import { Progress } from "@/components/ui/progress"

interface LoadingStep {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  duration: number
}

const steps: LoadingStep[] = [
  {
    id: "analyzing",
    label: "Analyzing requirements...",
    icon: FileText,
    duration: 2000,
  },
  {
    id: "researching",
    label: "Researching market...",
    icon: Search,
    duration: 3000,
  },
  {
    id: "generating",
    label: "Generating brief...",
    icon: File,
    duration: 2500,
  },
  {
    id: "finalizing",
    label: "Finalizing details...",
    icon: Check,
    duration: 1500,
  },
]

interface ProjectCreationLoadingProps {
  onComplete?: () => void
}

export function ProjectCreationLoading({ onComplete }: ProjectCreationLoadingProps) {
  const [currentStepIndex, setCurrentStepIndex] = useState(0)
  const [progress, setProgress] = useState(0)
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set())
  const onCompleteRef = useRef(onComplete)

  // Keep the ref in sync with the latest callback without triggering re-renders
  useEffect(() => {
    onCompleteRef.current = onComplete
  })

  useEffect(() => {
    const totalDuration = steps.reduce((acc, step) => acc + step.duration, 0)
    let elapsed = 0

    const interval = setInterval(() => {
      elapsed += 100
      const newProgress = Math.min((elapsed / totalDuration) * 100, 100)
      setProgress(newProgress)

      // Calculate which step should be active
      let cumulativeDuration = 0
      let newStepIndex = 0

      for (let i = 0; i < steps.length; i++) {
        cumulativeDuration += steps[i].duration
        if (elapsed < cumulativeDuration) {
          newStepIndex = i
          break
        } else {
          // Mark previous steps as completed
          setCompletedSteps((prev) => new Set([...prev, steps[i].id]))
        }
      }

      setCurrentStepIndex(newStepIndex)

      // Complete the loading process
      if (elapsed >= totalDuration) {
        setCompletedSteps((prev) => new Set([...prev, ...steps.map((s) => s.id)]))
        clearInterval(interval)
        setTimeout(() => {
          onCompleteRef.current?.()
        }, 500)
      }
    }, 100)

    return () => clearInterval(interval)
  }, [])

  return (
    <div className="fixed inset-0 bg-background/90 backdrop-blur-sm flex items-center justify-center z-50">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="bg-card border rounded-2xl shadow-xl p-8 w-full max-w-md mx-4"
      >
        {/* Header with logo and spinner */}
        <div className="text-center mb-8">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 2, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
            className="inline-flex items-center justify-center w-16 h-16 bg-primary/10 rounded-full mb-4"
          >
            <Loader2 className="w-8 h-8 text-primary" />
          </motion.div>
          <h2 className="text-2xl font-bold text-foreground mb-2 font-[family-name:var(--font-work-sans)]">
            Creating Project Brief
          </h2>
          <p className="text-muted-foreground font-[family-name:var(--font-open-sans)]">
            Our AI agents are working on your project...
          </p>
        </div>

        {/* Progress bar */}
        <div className="mb-8">
          <Progress value={progress} className="h-2" />
          <div className="flex justify-between text-xs text-muted-foreground mt-2">
            <span>0%</span>
            <span>{Math.round(progress)}%</span>
            <span>100%</span>
          </div>
        </div>

        {/* Steps */}
        <div className="space-y-4">
          {steps.map((step, index) => {
            const isCompleted = completedSteps.has(step.id)
            const isCurrent = index === currentStepIndex && !isCompleted
            const isPending = index > currentStepIndex && !isCompleted

            return (
              <motion.div
                key={step.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.1 }}
                className={`flex items-center gap-3 p-3 rounded-lg transition-all duration-300 ${
                  isCurrent ? "bg-primary/5 border border-primary/20" : ""
                }`}
              >
                {/* Step icon */}
                <div
                  className={`flex items-center justify-center w-8 h-8 rounded-full transition-all duration-300 ${
                    isCompleted
                      ? "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400"
                      : isCurrent
                        ? "bg-primary/10 text-primary"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  <AnimatePresence mode="wait">
                    {isCompleted ? (
                      <motion.div
                        key="check"
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        exit={{ scale: 0 }}
                        transition={{ duration: 0.2 }}
                      >
                        <Check className="w-4 h-4" />
                      </motion.div>
                    ) : (
                      <motion.div
                        key="icon"
                        animate={isCurrent ? { scale: [1, 1.1, 1] } : {}}
                        transition={{ duration: 1, repeat: Number.POSITIVE_INFINITY }}
                      >
                        <step.icon className="w-4 h-4" />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Step label */}
                <span
                  className={`font-medium transition-colors duration-300 font-[family-name:var(--font-open-sans)] ${
                    isCompleted
                      ? "text-green-600 dark:text-green-400"
                      : isCurrent
                        ? "text-primary"
                        : isPending
                          ? "text-muted-foreground"
                          : "text-foreground"
                  }`}
                >
                  {step.label}
                </span>

                {/* Loading indicator for current step */}
                {isCurrent && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="ml-auto">
                    <Loader2 className="w-4 h-4 text-primary animate-spin" />
                  </motion.div>
                )}
              </motion.div>
            )
          })}
        </div>

        {/* Footer message */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1 }}
          className="mt-8 text-center"
        >
          <p className="text-sm text-muted-foreground font-[family-name:var(--font-open-sans)]">
            This usually takes 30-60 seconds
          </p>
        </motion.div>
      </motion.div>
    </div>
  )
}
