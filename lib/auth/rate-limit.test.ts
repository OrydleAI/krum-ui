/**
 * Tests for lib/auth/rate-limit.ts
 *
 * Testing intent:
 * - checkRateLimit allows requests below the configured limit
 * - checkRateLimit correctly counts remaining attempts
 * - checkRateLimit blocks once the limit is exceeded
 * - retryAfterSeconds is positive when blocked, zero when allowed
 * - Requests from different IPs are tracked independently
 * - AUTH_RATE_LIMITS preset values are correct
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { checkRateLimit, AUTH_RATE_LIMITS } from "./rate-limit"

// Isolated test-specific configs so we don't clash with shared module state
const TEST_CONFIG = { maxAttempts: 3, windowMs: 60_000 }
const SHORT_WINDOW_CONFIG = { maxAttempts: 2, windowMs: 500 }

// Use a unique IP prefix per test to avoid cross-test leakage from the
// module-level Map (which persists within the same test run).
let ipCounter = 0
function uniqueIp(): string {
  return `10.0.0.${++ipCounter}`
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

// ---------------------------------------------------------------------------
// Basic allow / block behaviour
// ---------------------------------------------------------------------------
describe("checkRateLimit", () => {
  it("allows the first request and returns full remaining count", () => {
    const ip = uniqueIp()
    const result = checkRateLimit(ip, TEST_CONFIG)
    expect(result.allowed).toBe(true)
    expect(result.remaining).toBe(TEST_CONFIG.maxAttempts - 1)
    expect(result.retryAfterSeconds).toBe(0)
  })

  it("decrements remaining on each allowed request", () => {
    const ip = uniqueIp()
    const r1 = checkRateLimit(ip, TEST_CONFIG)
    const r2 = checkRateLimit(ip, TEST_CONFIG)
    expect(r1.remaining).toBe(2)
    expect(r2.remaining).toBe(1)
  })

  it("blocks once the limit is reached", () => {
    const ip = uniqueIp()
    // Exhaust the allowance
    for (let i = 0; i < TEST_CONFIG.maxAttempts; i++) {
      checkRateLimit(ip, TEST_CONFIG)
    }
    const blocked = checkRateLimit(ip, TEST_CONFIG)
    expect(blocked.allowed).toBe(false)
    expect(blocked.remaining).toBe(0)
  })

  it("returns a positive retryAfterSeconds when blocked", () => {
    const ip = uniqueIp()
    for (let i = 0; i < TEST_CONFIG.maxAttempts; i++) {
      checkRateLimit(ip, TEST_CONFIG)
    }
    const blocked = checkRateLimit(ip, TEST_CONFIG)
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0)
  })

  it("allows a new request after the window expires", () => {
    const ip = uniqueIp()
    // Exhaust all attempts
    for (let i = 0; i < SHORT_WINDOW_CONFIG.maxAttempts; i++) {
      checkRateLimit(ip, SHORT_WINDOW_CONFIG)
    }
    expect(checkRateLimit(ip, SHORT_WINDOW_CONFIG).allowed).toBe(false)

    // Advance time past the window
    vi.advanceTimersByTime(SHORT_WINDOW_CONFIG.windowMs + 1)

    const result = checkRateLimit(ip, SHORT_WINDOW_CONFIG)
    expect(result.allowed).toBe(true)
  })

  it("tracks different IPs independently", () => {
    const ip1 = uniqueIp()
    const ip2 = uniqueIp()

    // Exhaust limit for ip1
    for (let i = 0; i < TEST_CONFIG.maxAttempts; i++) {
      checkRateLimit(ip1, TEST_CONFIG)
    }

    // ip2 should still be allowed
    const result = checkRateLimit(ip2, TEST_CONFIG)
    expect(result.allowed).toBe(true)
  })

  it("reports retryAfterSeconds as 0 for allowed requests", () => {
    const ip = uniqueIp()
    expect(checkRateLimit(ip, TEST_CONFIG).retryAfterSeconds).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// AUTH_RATE_LIMITS presets
// ---------------------------------------------------------------------------
describe("AUTH_RATE_LIMITS", () => {
  it("login preset allows 5 attempts per 60 s", () => {
    expect(AUTH_RATE_LIMITS.login.maxAttempts).toBe(5)
    expect(AUTH_RATE_LIMITS.login.windowMs).toBe(60_000)
  })

  it("register preset allows 3 attempts per 60 s", () => {
    expect(AUTH_RATE_LIMITS.register.maxAttempts).toBe(3)
    expect(AUTH_RATE_LIMITS.register.windowMs).toBe(60_000)
  })

  it("login limit blocks on the 6th attempt", () => {
    const ip = uniqueIp()
    for (let i = 0; i < AUTH_RATE_LIMITS.login.maxAttempts; i++) {
      checkRateLimit(ip, AUTH_RATE_LIMITS.login)
    }
    expect(checkRateLimit(ip, AUTH_RATE_LIMITS.login).allowed).toBe(false)
  })
})
