/**
 * IP-based rate limiter for auth endpoints.
 * Uses an in-memory sliding window counter with automatic cleanup.
 */

interface RateLimitEntry {
  timestamps: number[];
}

interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number;
}

const store = new Map<string, RateLimitEntry>();

// Cleanup expired entries every 60 seconds
let cleanupInterval: ReturnType<typeof setInterval> | null = null;

function ensureCleanup(windowMs: number) {
  if (cleanupInterval) return;
  cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store) {
      entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);
      if (entry.timestamps.length === 0) {
        store.delete(key);
      }
    }
  }, 60_000);
  // Allow Node.js to exit cleanly
  if (typeof cleanupInterval === "object" && "unref" in cleanupInterval) {
    cleanupInterval.unref();
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Check whether a request from the given IP is within the rate limit.
 * Returns whether the request is allowed and how many attempts remain.
 */
export function checkRateLimit(
  ip: string,
  config: RateLimitConfig
): RateLimitResult {
  const { maxAttempts, windowMs } = config;
  const now = Date.now();

  ensureCleanup(windowMs);

  let entry = store.get(ip);
  if (!entry) {
    entry = { timestamps: [] };
    store.set(ip, entry);
  }

  // Remove timestamps outside the window
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);

  if (entry.timestamps.length >= maxAttempts) {
    const oldestInWindow = entry.timestamps[0];
    const retryAfterMs = windowMs - (now - oldestInWindow);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  entry.timestamps.push(now);

  return {
    allowed: true,
    remaining: maxAttempts - entry.timestamps.length,
    retryAfterSeconds: 0,
  };
}

// Preset configs
export const AUTH_RATE_LIMITS = {
  login: { maxAttempts: 5, windowMs: 60_000 } as RateLimitConfig,
  register: { maxAttempts: 3, windowMs: 60_000 } as RateLimitConfig,
} as const;
