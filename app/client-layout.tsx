"use client"

import type React from "react"
import { Work_Sans, Open_Sans } from "next/font/google"
import "./globals.css"
import { ToastProvider } from "@/components/providers/toast-provider"
import { useUIStore } from "@/lib/stores/app-store"
import { useEffect } from "react"

const workSans = Work_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-work-sans",
  weight: ["400", "600", "700"],
})

const openSans = Open_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-open-sans",
  weight: ["400", "500"],
})

function LayoutContent({ children }: { children: React.ReactNode }) {
  const { darkMode } = useUIStore()

  useEffect(() => {
    // <CHANGE> Apply dark mode class to document element
    if (darkMode) {
      document.documentElement.classList.add("dark")
    } else {
      document.documentElement.classList.remove("dark")
    }
  }, [darkMode])

  return (
    <html lang="en" className={`${workSans.variable} ${openSans.variable} antialiased ${darkMode ? "dark" : ""}`}>
      <body className="min-h-screen bg-background font-sans antialiased">
        {children}
        <ToastProvider />
      </body>
    </html>
  )
}

export default LayoutContent
