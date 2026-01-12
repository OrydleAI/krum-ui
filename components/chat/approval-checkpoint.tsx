"use client"

import React, { useState } from "react"
import { motion } from "framer-motion"
import { CheckCircle2, XCircle, MessageSquare, ChevronDown, ChevronUp, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { MarkdownContent } from "./markdown-content"
import type { AgentType, ApprovalCheckpoint } from "@/lib/types/agent-state"

// Re-export type for backward compatibility
export type { ApprovalCheckpoint }

// Map agent type to display name
const agentDisplayNames: Record<AgentType, string> = {
  manager: "Manager",
  analyst: "Business Analyst",
  pm: "Product Manager",
  ux_expert: "UX Expert",
  architect: "Technical Architect",
  planner: "Planner",
  scrum_master: "Scrum Master",
  po: "Product Owner",
  programmer: "Programmer",
  qa: "QA Engineer"
}

interface ApprovalCheckpointCardProps {
  checkpoint: ApprovalCheckpoint
  onApprove: (checkpointId: string, feedback?: string) => void | Promise<void>
  onReject: (checkpointId: string, feedback: string) => void | Promise<void>
  className?: string
}

export function ApprovalCheckpointCard({
  checkpoint,
  onApprove,
  onReject,
  className
}: ApprovalCheckpointCardProps) {
  const [feedback, setFeedback] = useState("")
  const [isExpanded, setIsExpanded] = useState(checkpoint.status === "pending")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleApprove = async () => {
    setIsSubmitting(true)
    try {
      await onApprove(checkpoint.id, feedback || undefined)
      setFeedback("")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleReject = async () => {
    if (!feedback.trim()) {
      alert("Please provide feedback for rejection")
      return
    }
    
    setIsSubmitting(true)
    try {
      await onReject(checkpoint.id, feedback)
      setFeedback("")
    } finally {
      setIsSubmitting(false)
    }
  }

  const isPending = checkpoint.status === "pending"
  const isApproved = checkpoint.status === "approved"
  const isRejected = checkpoint.status === "rejected"

  return (
    <Card className={cn(
      "border-2 overflow-hidden transition-all",
      isPending && "border-yellow-500 bg-yellow-50/50 dark:bg-yellow-950/20",
      isApproved && "border-green-500 bg-green-50/50 dark:bg-green-950/20",
      isRejected && "border-red-500 bg-red-50/50 dark:bg-red-950/20",
      className
    )}>
      {/* Header */}
      <div 
        className="flex items-center justify-between p-4 cursor-pointer hover:bg-accent/50"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-3 flex-1">
          {/* Status Icon */}
          <div className={cn(
            "p-2 rounded-full",
            isPending && "bg-yellow-100 dark:bg-yellow-900",
            isApproved && "bg-green-100 dark:bg-green-900",
            isRejected && "bg-red-100 dark:bg-red-900"
          )}>
            {isApproved && <CheckCircle2 className="h-5 w-5 text-green-600" />}
            {isRejected && <XCircle className="h-5 w-5 text-red-600" />}
            {isPending && <MessageSquare className="h-5 w-5 text-yellow-600" />}
          </div>

          {/* Title */}
          <div className="flex-1">
            <h3 className="font-semibold text-sm">
              {isPending && "⏸️ Approval Required: "}
              {isApproved && "✅ Approved: "}
              {isRejected && "❌ Rejected: "}
              {agentDisplayNames[checkpoint.agentName as AgentType] || checkpoint.agentName}
            </h3>
            <p className="text-xs text-muted-foreground">
              {new Date(checkpoint.timestamp).toLocaleString()}
            </p>
          </div>

          {/* Expand/Collapse */}
          {isExpanded ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="border-t border-border"
        >
          {/* Agent Output */}
          <div className="p-4 bg-muted/30">
            <h4 className="text-xs font-semibold text-muted-foreground mb-2 uppercase">
              Agent Output
            </h4>
            <div className="prose prose-sm dark:prose-invert max-w-none bg-background p-3 rounded-md border">
              <MarkdownContent content={checkpoint.agentOutput} />
            </div>
          </div>

          {/* Existing Feedback (if any) */}
          {checkpoint.feedback && (
            <div className="p-4 bg-muted/30 border-t border-border">
              <h4 className="text-xs font-semibold text-muted-foreground mb-2 uppercase">
                Feedback
              </h4>
              <p className="text-sm text-foreground bg-background p-3 rounded-md border">
                {checkpoint.feedback}
              </p>
            </div>
          )}

          {/* Action Area (only for pending) */}
          {isPending && (
            <div className="p-4 bg-background border-t border-border space-y-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground mb-2 block uppercase">
                  Feedback (Optional)
                </label>
                <Textarea
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Add feedback or comments (required for rejection)"
                  className="min-h-[80px] resize-none"
                  disabled={isSubmitting}
                />
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={handleApprove}
                  disabled={isSubmitting}
                  className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                >
                  <CheckCircle2 className="h-4 w-4 mr-2" />
                  Approve & Continue
                </Button>
                <Button
                  onClick={handleReject}
                  disabled={isSubmitting || !feedback.trim()}
                  variant="destructive"
                  className="flex-1"
                >
                  <XCircle className="h-4 w-4 mr-2" />
                  Reject & Retry
                </Button>
              </div>

              <p className="text-xs text-muted-foreground text-center">
                Approval continues to next agent • Rejection retries this agent
              </p>
            </div>
          )}
        </motion.div>
      )}
    </Card>
  )
}

// Container for multiple checkpoints
interface ApprovalCheckpointsListProps {
  checkpoints: ApprovalCheckpoint[]
  onApprove: (checkpointId: string, feedback?: string) => void
  onReject: (checkpointId: string, feedback: string) => void
  className?: string
}

export function ApprovalCheckpointsList({
  checkpoints,
  onApprove,
  onReject,
  className
}: ApprovalCheckpointsListProps) {
  if (checkpoints.length === 0) {
    return null
  }

  return (
    <div className={cn("space-y-3", className)}>
      {checkpoints.map((checkpoint) => (
        <ApprovalCheckpointCard
          key={checkpoint.id}
          checkpoint={checkpoint}
          onApprove={onApprove}
          onReject={onReject}
        />
      ))}
    </div>
  )
}
