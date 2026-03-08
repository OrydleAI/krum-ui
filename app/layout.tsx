import type React from "react"
import type { Metadata } from "next"
import { Inter, Space_Grotesk, JetBrains_Mono } from "next/font/google"
import "./globals.css"
import { ToastProvider } from "@/components/providers/toast-provider"
import { ClientLayout } from "@/components/providers/client-layout"
import AuthProvider from "@/components/providers/auth-provider"
import { Toaster } from "@/components/ui/sonner"

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  weight: ["400", "500", "600", "700"],
})

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-space-grotesk",
  weight: ["400", "500", "600", "700"],
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "700"],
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
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} dark antialiased`}
    >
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
