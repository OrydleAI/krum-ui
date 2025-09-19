import type React from "react"
import type { Metadata } from "next"
import { Work_Sans, Open_Sans } from "next/font/google"
import "./globals.css"
import { ToastProvider } from "@/components/providers/toast-provider"
import { ClientLayout } from "@/components/providers/client-layout"
import AuthProvider from "@/components/providers/auth-provider"
import { Toaster } from "@/components/ui/sonner"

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

export const metadata: Metadata = {
  title: "Krum AI",
  description: "Multi-Agent AI Development Platform",
  generator: "v0.app",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${workSans.variable} ${openSans.variable} antialiased`}>
      <body className="min-h-screen bg-background font-sans antialiased">
        <AuthProvider>
          <ClientLayout>{children}</ClientLayout>
          <ToastProvider />
          <Toaster />
        </AuthProvider>
      </body>
    </html>
  )
}
