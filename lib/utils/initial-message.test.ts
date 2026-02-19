/**
 * Tests for initial-message.ts
 *
 * This module's purpose is to guarantee **idempotent dispatch** of the first
 * message in a chat thread.  Each function produces deterministic keys/hashes
 * so the UI can safely track "have we already sent this initial message?"
 * across React re-mounts and concurrent renders.
 */
import { describe, expect, it } from "vitest";
import {
    normalizeInitialMessage,
    hashInitialMessage,
    buildPendingInitialStorageKey,
    buildInitialSentStorageKey,
    buildResumeRunStorageKey,
    buildStoppedStorageKey,
} from "./initial-message";

// ---------------------------------------------------------------------------
// normalizeInitialMessage
// ---------------------------------------------------------------------------
describe("normalizeInitialMessage", () => {
    it("trims leading and trailing whitespace", () => {
        expect(normalizeInitialMessage("  hello  ")).toBe("hello");
    });

    it("normalizes \\r\\n line endings to \\n", () => {
        expect(normalizeInitialMessage("line1\r\nline2")).toBe("line1\nline2");
    });

    it("applies NFC normalization for unicode consistency", () => {
        // cafe\u0301 (e + combining acute) vs café (precomposed)
        const decomposed = "caf\u0065\u0301";
        const composed = "caf\u00E9";
        expect(normalizeInitialMessage(decomposed)).toBe(
            normalizeInitialMessage(composed),
        );
    });

    it("handles empty string", () => {
        expect(normalizeInitialMessage("")).toBe("");
    });

    it("handles only-whitespace input", () => {
        expect(normalizeInitialMessage("   \r\n  ")).toBe("");
    });
});

// ---------------------------------------------------------------------------
// hashInitialMessage
// ---------------------------------------------------------------------------
describe("hashInitialMessage", () => {
    it("returns an 8-character hex string", () => {
        const hash = hashInitialMessage("build me an app");
        expect(hash).toMatch(/^[0-9a-f]{8}$/);
    });

    it("is deterministic – same input always yields the same hash", () => {
        const input = "create a to-do app with Next.js";
        expect(hashInitialMessage(input)).toBe(hashInitialMessage(input));
    });

    it("is idempotent across whitespace/lineEnding variants", () => {
        const a = hashInitialMessage("  hello world\r\n");
        const b = hashInitialMessage("hello world\n");
        const c = hashInitialMessage("hello world");
        expect(a).toBe(b);
        expect(b).toBe(c);
    });

    it("produces different hashes for different content", () => {
        expect(hashInitialMessage("alpha")).not.toBe(
            hashInitialMessage("bravo"),
        );
    });

    it("handles empty-string input without throwing", () => {
        expect(() => hashInitialMessage("")).not.toThrow();
        expect(hashInitialMessage("")).toMatch(/^[0-9a-f]{8}$/);
    });
});

// ---------------------------------------------------------------------------
// Storage key builders
// ---------------------------------------------------------------------------
describe("storage key builders", () => {
    const threadId = "abc-123";
    const hash = "deadbeef";

    it("buildPendingInitialStorageKey uses threadId", () => {
        expect(buildPendingInitialStorageKey(threadId)).toBe(
            `pendingInitial:${threadId}`,
        );
    });

    it("buildInitialSentStorageKey includes both threadId and hash", () => {
        expect(buildInitialSentStorageKey(threadId, hash)).toBe(
            `initial-sent:${threadId}:${hash}`,
        );
    });

    it("buildResumeRunStorageKey uses threadId", () => {
        expect(buildResumeRunStorageKey(threadId)).toBe(`resume:${threadId}`);
    });

    it("buildStoppedStorageKey uses threadId", () => {
        expect(buildStoppedStorageKey(threadId)).toBe(`stopped:${threadId}`);
    });

    it("each builder returns a unique prefix so keys never collide", () => {
        const keys = [
            buildPendingInitialStorageKey(threadId),
            buildInitialSentStorageKey(threadId, hash),
            buildResumeRunStorageKey(threadId),
            buildStoppedStorageKey(threadId),
        ];
        expect(new Set(keys).size).toBe(keys.length);
    });
});
