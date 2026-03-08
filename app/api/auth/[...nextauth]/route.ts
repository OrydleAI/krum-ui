import { NextRequest, NextResponse } from "next/server"
import NextAuth from "next-auth"
import { authOptions } from "@/lib/auth/config"
import { checkRateLimit, AUTH_RATE_LIMITS } from "@/lib/auth/rate-limit"

const authHandler = NextAuth(authOptions)

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  )
}

async function rateLimitedPOST(request: NextRequest, context: any) {
  const ip = getClientIp(request)
  const result = checkRateLimit(`login:${ip}`, AUTH_RATE_LIMITS.login)

  if (!result.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(result.retryAfterSeconds),
          "X-RateLimit-Remaining": "0",
        },
      }
    )
  }

  return authHandler(request, context)
}

export { authHandler as GET, rateLimitedPOST as POST }
