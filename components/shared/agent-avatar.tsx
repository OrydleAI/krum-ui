"use client"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

type AgentType = "analyst" | "pm" | "architect" | "sm"

interface AgentAvatarProps {
  agent: AgentType
  size?: "sm" | "md" | "lg" | "xl"
  showOnlineStatus?: boolean
  showLabel?: boolean
  className?: string
}

const agentConfig: Record<AgentType, { name: string; initials: string; color: string; bgColor: string }> = {
  analyst: {
    name: "Analyst",
    initials: "A",
    color: "text-blue-400",
    bgColor: "bg-blue-600",
  },
  pm: {
    name: "Product Manager",
    initials: "PM",
    color: "text-emerald-400",
    bgColor: "bg-emerald-700",
  },
  architect: {
    name: "Architect",
    initials: "AR",
    color: "text-violet-400",
    bgColor: "bg-violet-700",
  },
  sm: {
    name: "Scrum Master",
    initials: "SM",
    color: "text-amber-400",
    bgColor: "bg-amber-700",
  },
}

const sizeConfig = {
  sm: { avatar: "h-6 w-6", text: "text-xs", badge: "h-2 w-2" },
  md: { avatar: "h-8 w-8", text: "text-xs", badge: "h-2.5 w-2.5" },
  lg: { avatar: "h-10 w-10", text: "text-sm", badge: "h-3 w-3" },
  xl: { avatar: "h-12 w-12", text: "text-base", badge: "h-3.5 w-3.5" },
}

export function AgentAvatar({
  agent,
  size = "md",
  showOnlineStatus = false,
  showLabel = false,
  className,
}: AgentAvatarProps) {
  const config = agentConfig[agent]
  const sizes = sizeConfig[size]

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="relative">
        <Avatar className={sizes.avatar}>
          <AvatarFallback className={cn("text-white font-medium", sizes.text, config.bgColor)}>
            {config.initials}
          </AvatarFallback>
        </Avatar>
        {showOnlineStatus && (
          <Badge
            className={cn("absolute -bottom-0.5 -right-0.5 border-2 border-background bg-green-500 p-0", sizes.badge)}
          />
        )}
      </div>
      {showLabel && <span className={cn("font-medium", config.color, sizes.text)}>{config.name}</span>}
    </div>
  )
}
