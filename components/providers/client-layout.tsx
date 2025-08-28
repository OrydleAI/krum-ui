"use client"

import type React from "react"
import { useUIStore } from "@/lib/stores/app-store"
import { useEffect } from "react"
import { LangGraphAuthProvider } from "@/providers/langgraph-auth"

interface ClientLayoutProps {
  children: React.ReactNode
}

export function ClientLayout({ children }: ClientLayoutProps) {
  const { darkMode } = useUIStore()

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add("dark")
    } else {
      document.documentElement.classList.remove("dark")
    }
  }, [darkMode])

  return (
    <LangGraphAuthProvider>
      {children}
    </LangGraphAuthProvider>
  )
}
