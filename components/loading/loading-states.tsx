"use client"

import type React from "react"

import { motion } from "framer-motion"
import { Loader2 } from "lucide-react"

// Simple loading spinner component
export function LoadingSpinner({ size = "default" }: { size?: "sm" | "default" | "lg" }) {
  const sizeClasses = {
    sm: "w-4 h-4",
    default: "w-6 h-6",
    lg: "w-8 h-8",
  }

  return (
    <motion.div
      animate={{ rotate: 360 }}
      transition={{ duration: 1, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
    >
      <Loader2 className={sizeClasses[size]} />
    </motion.div>
  )
}

// Full page loading overlay
export function LoadingOverlay({ message = "Loading..." }: { message?: string }) {
  return (
    <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-card rounded-lg shadow-lg p-6 flex flex-col items-center gap-4"
      >
        <LoadingSpinner size="lg" />
        <p className="text-muted-foreground font-[family-name:var(--font-open-sans)]">{message}</p>
      </motion.div>
    </div>
  )
}

// Skeleton loading component for content
export function SkeletonLoader({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: lines }).map((_, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0.6 }}
          animate={{ opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 1.5, repeat: Number.POSITIVE_INFINITY, delay: i * 0.1 }}
          className={`h-4 bg-muted rounded ${i === lines - 1 ? "w-3/4" : "w-full"}`}
        />
      ))}
    </div>
  )
}

// Button loading state
export function ButtonLoading({ children, loading = false }: { children: React.ReactNode; loading?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {loading && <LoadingSpinner size="sm" />}
      {children}
    </div>
  )
}
