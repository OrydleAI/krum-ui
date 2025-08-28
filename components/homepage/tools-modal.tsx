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
    color: "text-blue-600",
    bgColor: "bg-blue-50",
  },
  {
    icon: Zap,
    name: "Brainstorm Ideas",
    description: "Generate creative solutions and feature ideas using AI assistance",
    color: "text-purple-600",
    bgColor: "bg-purple-50",
  },
  {
    icon: TrendingUp,
    name: "Technology Analysis",
    description: "Get recommendations on the best tech stack for your project",
    color: "text-green-600",
    bgColor: "bg-green-50",
  },
  {
    icon: Users,
    name: "User Persona Creation",
    description: "Define target users and create detailed user personas",
    color: "text-orange-600",
    bgColor: "bg-orange-50",
  },
  {
    icon: Target,
    name: "Goal Setting",
    description: "Define clear objectives and success metrics for your project",
    color: "text-red-600",
    bgColor: "bg-red-50",
  },
  {
    icon: Lightbulb,
    name: "Innovation Workshop",
    description: "Explore cutting-edge features and innovative approaches",
    color: "text-yellow-600",
    bgColor: "bg-yellow-50",
  },
]

export function ToolsModal({ open, onOpenChange }: ToolsModalProps) {
  const handleToolSelect = (toolName: string) => {
    console.log("Selected tool:", toolName)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>AI-Powered Tools</DialogTitle>
          <DialogDescription>Choose from our suite of AI tools to enhance your project planning</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
          {tools.map((tool, index) => (
            <Button
              key={index}
              variant="outline"
              className="h-auto p-4 justify-start hover:scale-105 transition-all duration-200 bg-transparent"
              onClick={() => handleToolSelect(tool.name)}
            >
              <div className="flex items-start gap-3 w-full">
                <div className={`p-2 rounded-lg ${tool.bgColor}`}>
                  <tool.icon className={`h-5 w-5 ${tool.color}`} />
                </div>
                <div className="flex-1 text-left">
                  <h3 className="font-medium text-sm mb-1">{tool.name}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{tool.description}</p>
                </div>
              </div>
            </Button>
          ))}
        </div>

        <div className="flex justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
