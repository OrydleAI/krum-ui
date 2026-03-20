"use client"

import React, { useState } from "react"
import { motion } from "framer-motion"
<<<<<<< Updated upstream
import { CheckCircle2, XCircle, MessageSquare, ChevronDown, ChevronUp, Clock } from "lucide-react"
=======
import { CheckCircle2, XCircle, MessageSquare, ChevronDown, ChevronUp, Clock, ShieldAlert, Shield, ShieldCheck, AlertTriangle, FileText, Code2, LayoutDashboard } from "lucide-react"
>>>>>>> Stashed changes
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
  supervisor: "Supervisor",
  pm: "Product Manager",
  architect: "Technical Architect",
  engineer: "Engineer",
  diagram: "Diagram",
}

<<<<<<< Updated upstream
interface ApprovalCheckpointCardProps {
  checkpoint: ApprovalCheckpoint
  onApprove: (checkpointId: string, feedback?: string) => void | Promise<void>
  onReject: (checkpointId: string, feedback: string) => void | Promise<void>
=======
const RiskBadge = ({ level }: { level: string }) => {
  switch (level) {
    case 'CRITICAL': return <Badge variant="destructive" className="bg-red-700 h-5 px-1.5"><ShieldAlert className="w-3 h-3 mr-1" /> CRITICAL</Badge>;
    case 'HIGH': return <Badge variant="destructive" className="bg-orange-600 h-5 px-1.5"><AlertTriangle className="w-3 h-3 mr-1" /> HIGH</Badge>;
    case 'MEDIUM': return <Badge variant="secondary" className="bg-yellow-500/20 text-yellow-600 h-5 px-1.5"><Shield className="w-3 h-3 mr-1" /> MEDIUM</Badge>;
    default: return <Badge variant="outline" className="text-green-600 h-5 px-1.5"><ShieldCheck className="w-3 h-3 mr-1" /> LOW</Badge>;
  }
}

const DiffPreview = ({ toolName, args }: { toolName: string, args: any }) => {
  if (toolName === 'write_file' || toolName === 'edit_file') {
    const filePath = args.file_path || args.path || args.target_file || "Unknown file";
    const content = args.content || args.replacement || args.new_content || args.code || args.code_content || "";
    
    return (
      <div className="mt-2 border border-border/50 rounded-md overflow-hidden bg-[#0d1117]">
        <div className="bg-[#161b22] border-b border-border/50 px-3 py-1.5 text-[10px] text-muted-foreground font-mono flex justify-between items-center">
          <span className="text-blue-400">{filePath}</span>
          <span className="text-[9px] uppercase tracking-wider">{toolName === 'write_file' ? 'NEW FILE' : 'MODIFIED'}</span>
        </div>
        <pre className="p-3 text-[11px] text-[#e6edf3] font-mono overflow-x-auto max-h-[300px]">
          <code>{content}</code>
        </pre>
      </div>
    );
  }
  return null;
}

const ReviewTargetIcon = ({ target }: { target: string }) => {
  switch (target) {
    case 'document': return <FileText className="w-3.5 h-3.5" />;
    case 'diagram': return <LayoutDashboard className="w-3.5 h-3.5" />;
    default: return <Code2 className="w-3.5 h-3.5" />;
  }
}

const FileReviewContent = ({ fileReview }: { fileReview: any }) => {
  const reviewTarget = fileReview.review_target || 'code';
  const agentName = fileReview.agent_name || 'engineer';
  const filePath = fileReview.file_path || '';
  const fileContent = fileReview.file_content || '';
  const diff = fileReview.diff || '';

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <ReviewTargetIcon target={reviewTarget} />
        <span className="uppercase tracking-wider font-medium">{reviewTarget} review</span>
        <span>•</span>
        <span>by {agentDisplayNames[agentName as AgentType] || agentName}</span>
      </div>

      <div className="bg-[#0d1117] border border-border/50 rounded-md overflow-hidden">
        <div className="bg-[#161b22] border-b border-border/50 px-3 py-1.5 text-[10px] text-muted-foreground font-mono flex justify-between items-center">
          <span className="text-blue-400">{filePath}</span>
          <Badge variant="outline" className="h-4 text-[9px] uppercase tracking-wider">
            {reviewTarget}
          </Badge>
        </div>
        {diff ? (
          <pre className="p-3 text-[11px] text-[#e6edf3] font-mono overflow-x-auto max-h-[400px]">
            <code>{diff}</code>
          </pre>
        ) : reviewTarget === 'diagram' ? (
          <div className="p-4">
            <MarkdownContent content={fileContent.startsWith('```') ? fileContent : `\`\`\`mermaid\n${fileContent}\n\`\`\``} />
          </div>
        ) : reviewTarget === 'document' ? (
          <div className="p-4">
            <MarkdownContent content={fileContent} />
          </div>
        ) : (
          <pre className="p-3 text-[11px] text-[#e6edf3] font-mono overflow-x-auto max-h-[400px]">
            <code>{fileContent}</code>
          </pre>
        )}
      </div>
    </div>
  );
}

interface ApprovalCheckpointCardProps {
  checkpoint: ApprovalCheckpoint
  onApprove: (checkpointId: string, feedback?: string, editedAction?: Record<string, any>) => void | Promise<void>
  onReject: (checkpointId: string, feedback: string, target?: string) => void | Promise<void>
  onEscalate?: (checkpointId: string, feedback?: string) => void | Promise<void>
>>>>>>> Stashed changes
  className?: string
}

export function ApprovalCheckpointCard({
  checkpoint,
  onApprove,
  onReject,
  className
}: ApprovalCheckpointCardProps) {
  const [feedback, setFeedback] = useState("")
<<<<<<< Updated upstream
  const [isExpanded, setIsExpanded] = useState(checkpoint.status === "pending")
  const [isSubmitting, setIsSubmitting] = useState(false)

=======
  const [editedActionJson, setEditedActionJson] = useState("")
  const [reviewTarget, setReviewTarget] = useState<string>("both")
  const [isExpanded, setIsExpanded] = useState(checkpoint.status === "pending")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const parsedEditedAction = useMemo(() => {
    if (!editedActionJson.trim()) return null
    try {
      return JSON.parse(editedActionJson)
    } catch {
      return null
    }
  }, [editedActionJson])

  // Detect file review interrupt data from checkpoint context
  const fileReviewData = useMemo(() => {
    if (checkpoint.fileReview) return checkpoint.fileReview;
    return null;
  }, [checkpoint])

>>>>>>> Stashed changes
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
      const target = fileReviewData ? reviewTarget : undefined
      await onReject(checkpoint.id, feedback, target)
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
      "border overflow-hidden transition-all",
      isPending && "border-yellow-600/40 bg-yellow-950/10",
      isApproved && "border-green-700/40 bg-green-950/10",
      isRejected && "border-red-700/40 bg-red-950/10",
      className
    )}>
      {/* Header */}
      <div 
        className="flex items-center justify-between p-3 cursor-pointer hover:bg-muted/30"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-2.5 flex-1">
          {/* Status Icon */}
          <div className={cn(
            "p-1.5 rounded-sm",
            isPending && "bg-yellow-950/40",
            isApproved && "bg-green-950/40",
            isRejected && "bg-red-950/40"
          )}>
            {isApproved && <CheckCircle2 className="h-4 w-4 text-green-500" />}
            {isRejected && <XCircle className="h-4 w-4 text-red-500" />}
            {isPending && <MessageSquare className="h-4 w-4 text-yellow-500" />}
          </div>

          {/* Title */}
          <div className="flex-1">
            <h3 className="font-medium text-xs text-foreground">
              {isPending && "Approval Required: "}
              {isApproved && "Approved: "}
              {isRejected && "Rejected: "}
              {agentDisplayNames[checkpoint.agentName as AgentType] || checkpoint.agentName}
            </h3>
            <p className="text-[10px] text-muted-foreground">
              {new Date(checkpoint.timestamp).toLocaleString()}
            </p>
          </div>

          {/* Expand/Collapse */}
          {isExpanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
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
<<<<<<< Updated upstream
          {/* Agent Output */}
          <div className="p-3 bg-muted/20">
            <h4 className="text-[10px] font-medium text-muted-foreground mb-2 uppercase tracking-wide">
              Agent Output
            </h4>
            <div className="bg-card border border-border p-2.5 rounded-sm text-xs">
              <MarkdownContent content={checkpoint.agentOutput} />
            </div>
=======
          {/* Action Requests */}
          <div className="p-3 bg-muted/10">
            <h4 className="text-[10px] font-bold text-muted-foreground mb-3 uppercase tracking-wider">
              {checkpoint.hitlRequest ? "Requested Actions" : checkpoint.interruptId && fileReviewData ? "File Review" : "Agent Output"}
            </h4>
            
            {fileReviewData ? (
              <FileReviewContent fileReview={fileReviewData} />
            ) : checkpoint.hitlRequest ? (
              <div className="space-y-4">
                {checkpoint.hitlRequest.action_requests.map((action, idx) => (
                  <div key={idx} className="bg-card border border-border shadow-sm rounded-md overflow-hidden">
                    <div className="bg-muted/30 px-3 py-2 border-b border-border flex justify-between items-center">
                       <span className="font-mono font-semibold text-xs text-foreground">{action.name}</span>
                       <RiskBadge level={action.risk_level} />
                    </div>
                    <div className="p-3">
                      <div className="text-xs text-muted-foreground mb-3 flex items-start gap-2">
                        <Shield className="w-4 h-4 text-muted-foreground/60 shrink-0 mt-0.5" />
                        <span>{action.policy_reason}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 mb-3 text-[11px]">
                        <div className="bg-muted/20 border border-border/50 rounded px-2 py-1.5">
                          <div className="text-[10px] text-muted-foreground uppercase tracking-wide">Action Class</div>
                          <div className="font-medium">{action.action_class || 'UNKNOWN'}</div>
                        </div>
                        <div className="bg-muted/20 border border-border/50 rounded px-2 py-1.5">
                          <div className="text-[10px] text-muted-foreground uppercase tracking-wide">Blast Radius</div>
                          <div className="font-medium">{action.blast_radius || 'unreported'}</div>
                        </div>
                      </div>

                      {!!action.requires_second_approval && (
                        <div className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-300">
                          Two-step network trust required: approve URL/domain first, then approve fetched content before use.
                        </div>
                      )}

                      {!!action.constraints?.length && (
                        <div className="mb-3 rounded-md border border-border/50 bg-muted/20 px-2.5 py-2 text-[11px]">
                          <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">Constraints</div>
                          <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                            {action.constraints.map((constraint, cIdx) => (
                              <li key={`${idx}-constraint-${cIdx}`}>{constraint}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      
                      {Object.keys(action.args).length > 0 && action.name !== 'write_file' && action.name !== 'edit_file' && (
                        <div className="bg-muted/30 p-2.5 rounded-md font-mono text-[11px] overflow-x-auto border border-border/50 text-muted-foreground">
                          <pre>{JSON.stringify(action.args, null, 2)}</pre>
                        </div>
                      )}
                      
                      <DiffPreview toolName={action.name} args={action.args} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-card border border-border p-3 rounded-md text-sm">
                <MarkdownContent content={checkpoint.agentOutput} />
              </div>
            )}
>>>>>>> Stashed changes
          </div>

          {/* Existing Feedback (if any) */}
          {checkpoint.feedback && (
            <div className="p-3 bg-muted/20 border-t border-border">
              <h4 className="text-[10px] font-medium text-muted-foreground mb-2 uppercase tracking-wide">
                Feedback
              </h4>
              <p className="text-xs text-foreground bg-card p-2.5 rounded-sm border border-border">
                {checkpoint.feedback}
              </p>
            </div>
          )}

          {/* Action Area (only for pending) */}
          {isPending && (
            <div className="p-3 bg-card border-t border-border space-y-3">
<<<<<<< Updated upstream
              <div>
                <label className="text-[10px] font-medium text-muted-foreground mb-2 block uppercase tracking-wide">
                  Feedback (Optional)
                </label>
                <Textarea
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Add feedback or comments (required for rejection)"
                  className="min-h-[72px] resize-none text-xs"
                  disabled={isSubmitting}
                />
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={handleApprove}
                  disabled={isSubmitting}
                  className="flex-1 h-8 text-xs bg-green-700 hover:bg-green-600 text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                  Approve & Continue
                </Button>
                <Button
                  onClick={handleReject}
                  disabled={isSubmitting || !feedback.trim()}
                  variant="destructive"
                  className="flex-1 h-8 text-xs"
                >
                  <XCircle className="h-3.5 w-3.5 mr-1.5" />
                  Reject & Retry
                </Button>
              </div>
=======
              {/* Architecture target selector — Gate 3 special case */}
              {fileReviewData && fileReviewData.review_target === "document" && fileReviewData.agent_name === "architect" && (
                <div>
                  <label className="text-[10px] font-medium text-muted-foreground mb-2 block uppercase tracking-wide">
                    Regeneration Target
                  </label>
                  <select
                    value={reviewTarget}
                    onChange={(e) => setReviewTarget(e.target.value)}
                    className="w-full h-8 text-xs rounded-md border border-border bg-muted/20 px-2"
                    disabled={isSubmitting}
                  >
                    <option value="both">Regenerate architecture + diagram</option>
                    <option value="architecture">Just the architecture doc</option>
                    <option value="diagram">Just the C4 diagram</option>
                  </select>
                </div>
              )}
>>>>>>> Stashed changes

              {fileReviewData ? (
                <>
                  <div>
                    <label className="text-[10px] font-medium text-muted-foreground mb-2 block uppercase tracking-wide">
                      What do you think? (leave blank to approve)
                    </label>
                    <Textarea
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="Type feedback or leave blank..."
                      className="min-h-[60px] resize-none text-xs"
                      disabled={isSubmitting}
                    />
                  </div>

                  <div className="flex gap-2">
                    <Button
                      onClick={handleApprove}
                      disabled={isSubmitting}
                      className="flex-1 h-8 text-xs bg-green-700 hover:bg-green-600 text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                      Approve & continue
                    </Button>
                    <Button
                      onClick={handleReject}
                      disabled={isSubmitting || !feedback.trim()}
                      variant="destructive"
                      className="flex-1 h-8 text-xs"
                    >
                      <XCircle className="h-3.5 w-3.5 mr-1.5" />
                      Request changes
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="text-[10px] font-medium text-muted-foreground mb-2 block uppercase tracking-wide">
                      Feedback (Optional)
                    </label>
                    <Textarea
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="Add feedback or comments (required for rejection)"
                      className="min-h-[72px] resize-none text-xs"
                      disabled={isSubmitting}
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-medium text-muted-foreground mb-2 block uppercase tracking-wide">
                      Edited Parameters (Optional JSON)
                    </label>
                    <Textarea
                      value={editedActionJson}
                      onChange={(e) => setEditedActionJson(e.target.value)}
                      placeholder='{"name":"execute","args":{"command":"npm test"}}'
                      className="min-h-[72px] resize-none text-xs font-mono"
                      disabled={isSubmitting}
                    />
                  </div>

                  <div className="flex gap-2">
                    <Button
                      onClick={handleApprove}
                      disabled={isSubmitting}
                      className="flex-1 h-8 text-xs bg-green-700 hover:bg-green-600 text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                      Approve & Continue
                    </Button>
                    <Button
                      onClick={handleReject}
                      disabled={isSubmitting || !feedback.trim()}
                      variant="destructive"
                      className="flex-1 h-8 text-xs"
                    >
                      <XCircle className="h-3.5 w-3.5 mr-1.5" />
                      Reject & Retry
                    </Button>
                    {onEscalate && (
                      <Button
                        onClick={handleEscalate}
                        disabled={isSubmitting}
                        variant="outline"
                        className="flex-1 h-8 text-xs"
                      >
                        Escalate
                      </Button>
                    )}
                  </div>

                  <p className="text-[10px] text-muted-foreground text-center">
                    Approval continues to next agent — Rejection retries this agent
                  </p>
                </>
              )}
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
<<<<<<< Updated upstream
  onApprove: (checkpointId: string, feedback?: string) => void
  onReject: (checkpointId: string, feedback: string) => void
=======
  onApprove: (checkpointId: string, feedback?: string, editedAction?: Record<string, any>) => void
  onReject: (checkpointId: string, feedback: string, target?: string) => void
  onEscalate?: (checkpointId: string, feedback?: string) => void
>>>>>>> Stashed changes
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
