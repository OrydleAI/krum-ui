"use client"

import React from "react"
import { AGENT_STYLES, type AgentType } from "./hitl-tokens"

interface AgentTagProps {
  agent: AgentType
}

export function AgentTag({ agent }: AgentTagProps) {
  const s = AGENT_STYLES[agent]
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "4px 10px",
        borderRadius: 5,
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: "0.04em",
        background: s.bg,
        color: s.color,
        flexShrink: 0,
      }}
    >
      {s.label}
    </span>
  )
}
