"use client"

import { useState, useEffect, Suspense } from "react"
import { signIn } from "next-auth/react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "sonner"
import { Github } from "lucide-react"

function LoginForm() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")
  const [verifyNotice, setVerifyNotice] = useState("")
  const [resending, setResending] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    const urlError = searchParams.get("error")
    if (urlError === "OAuthAccountNotLinked") {
      setError(
        "This email is already associated with a different sign-in method. " +
        "Please sign in using the provider you originally registered with."
      )
    } else if (urlError === "invalid-verification-link") {
      setError("Invalid verification link. Please request a new one.")
    } else if (urlError === "verification-expired") {
      setError("Verification link has expired. Please request a new one.")
    }

    if (searchParams.get("verified") === "true") {
      setVerifyNotice("Email verified successfully! You can now sign in.")
    }
    if (searchParams.get("verify") === "true") {
      setVerifyNotice("Please check your email and click the verification link before signing in.")
    }
  }, [searchParams])

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError("")

    try {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      })

      if (result?.error) {
        if (
          result.error === "EMAIL_NOT_VERIFIED" ||
          result.error.includes("EMAIL_NOT_VERIFIED")
        ) {
          setError("")
          setVerifyNotice("Please verify your email before signing in.")
        } else {
          setError("Invalid email or password")
        }
      } else {
        toast.success("Welcome back!", { description: "You have been successfully logged in." })
        router.push("/chat")
      }
    } catch {
      setError("An unexpected error occurred")
    } finally {
      setIsLoading(false)
    }
  }

  const handleOAuthLogin = async (provider: "google" | "github") => {
    setIsLoading(true)
    try {
      await signIn(provider, { callbackUrl: "/chat" })
    } catch {
      setError("OAuth login failed")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      {/* Grid background texture */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(64,64,64,0.15)_1px,transparent_1px),linear-gradient(90deg,rgba(64,64,64,0.15)_1px,transparent_1px)] bg-[size:32px_32px] pointer-events-none" />

      <div className="relative w-full max-w-sm">
        {/* Logo / Wordmark */}
        <div className="flex items-center justify-center gap-2 mb-8">
          <div className="flex items-center justify-center w-7 h-7 rounded-sm bg-primary">
            <span className="text-[13px] font-bold text-white font-mono leading-none">K</span>
          </div>
          <span className="text-sm font-semibold tracking-widest text-foreground uppercase font-mono">Krum</span>
        </div>

        {/* Panel */}
        <div className="bg-card border border-border rounded-sm p-6 space-y-5">
          <div className="space-y-1">
            <h1 className="text-sm font-semibold text-foreground">Sign in</h1>
            <p className="text-xs text-muted-foreground">Enter your credentials to continue</p>
          </div>

          {/* Error */}
          {error && (
            <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-sm px-3 py-2">
              {error}
            </div>
          )}

          {/* Verification notice (ishaan security flow) */}
          {verifyNotice && (
            <div className="text-xs text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded-sm px-3 py-2 space-y-1.5">
              <p>{verifyNotice}</p>
              {email && (
                <button
                  type="button"
                  disabled={resending}
                  className="underline underline-offset-2 text-blue-300 hover:text-blue-200 disabled:opacity-50"
                  onClick={async () => {
                    setResending(true)
                    try {
                      await fetch("/api/resend-verification", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ email }),
                      })
                      toast.success("Verification email sent")
                    } catch {
                      toast.error("Failed to resend email")
                    } finally {
                      setResending(false)
                    }
                  }}
                >
                  {resending ? "Sending..." : "Resend verification email"}
                </button>
              )}
            </div>
          )}

          {/* Email/Password Form */}
          <form onSubmit={handleEmailLogin} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs text-muted-foreground">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={isLoading}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs text-muted-foreground">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={isLoading}
                className="h-8 text-xs"
              />
            </div>
            <Button
              type="submit"
              className="w-full h-8 text-xs"
              disabled={isLoading}
            >
              {isLoading ? "Signing in..." : "Sign in"}
            </Button>
          </form>

          {/* Divider */}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-card px-2 text-[10px] uppercase tracking-widest text-muted-foreground">or</span>
            </div>
          </div>

          {/* OAuth */}
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOAuthLogin("google")}
              disabled={isLoading}
              className="h-8 text-xs gap-2"
            >
              {/* Google SVG */}
              <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              Google
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOAuthLogin("github")}
              disabled={isLoading}
              className="h-8 text-xs gap-2"
            >
              <Github className="w-3.5 h-3.5 shrink-0" />
              GitHub
            </Button>
          </div>
        </div>

        {/* Footer link */}
        <p className="text-center text-xs text-muted-foreground mt-4">
          No account?{" "}
          <Link href="/signup" className="text-foreground hover:text-primary transition-colors underline underline-offset-4">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <LoginForm />
    </Suspense>
  )
}
