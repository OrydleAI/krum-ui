import { AuthOptions } from "next-auth"
import { Adapter, AdapterAccount, AdapterSession, AdapterUser } from "next-auth/adapters"
import GoogleProvider from "next-auth/providers/google"
import GitHubProvider from "next-auth/providers/github"
import CredentialsProvider from "next-auth/providers/credentials"
import { encryptIfNeeded, decryptIfNeeded } from "./encryption"
import { prisma } from "@/lib/db"
import { verifyPassword } from "./password"
import "./types" // Import type extensions

// Custom adapter that handles snake_case database fields
function createCustomPrismaAdapter(): Adapter {
  return {
    async createUser(user: AdapterUser) {
      const created = await prisma.user.create({
        data: {
          email: user.email,
          name: user.name,
          image: user.image,
          email_verified: user.emailVerified ? true : false,
        },
      })
      return {
        id: created.id.toString(),
        email: created.email,
        name: created.name,
        image: created.image,
        emailVerified: created.email_verified ? new Date() : null,
      }
    },

    async getUser(id) {
      const user = await prisma.user.findUnique({
        where: { id: parseInt(id) },
      })
      if (!user) return null
      return {
        id: user.id.toString(),
        email: user.email,
        name: user.name,
        image: user.image,
        emailVerified: user.email_verified ? new Date() : null,
      }
    },

    async getUserByEmail(email) {
      const user = await prisma.user.findUnique({
        where: { email },
      })
      if (!user) return null
      return {
        id: user.id.toString(),
        email: user.email,
        name: user.name,
        image: user.image,
        emailVerified: user.email_verified ? new Date() : null,
      }
    },

    async getUserByAccount({ providerAccountId, provider }) {
      const account = await prisma.account.findFirst({
        where: {
          provider,
          provider_account_id: providerAccountId,
        },
        include: { user: true },
      })
      if (!account?.user) return null
      return {
        id: account.user.id.toString(),
        email: account.user.email,
        name: account.user.name,
        image: account.user.image,
        emailVerified: account.user.email_verified ? new Date() : null,
      }
    },

    async updateUser(user) {
      const updated = await prisma.user.update({
        where: { id: parseInt(user.id!) },
        data: {
          email: user.email,
          name: user.name,
          image: user.image,
          email_verified: user.emailVerified ? true : false,
        },
      })
      return {
        id: updated.id.toString(),
        email: updated.email,
        name: updated.name,
        image: updated.image,
        emailVerified: updated.email_verified ? new Date() : null,
      }
    },

    async deleteUser(userId) {
      await prisma.user.delete({
        where: { id: parseInt(userId) },
      })
    },

    async linkAccount(account: AdapterAccount) {
      await prisma.account.create({
        data: {
          user_id: parseInt(account.userId),
          type: account.type,
          provider: account.provider,
          provider_account_id: account.providerAccountId,
          refresh_token: encryptIfNeeded(account.refresh_token),
          access_token: encryptIfNeeded(account.access_token),
          expires_at: account.expires_at,
          token_type: account.token_type,
          scope: account.scope,
          id_token: encryptIfNeeded(account.id_token),
          session_state: account.session_state,
        },
      })
    },

    async unlinkAccount({ providerAccountId, provider }: Pick<AdapterAccount, "providerAccountId" | "provider">) {
      await prisma.account.deleteMany({
        where: {
          provider,
          provider_account_id: providerAccountId,
        },
      })
    },

    async createSession(session) {
      const created = await prisma.session.create({
        data: {
          session_token: session.sessionToken,
          user_id: parseInt(session.userId),
          expires: session.expires,
        },
      })
      return {
        sessionToken: created.session_token,
        userId: created.user_id.toString(),
        expires: created.expires,
      }
    },

    async getSessionAndUser(sessionToken) {
      const session = await prisma.session.findUnique({
        where: { session_token: sessionToken },
        include: { user: true },
      })
      if (!session) return null
      return {
        session: {
          sessionToken: session.session_token,
          userId: session.user_id.toString(),
          expires: session.expires,
        },
        user: {
          id: session.user.id.toString(),
          email: session.user.email,
          name: session.user.name,
          image: session.user.image,
          emailVerified: session.user.email_verified ? new Date() : null,
        },
      }
    },

    async updateSession(session) {
      const updated = await prisma.session.update({
        where: { session_token: session.sessionToken },
        data: {
          expires: session.expires,
        },
      })
      return {
        sessionToken: updated.session_token,
        userId: updated.user_id.toString(),
        expires: updated.expires,
      }
    },

    async deleteSession(sessionToken) {
      await prisma.session.delete({
        where: { session_token: sessionToken },
      })
    },

    async createVerificationToken(token) {
      const created = await prisma.verification_token.create({
        data: {
          identifier: token.identifier,
          token: token.token,
          expires: token.expires,
        },
      })
      return {
        identifier: created.identifier,
        token: created.token,
        expires: created.expires,
      }
    },

    async useVerificationToken({ identifier, token }) {
      try {
        const deleted = await prisma.verification_token.delete({
          where: {
            identifier_token: { identifier, token },
          },
        })
        return {
          identifier: deleted.identifier,
          token: deleted.token,
          expires: deleted.expires,
        }
      } catch {
        return null
      }
    },
  }
}

export const authOptions: AuthOptions = {
  adapter: createCustomPrismaAdapter(),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_ID!,
      clientSecret: process.env.GOOGLE_SECRET!,
    }),
    GitHubProvider({
      clientId: process.env.GH_ID!,
      clientSecret: process.env.GH_SECRET!,
    }),
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        const user = await prisma.user.findUnique({
          where: {
            email: credentials.email
          }
        })

        if (!user || !user.password_hash) {
          return null
        }

        const isPasswordValid = await verifyPassword(
          credentials.password,
          user.password_hash
        )

        if (!isPasswordValid) {
          return null
        }

        // Block login for unverified email accounts
        if (!user.email_verified) {
          throw new Error("EMAIL_NOT_VERIFIED")
        }

        return {
          id: user.id.toString(),
          email: user.email,
          name: user.name,
          image: user.image,
        }
      }
    })
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string
      }
      return session
    },
    async redirect({ url, baseUrl }) {
      // After successful sign in, redirect to home page
      // But respect error/signout redirects
      if (url.includes('/login') || url.includes('/signup')) {
        return url
      }
      
      if (url.startsWith(baseUrl)) {
        // Redirect to home instead of /chat
        if (url === baseUrl || url === `${baseUrl}/`) {
          return baseUrl
        }
        // Don't redirect to /chat after login
        if (url.includes('/chat')) {
          return baseUrl
        }
        return url
      }
      
      if (url.startsWith("/")) {
        return `${baseUrl}${url}`
      }
      
      return baseUrl
    },
  },
  pages: {
    signIn: "/login",
  },
}
