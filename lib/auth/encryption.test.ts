/**
 * Tests for lib/auth/encryption.ts
 *
 * Testing intent:
 * - encryptToken produces an "enc:"-prefixed ciphertext
 * - decryptToken recovers the original plaintext
 * - Encrypting the same value twice produces different ciphertexts (random IV)
 * - decryptToken passes through unencrypted text unchanged (migration path)
 * - encryptIfNeeded / decryptIfNeeded handle null/undefined and already-encrypted values
 * - Key rotation: token encrypted with old key can be decrypted after key swap
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest"
import {
  encryptToken,
  decryptToken,
  encryptIfNeeded,
  decryptIfNeeded,
} from "./encryption"

const TEST_SECRET = "test-secret-for-encryption-unit-tests"
const OLD_SECRET = "old-test-secret-for-rotation"

function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
  const saved: Record<string, string | undefined> = {}
  for (const k of Object.keys(vars)) {
    saved[k] = process.env[k]
    if (vars[k] === undefined) {
      delete process.env[k]
    } else {
      process.env[k] = vars[k]
    }
  }
  try {
    fn()
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) {
        delete process.env[k]
      } else {
        process.env[k] = saved[k]
      }
    }
  }
}

beforeEach(() => {
  process.env.TOKEN_ENCRYPTION_KEY = TEST_SECRET
  delete process.env.TOKEN_ENCRYPTION_KEY_OLD
  delete process.env.NEXTAUTH_SECRET
})

afterEach(() => {
  delete process.env.TOKEN_ENCRYPTION_KEY
  delete process.env.TOKEN_ENCRYPTION_KEY_OLD
  delete process.env.NEXTAUTH_SECRET
})

// ---------------------------------------------------------------------------
// encryptToken
// ---------------------------------------------------------------------------
describe("encryptToken", () => {
  it("returns a string prefixed with 'enc:'", () => {
    const result = encryptToken("my-token")
    expect(result.startsWith("enc:")).toBe(true)
  })

  it("produces different ciphertexts for the same plaintext (random IV)", () => {
    const a = encryptToken("same-value")
    const b = encryptToken("same-value")
    expect(a).not.toBe(b)
  })

  it("throws when no encryption key is available", () => {
    withEnv(
      { TOKEN_ENCRYPTION_KEY: undefined, NEXTAUTH_SECRET: undefined },
      () => {
        expect(() => encryptToken("x")).toThrow(/TOKEN_ENCRYPTION_KEY/)
      }
    )
  })
})

// ---------------------------------------------------------------------------
// decryptToken
// ---------------------------------------------------------------------------
describe("decryptToken", () => {
  it("decrypts a previously encrypted token back to the original value", () => {
    const plaintext = "access_token_abc123"
    const encrypted = encryptToken(plaintext)
    expect(decryptToken(encrypted)).toBe(plaintext)
  })

  it("passes through plain (unencrypted) text unchanged", () => {
    expect(decryptToken("plain-token-no-prefix")).toBe("plain-token-no-prefix")
  })

  it("throws when decryption fails (wrong key)", () => {
    const encrypted = encryptToken("secret")

    withEnv({ TOKEN_ENCRYPTION_KEY: "completely-different-key-that-wont-work" }, () => {
      expect(() => decryptToken(encrypted)).toThrow(/decrypt/)
    })
  })
})

// ---------------------------------------------------------------------------
// Round-trip
// ---------------------------------------------------------------------------
describe("encrypt / decrypt round-trip", () => {
  it("correctly round-trips an empty string", () => {
    const token = ""
    expect(decryptToken(encryptToken(token))).toBe(token)
  })

  it("correctly round-trips a long token string", () => {
    const token = "x".repeat(512)
    expect(decryptToken(encryptToken(token))).toBe(token)
  })

  it("falls back to NEXTAUTH_SECRET when TOKEN_ENCRYPTION_KEY is not set", () => {
    withEnv(
      { TOKEN_ENCRYPTION_KEY: undefined, NEXTAUTH_SECRET: "nextauth-secret-fallback" },
      () => {
        const encrypted = encryptToken("value")
        expect(decryptToken(encrypted)).toBe("value")
      }
    )
  })
})

// ---------------------------------------------------------------------------
// Key rotation
// ---------------------------------------------------------------------------
describe("key rotation", () => {
  it("decrypts a token encrypted with the old key after rotation", () => {
    // Encrypt under OLD_SECRET
    const encrypted = withEnvReturn(
      { TOKEN_ENCRYPTION_KEY: OLD_SECRET },
      () => encryptToken("rotate-me")
    )

    // Now current key is TEST_SECRET, old key is OLD_SECRET
    process.env.TOKEN_ENCRYPTION_KEY = TEST_SECRET
    process.env.TOKEN_ENCRYPTION_KEY_OLD = OLD_SECRET

    expect(decryptToken(encrypted)).toBe("rotate-me")
  })
})

function withEnvReturn<T>(vars: Record<string, string | undefined>, fn: () => T): T {
  const saved: Record<string, string | undefined> = {}
  for (const k of Object.keys(vars)) {
    saved[k] = process.env[k]
    if (vars[k] === undefined) {
      delete process.env[k]
    } else {
      process.env[k] = vars[k]
    }
  }
  try {
    return fn()
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) {
        delete process.env[k]
      } else {
        process.env[k] = saved[k]
      }
    }
  }
}

// ---------------------------------------------------------------------------
// encryptIfNeeded
// ---------------------------------------------------------------------------
describe("encryptIfNeeded", () => {
  it("returns null for null input", () => {
    expect(encryptIfNeeded(null)).toBeNull()
  })

  it("returns null for undefined input", () => {
    expect(encryptIfNeeded(undefined)).toBeNull()
  })

  it("encrypts a plain string", () => {
    const result = encryptIfNeeded("plain-value")
    expect(result).not.toBeNull()
    expect(result!.startsWith("enc:")).toBe(true)
  })

  it("leaves an already-encrypted string unchanged", () => {
    const alreadyEncrypted = encryptToken("value")
    expect(encryptIfNeeded(alreadyEncrypted)).toBe(alreadyEncrypted)
  })
})

// ---------------------------------------------------------------------------
// decryptIfNeeded
// ---------------------------------------------------------------------------
describe("decryptIfNeeded", () => {
  it("returns null for null input", () => {
    expect(decryptIfNeeded(null)).toBeNull()
  })

  it("returns null for undefined input", () => {
    expect(decryptIfNeeded(undefined)).toBeNull()
  })

  it("passes through a plain string unchanged", () => {
    expect(decryptIfNeeded("plain-token")).toBe("plain-token")
  })

  it("decrypts an encrypted string", () => {
    const encrypted = encryptToken("secret-value")
    expect(decryptIfNeeded(encrypted)).toBe("secret-value")
  })
})
