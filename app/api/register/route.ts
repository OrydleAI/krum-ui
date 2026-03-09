import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db"
import { hashPassword, validatePassword } from "@/lib/auth/password"
import { checkRateLimit, AUTH_RATE_LIMITS } from "@/lib/auth/rate-limit"
import { generateVerificationToken, sendVerificationEmail } from "@/lib/auth/verification"

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  )
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request)
  const result = checkRateLimit(`register:${ip}`, AUTH_RATE_LIMITS.register)

  if (!result.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(result.retryAfterSeconds),
          "X-RateLimit-Remaining": "0",
        },
      }
    )
  }

  try {
    const { email, password, name } = await request.json()

    // Validate required fields
    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      )
    }

    // Validate password strength
    const passwordValidation = validatePassword(password)
    if (!passwordValidation.isValid) {
      return NextResponse.json(
        { error: "Password validation failed", details: passwordValidation.errors },
        { status: 400 }
      )
    }

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email }
    })

    if (existingUser) {
      return NextResponse.json(
        { error: "User with this email already exists" },
        { status: 409 }
      )
    }

    // Hash password and create user
    const password_hash = await hashPassword(password)
    
    const user = await prisma.user.create({
      data: {
        email,
        name,
        password_hash: password_hash,
        email_verified: false
      }
    })

    // Send verification email
    try {
      const token = await generateVerificationToken(email)
      await sendVerificationEmail(email, token)
    } catch (emailError) {
      console.error("Failed to send verification email:", emailError)
      // Don't block registration if email fails — user can resend later
    }

    // Return success (don't include password hash)
    return NextResponse.json({
      success: true,
      needsVerification: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name
      }
    })

  } catch (error) {
    console.error("Registration error:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
