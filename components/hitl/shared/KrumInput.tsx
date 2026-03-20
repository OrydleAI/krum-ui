"use client"

import React, { useCallback, useRef } from "react"
import { KRUM_COLORS } from "./hitl-tokens"

interface KrumInputProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  multiline?: boolean
  rows?: number
}

export function KrumInput({ value, onChange, placeholder, multiline, rows = 2 }: KrumInputProps) {
  const ref = useRef<HTMLInputElement | HTMLTextAreaElement>(null)

  const baseStyle: React.CSSProperties = {
    width: "100%",
    background: KRUM_COLORS.bgInput,
    border: `1px solid ${KRUM_COLORS.border}`,
    borderRadius: 6,
    padding: "9px 12px",
    fontSize: 13,
    color: KRUM_COLORS.textPrimary,
    outline: "none",
    fontFamily: "inherit",
    resize: "none",
    lineHeight: 1.5,
  }

  const handleFocus = useCallback((e: React.FocusEvent<HTMLElement>) => {
    ;(e.target as HTMLElement).style.borderColor = KRUM_COLORS.accentBright
  }, [])
  const handleBlur = useCallback((e: React.FocusEvent<HTMLElement>) => {
    ;(e.target as HTMLElement).style.borderColor = KRUM_COLORS.border
  }, [])

  if (multiline) {
    return (
      <textarea
        ref={ref as React.RefObject<HTMLTextAreaElement>}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        style={baseStyle}
        onFocus={handleFocus}
        onBlur={handleBlur}
      />
    )
  }

  return (
    <input
      ref={ref as React.RefObject<HTMLInputElement>}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      style={baseStyle}
      onFocus={handleFocus}
      onBlur={handleBlur}
    />
  )
}
