import { NextResponse } from "next/server"
import { withAuth } from "next-auth/middleware"

export default withAuth(
  function middleware(req) {
    // Block /dev/* routes in production
    if (req.nextUrl.pathname.startsWith("/dev")) {
      if (process.env.NODE_ENV !== "development") {
        return new NextResponse(null, { status: 404 })
      }
      // Dev pages don't require auth — let them through
      return NextResponse.next()
    }

    return null
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        // Dev routes bypass auth check (handled above)
        if (req.nextUrl.pathname.startsWith("/dev")) return true
        return !!token
      }
    },
  }
)

// Protect these routes + gate dev routes
export const config = {
  matcher: [
    "/chat/:path*",
    "/dashboard/:path*",
    "/projects/:path*",
    "/dev/:path*",
  ]
}
