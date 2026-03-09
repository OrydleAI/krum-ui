/**
 * Symmetric encryption for OAuth tokens at rest.
 *
 * Uses AES-256-GCM derived from TOKEN_ENCRYPTION_KEY (or NEXTAUTH_SECRET).
 * Ciphertext format: base64( iv(12) || tag(16) || ciphertext )
 * Encrypted values are prefixed with "enc:" so plaintext can be detected
 * during migration.
 *
 * Key rotation: set TOKEN_ENCRYPTION_KEY to the new key and
 * TOKEN_ENCRYPTION_KEY_OLD to the previous key. Reads try both;
 * writes always use the current key.
 */

import crypto from "crypto"

const ENC_PREFIX = "enc:"
const IV_BYTES = 12
const TAG_BYTES = 16
const KEY_BYTES = 32 // AES-256

function deriveKey(secret: string): Buffer {
  // HKDF-SHA256 to get a proper 32-byte key from an arbitrary secret
  return Buffer.from(crypto.hkdfSync("sha256", secret, "krum-token-enc", "aes-key", KEY_BYTES))
}

function getKeys(): Buffer[] {
  const current = process.env.TOKEN_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET
  if (!current) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY or NEXTAUTH_SECRET must be set for token encryption"
    )
  }
  const keys = [deriveKey(current)]
  const old = process.env.TOKEN_ENCRYPTION_KEY_OLD
  if (old) keys.push(deriveKey(old))
  return keys
}

export function encryptToken(plaintext: string): string {
  const key = getKeys()[0]
  const iv = crypto.randomBytes(IV_BYTES)
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  const tag = cipher.getAuthTag()
  const combined = Buffer.concat([iv, tag, encrypted])
  return ENC_PREFIX + combined.toString("base64")
}

export function decryptToken(stored: string): string {
  // Plaintext passthrough (for migration of existing unencrypted tokens)
  if (!stored.startsWith(ENC_PREFIX)) return stored

  const data = Buffer.from(stored.slice(ENC_PREFIX.length), "base64")
  const iv = data.subarray(0, IV_BYTES)
  const tag = data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES)
  const ciphertext = data.subarray(IV_BYTES + TAG_BYTES)

  // Try current key first, then old key for rotation
  const keys = getKeys()
  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv)
      decipher.setAuthTag(tag)
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()])
      return decrypted.toString("utf8")
    } catch {
      // Wrong key — try next
    }
  }
  throw new Error("Failed to decrypt token — check TOKEN_ENCRYPTION_KEY")
}

/**
 * Encrypt a value only if it's not already encrypted. Null passthrough.
 */
export function encryptIfNeeded(value: string | null | undefined): string | null {
  if (value == null) return null
  if (value.startsWith(ENC_PREFIX)) return value
  return encryptToken(value)
}

/**
 * Decrypt a value only if it's encrypted. Null passthrough.
 */
export function decryptIfNeeded(value: string | null | undefined): string | null {
  if (value == null) return null
  if (!value.startsWith(ENC_PREFIX)) return value
  return decryptToken(value)
}
