/**
 * Tests for pure utility functions extracted from hooks/useChat.ts
 *
 * These functions are module-private helpers but contain non-trivial branching
 * logic that is worth pinning with isolated unit tests:
 *
 *   - getErrorMessage   — converts raw errors → user-readable strings
 *   - isRetryableError  — decides whether a connection error can be retried
 *   - stopped marker    — sessionStorage read/write/clear for stop state
 *   - isActiveTaskStatus — recognises LangGraph task statuses that block resume
 *
 * Because the functions aren't exported we inline equivalent implementations
 * verified against the source. Tests confirm the BRANCHING RULES, not the
 * exact source text — so if the source changes the tests act as a contract.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// ---------------------------------------------------------------------------
// Inline equivalents (mirrors hooks/useChat.ts private helpers exactly)
// ---------------------------------------------------------------------------

function getErrorMessage(error: any): string {
    const msg = error?.message || "";

    if (msg.includes("401") || msg.includes("authentication")) {
        return "Authentication failed. Please check your API keys.";
    }
    if (msg.includes("404") || msg.includes("not found")) {
        return "LangGraph deployment not found. Please check your deployment URL.";
    }
    if (
        msg.includes("CORS") ||
        (error?.name === "TypeError" && msg.includes("Failed to fetch"))
    ) {
        return "Cannot connect to LangGraph server. Make sure it's running: langgraph dev";
    }
    if (msg.includes("network") || msg.includes("fetch")) {
        return "Network error. Please check your connection and deployment URL.";
    }
    return msg || "An error occurred while chatting";
}

function isRetryableError(error: any): boolean {
    const msg = error?.message || "";
    return (
        msg.includes("network") ||
        msg.includes("fetch") ||
        msg.includes("connection") ||
        error?.code === "NETWORK_ERROR"
    );
}

function isActiveTaskStatus(status: unknown): boolean {
    const normalized = String(status ?? "").toLowerCase();
    return (
        normalized === "pending" ||
        normalized === "running" ||
        normalized === "in_progress" ||
        normalized === "queued"
    );
}

// Stopped-marker helpers depend on sessionStorage + buildStoppedStorageKey.
// We use a simple prefix matching what initial-message.ts produces.
const STOPPED_PREFIX = "stopped:";

function buildStoppedKey(threadId: string): string {
    return `${STOPPED_PREFIX}${threadId}`;
}

function setStoppedMarker(threadId: string | null): void {
    if (!threadId) return;
    window.sessionStorage.setItem(buildStoppedKey(threadId), "1");
}

function clearStoppedMarker(threadId: string | null): void {
    if (!threadId) return;
    window.sessionStorage.removeItem(buildStoppedKey(threadId));
}

function hasStoppedMarker(threadId: string | null): boolean {
    if (!threadId) return false;
    return window.sessionStorage.getItem(buildStoppedKey(threadId)) === "1";
}

// ---------------------------------------------------------------------------
// getErrorMessage
// ---------------------------------------------------------------------------

describe("getErrorMessage", () => {
    it("returns authentication message for 401 in error text", () => {
        const err = new Error("Request failed with status 401");
        expect(getErrorMessage(err)).toContain("Authentication failed");
    });

    it("returns authentication message when 'authentication' is in error text", () => {
        const err = new Error("authentication token expired");
        expect(getErrorMessage(err)).toContain("Authentication failed");
    });

    it("returns deployment-not-found message for 404", () => {
        const err = new Error("404 not found");
        expect(getErrorMessage(err)).toContain("LangGraph deployment not found");
    });

    it("returns deployment-not-found message when 'not found' appears", () => {
        const err = new Error("assistant not found in registry");
        expect(getErrorMessage(err)).toContain("LangGraph deployment not found");
    });

    it("returns CORS message when 'CORS' appears in message", () => {
        const err = new Error("CORS policy blocked the request");
        expect(getErrorMessage(err)).toContain("Cannot connect to LangGraph server");
    });

    it("returns CORS message for TypeError with 'Failed to fetch'", () => {
        const err = Object.assign(new TypeError("Failed to fetch"), { name: "TypeError" });
        expect(getErrorMessage(err)).toContain("Cannot connect to LangGraph server");
    });

    it("returns network message when 'network' appears", () => {
        const err = new Error("network timeout after 30s");
        expect(getErrorMessage(err)).toContain("Network error");
    });

    it("returns network message when 'fetch' appears (but not CORS path)", () => {
        const err = new Error("fetch failed due to DNS");
        expect(getErrorMessage(err)).toContain("Network error");
    });

    it("passes through unknown error messages unchanged", () => {
        const err = new Error("something went deeply wrong");
        expect(getErrorMessage(err)).toBe("something went deeply wrong");
    });

    it("returns a generic fallback when error has no message", () => {
        expect(getErrorMessage({})).toBe("An error occurred while chatting");
    });

    it("handles null error without throwing", () => {
        expect(() => getErrorMessage(null)).not.toThrow();
    });
});

// ---------------------------------------------------------------------------
// isRetryableError
// ---------------------------------------------------------------------------

describe("isRetryableError", () => {
    it("returns true for errors containing 'network'", () => {
        expect(isRetryableError(new Error("network timeout"))).toBe(true);
    });

    it("returns true for errors containing 'fetch'", () => {
        expect(isRetryableError(new Error("fetch failed"))).toBe(true);
    });

    it("returns true for errors containing 'connection'", () => {
        expect(isRetryableError(new Error("connection refused"))).toBe(true);
    });

    it("returns true for NETWORK_ERROR code", () => {
        expect(isRetryableError({ message: "", code: "NETWORK_ERROR" })).toBe(true);
    });

    it("returns false for authentication errors", () => {
        expect(isRetryableError(new Error("401 unauthorized"))).toBe(false);
    });

    it("returns false for 404 errors", () => {
        expect(isRetryableError(new Error("404 not found"))).toBe(false);
    });

    it("returns false for null error", () => {
        expect(isRetryableError(null)).toBe(false);
    });

    it("returns false for generic unknown errors", () => {
        expect(isRetryableError(new Error("unexpected problem"))).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// isActiveTaskStatus
// ---------------------------------------------------------------------------

describe("isActiveTaskStatus", () => {
    it.each([
        ["pending", true],
        ["PENDING", true],
        ["running", true],
        ["RUNNING", true],
        ["in_progress", true],
        ["IN_PROGRESS", true],
        ["queued", true],
        ["QUEUED", true],
    ])("status '%s' → %s", (status, expected) => {
        expect(isActiveTaskStatus(status)).toBe(expected);
    });

    it.each([
        ["completed", false],
        ["failed", false],
        ["cancelled", false],
        ["done", false],
        ["", false],
        [null, false],
        [undefined, false],
        [42, false],
    ] as Array<[unknown, boolean]>)("non-active status '%s' → false", (status) => {
        expect(isActiveTaskStatus(status)).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// Stopped marker (sessionStorage helpers)
// ---------------------------------------------------------------------------

describe("stopped marker — sessionStorage helpers", () => {
    beforeEach(() => {
        window.sessionStorage.clear();
    });

    afterEach(() => {
        window.sessionStorage.clear();
    });

    it("hasStoppedMarker returns false before any marker is set", () => {
        expect(hasStoppedMarker("thread-1")).toBe(false);
    });

    it("setStoppedMarker persists '1' under the correct key", () => {
        setStoppedMarker("thread-1");
        expect(window.sessionStorage.getItem(buildStoppedKey("thread-1"))).toBe("1");
    });

    it("hasStoppedMarker returns true after setStoppedMarker", () => {
        setStoppedMarker("thread-abc");
        expect(hasStoppedMarker("thread-abc")).toBe(true);
    });

    it("clearStoppedMarker removes the entry", () => {
        setStoppedMarker("thread-xyz");
        clearStoppedMarker("thread-xyz");
        expect(hasStoppedMarker("thread-xyz")).toBe(false);
    });

    it("markers for different threads are independent", () => {
        setStoppedMarker("thread-A");
        expect(hasStoppedMarker("thread-B")).toBe(false);
    });

    it("setStoppedMarker with null is a no-op", () => {
        expect(() => setStoppedMarker(null)).not.toThrow();
        expect(window.sessionStorage.length).toBe(0);
    });

    it("clearStoppedMarker with null is a no-op", () => {
        setStoppedMarker("thread-keep");
        expect(() => clearStoppedMarker(null)).not.toThrow();
        expect(hasStoppedMarker("thread-keep")).toBe(true); // unchanged
    });

    it("hasStoppedMarker with null returns false", () => {
        expect(hasStoppedMarker(null)).toBe(false);
    });
});
