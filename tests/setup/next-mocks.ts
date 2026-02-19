/**
 * Shared mocks for Next.js App Router internals.
 * Import in individual test files or add to setupFiles when needed.
 *
 * Usage:
 *   import "@/tests/setup/next-mocks";
 */
import { vi } from "vitest";

// Mock Next.js navigation hooks
vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  })),
  useSearchParams: vi.fn(() => new URLSearchParams()),
  usePathname: vi.fn(() => "/"),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

// Mock next-auth session
vi.mock("next-auth/react", () => ({
  useSession: vi.fn(() => ({
    data: {
      user: { id: "test-user-id", name: "Test User", email: "test@example.com" },
      expires: new Date(Date.now() + 86_400_000).toISOString(),
    },
    status: "authenticated",
  })),
  signIn: vi.fn(),
  signOut: vi.fn(),
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
}));
