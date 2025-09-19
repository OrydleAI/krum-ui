import { AuthOptions } from "next-auth"
import { PrismaAdapter } from "@next-auth/prisma-adapter"
import { Adapter, AdapterAccount } from "next-auth/adapters"
import GoogleProvider from "next-auth/providers/google"
import GitHubProvider from "next-auth/providers/github"
import CredentialsProvider from "next-auth/providers/credentials"
import { prisma } from "@/lib/db"
import { verifyPassword } from "./password"
import "./types" // Import type extensions

// Custom adapter wrapper to transform snake_case to camelCase
function createCustomPrismaAdapter(): Adapter {
  const adapter = PrismaAdapter(prisma)
  
  return {
    ...adapter,
    async linkAccount(account: AdapterAccount) {
      // Transform snake_case fields to camelCase for Prisma
      const transformedAccount: AdapterAccount = {
        userId: account.userId,
        type: account.type,
        provider: account.provider,
        providerAccountId: account.providerAccountId,
        accessToken: (account as any).access_token || account.accessToken,
        refreshToken: (account as any).refresh_token || account.refreshToken,
        expiresAt: (account as any).expires_at || account.expiresAt,
        tokenType: (account as any).token_type || account.tokenType,
        scope: account.scope,
        idToken: (account as any).id_token || account.idToken,
        sessionState: (account as any).session_state || account.sessionState,
      }
      
      // Remove undefined values
      Object.keys(transformedAccount).forEach(key => {
        if (transformedAccount[key as keyof AdapterAccount] === undefined) {
          delete transformedAccount[key as keyof AdapterAccount]
        }
      })
      
      return adapter.linkAccount!(transformedAccount)
    }
  }
}

export const authOptions: AuthOptions = {
  adapter: createCustomPrismaAdapter(),
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_ID!,
      clientSecret: process.env.GOOGLE_SECRET!,
      allowDangerousEmailAccountLinking: true,
    }),
    GitHubProvider({
      clientId: process.env.GH_ID!,
      clientSecret: process.env.GH_SECRET!,
      allowDangerousEmailAccountLinking: true,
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
    async jwt({ token, user, account }) {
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
  },
  pages: {
    signIn: "/login",
  },
}
