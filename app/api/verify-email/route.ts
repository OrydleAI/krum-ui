import { NextRequest, NextResponse } from "next/server"
import { verifyEmailToken } from "@/lib/auth/verification"

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const email = searchParams.get("email")
  const token = searchParams.get("token")

  if (!email || !token) {
    return NextResponse.redirect(
      new URL("/login?error=invalid-verification-link", request.url)
    )
  }

  const verified = await verifyEmailToken(email, token)

  if (verified) {
    return NextResponse.redirect(
      new URL("/login?verified=true", request.url)
    )
  }

  return NextResponse.redirect(
    new URL("/login?error=verification-expired", request.url)
  )
}
