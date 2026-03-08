"use client"

import { Search, Zap, TrendingUp, Users, Target, Lightbulb } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

interface ToolsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const tools = [
  {
    icon: Search,
    name: "Market Research",
    description: "Analyze market trends, competitors, and opportunities for your project",
    color: "text-blue-400",
  },
  {
    icon: Zap,
    name: "Brainstorm Ideas",
    description: "Generate creative solutions and feature ideas using AI assistance",
    color: "text-violet-400",
  },
  {
    icon: TrendingUp,
    name: "Technology Analysis",
    description: "Get recommendations on the best tech stack for your project",
    color: "text-emerald-400",
  },
  {
    icon: Users,
    name: "User Persona Creation",
    description: "Define target users and create detailed user personas",
    color: "text-amber-400",
  },
  {
    icon: Target,
    name: "Goal Setting",
    description: "Define clear objectives and success metrics for your project",
    color: "text-red-400",
  },
  {
    icon: Lightbulb,
    name: "Innovation Workshop",
    description: "Explore cutting-edge features and innovative approaches",
    color: "text-yellow-400",
  },
]

export function ToolsModal({ open, onOpenChange }: ToolsModalProps) {
  const handleToolSelect = (toolName: string) => {
    console.log("Selected tool:", toolName)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl bg-panel border-border">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">AI-Powered Tools</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">Choose from our suite of AI tools to enhance your project planning</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 py-2">
          {tools.map((tool, index) => (
            <Button
              key={index}
              variant="outline"
              className="h-auto p-3 justify-start bg-transparent border-border hover:bg-muted/40 hover:border-primary/30 transition-colors"
              onClick={() => handleToolSelect(tool.name)}
            >
              <div className="flex items-start gap-3 w-full">
                <div className="p-1.5 rounded-sm bg-muted/60 shrink-0">
                  <tool.icon className={`h-4 w-4 ${tool.color}`} />
                </div>
                <div className="flex-1 text-left">
                  <h3 className="font-medium text-xs text-foreground mb-0.5">{tool.name}</h3>
                  <p className="text-[10px] text-muted-foreground leading-relaxed">{tool.description}</p>
                </div>
              </div>
            </Button>
          ))}
        </div>

        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
