import crypto from "crypto"
import { prisma } from "@/lib/db"

const TOKEN_EXPIRY_HOURS = 24

/**
 * Generate a verification token and store it in the database.
 * Returns the raw token string (to embed in the verification URL).
 */
export async function generateVerificationToken(email: string): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex")
  const expires = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000)

  // Delete any existing tokens for this email
  await prisma.verification_token.deleteMany({
    where: { identifier: email },
  })

  await prisma.verification_token.create({
    data: {
      identifier: email,
      token,
      expires,
    },
  })

  return token
}

/**
 * Verify a token and mark the user's email as verified.
 * Returns true on success, false if the token is invalid or expired.
 */
export async function verifyEmailToken(
  email: string,
  token: string
): Promise<boolean> {
  const record = await prisma.verification_token.findUnique({
    where: { identifier_token: { identifier: email, token } },
  })

  if (!record) return false
  if (record.expires < new Date()) {
    // Expired — clean up
    await prisma.verification_token.delete({
      where: { identifier_token: { identifier: email, token } },
    })
    return false
  }

  // Mark email verified and delete the token
  await prisma.$transaction([
    prisma.user.updateMany({
      where: { email },
      data: { email_verified: true },
    }),
    prisma.verification_token.delete({
      where: { identifier_token: { identifier: email, token } },
    }),
  ])

  return true
}

/**
 * Build the verification URL for embedding in an email.
 */
export function buildVerificationUrl(email: string, token: string): string {
  const base = process.env.NEXTAUTH_URL || "http://localhost:3010"
  const params = new URLSearchParams({ email, token })
  return `${base}/api/verify-email?${params.toString()}`
}

/**
 * Send a verification email.
 * - Uses Resend HTTP API when RESEND_API_KEY is set.
 * - Falls back to console logging in development.
 */
export async function sendVerificationEmail(
  email: string,
  token: string
): Promise<void> {
  const url = buildVerificationUrl(email, token)
  const apiKey = process.env.RESEND_API_KEY

  if (apiKey) {
    const fromAddress =
      process.env.EMAIL_FROM || "Krum AI <noreply@krum.ai>"

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [email],
        subject: "Verify your Krum AI email",
        html: `
          <h2>Welcome to Krum AI!</h2>
          <p>Click the link below to verify your email address:</p>
          <p><a href="${url}">Verify Email</a></p>
          <p>This link expires in ${TOKEN_EXPIRY_HOURS} hours.</p>
          <p>If you didn't create an account, you can safely ignore this email.</p>
        `,
      }),
    })

    if (!res.ok) {
      const body = await res.text()
      console.error("Failed to send verification email via Resend:", body)
      throw new Error("Failed to send verification email")
    }
  } else {
    // Development fallback — log to console
    console.log(
      `\n[EMAIL VERIFICATION] Send to: ${email}\n  URL: ${url}\n`
    )
  }
}
