import { getServerSession } from "next-auth/next"
import { authOptions } from "./config"

export async function getServerAuthSession() {
  return await getServerSession(authOptions)
}

export async function requireAuth() {
  const session = await getServerAuthSession()
  if (!session) {
    throw new Error("Authentication required")
  }
  return session
}
