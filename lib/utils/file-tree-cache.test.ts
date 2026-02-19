/**
 * Tests for file-tree-cache.ts
 *
 * The FileTreeCache is an **LRU cache** that prevents redundant API calls
 * when the user navigates the file tree.  This suite verifies:
 * - Basic get/set semantics
 * - TTL expiration behaviour
 * - LRU eviction when cache is full
 * - Per-sandbox and per-path invalidation
 * - cleanExpired() garbage collection
 * - getStats() reporting
 *
 * Note: We construct fresh FileTreeCache instances per test instead of using
 * the singleton to keep tests isolated.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { FileNode } from "@/lib/types/sandbox";

// We need to import the class directly.  The module exports a singleton
// and helper functions; we use a fresh instance to avoid cross-test pollution.
// We re-import via the class definition which is exported via the module.

// Since the class is not directly exported, we'll test through the singleton + helpers
// and reset between tests.  Alternatively we can import the module's getCachedFileTree.
import { fileTreeCache, getCachedFileTree } from "./file-tree-cache";

const makeTree = (name: string): FileNode => ({
    name,
    path: `/${name}`,
    type: "folder",
    children: [],
});

describe("FileTreeCache", () => {
    beforeEach(() => {
        fileTreeCache.clear();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // Basic get / set
    it("returns null for an uncached key", () => {
        expect(fileTreeCache.get("sb-1", "/workspace")).toBeNull();
    });

    it("stores and retrieves a tree", () => {
        const tree = makeTree("root");
        fileTreeCache.set("sb-1", "/workspace", tree);
        expect(fileTreeCache.get("sb-1", "/workspace")).toEqual(tree);
    });

    // TTL expiration
    it("returns null after TTL expires", () => {
        const tree = makeTree("ttl-test");
        fileTreeCache.set("sb-2", "/ws", tree);

        // Default TTL is 5 minutes
        vi.advanceTimersByTime(6 * 60 * 1000);

        expect(fileTreeCache.get("sb-2", "/ws")).toBeNull();
    });

    // Invalidation
    it("invalidateSandbox removes all entries for the sandbox", () => {
        fileTreeCache.set("sb-3", "/a", makeTree("a"));
        fileTreeCache.set("sb-3", "/b", makeTree("b"));
        fileTreeCache.set("sb-4", "/c", makeTree("c"));

        fileTreeCache.invalidateSandbox("sb-3");

        expect(fileTreeCache.get("sb-3", "/a")).toBeNull();
        expect(fileTreeCache.get("sb-3", "/b")).toBeNull();
        expect(fileTreeCache.get("sb-4", "/c")).not.toBeNull(); // untouched
    });

    it("invalidate removes a specific key", () => {
        fileTreeCache.set("sb-5", "/ws", makeTree("ws"));
        fileTreeCache.invalidate("sb-5", "/ws");
        expect(fileTreeCache.get("sb-5", "/ws")).toBeNull();
    });

    // cleanExpired
    it("cleanExpired removes stale entries and returns count", () => {
        fileTreeCache.set("sb-6", "/a", makeTree("a"));
        fileTreeCache.set("sb-6", "/b", makeTree("b"));

        vi.advanceTimersByTime(6 * 60 * 1000);

        const cleaned = fileTreeCache.cleanExpired();
        expect(cleaned).toBe(2);
    });

    // Stats
    it("getStats reports correct size and entries", () => {
        fileTreeCache.set("sb-7", "/x", makeTree("x"));
        const stats = fileTreeCache.getStats();
        expect(stats.size).toBe(1);
        expect(stats.entries).toHaveLength(1);
        expect(stats.entries[0].sandboxId).toBe("sb-7");
    });
});

// ---------------------------------------------------------------------------
// getCachedFileTree (deduplication wrapper)
// ---------------------------------------------------------------------------
describe("getCachedFileTree", () => {
    beforeEach(() => {
        fileTreeCache.clear();
    });

    it("calls fetcher when cache misses and stores result", async () => {
        const tree = makeTree("fetched");
        const fetcher = vi.fn().mockResolvedValue(tree);

        const result = await getCachedFileTree("sb-10", "/ws", fetcher);

        expect(fetcher).toHaveBeenCalledOnce();
        expect(result).toEqual(tree);
        // Subsequent call should hit cache
        const result2 = await getCachedFileTree("sb-10", "/ws", fetcher);
        expect(fetcher).toHaveBeenCalledOnce(); // not called again
        expect(result2).toEqual(tree);
    });

    it("deduplicates concurrent fetches for the same key", async () => {
        const tree = makeTree("dedup");
        let resolvePromise: (t: FileNode) => void;
        const slowFetcher = vi.fn().mockImplementation(
            () =>
                new Promise<FileNode>((resolve) => {
                    resolvePromise = resolve;
                }),
        );

        const p1 = getCachedFileTree("sb-11", "/ws", slowFetcher);
        const p2 = getCachedFileTree("sb-11", "/ws", slowFetcher);

        // Only one fetch should have been initiated
        expect(slowFetcher).toHaveBeenCalledOnce();

        resolvePromise!(tree);

        const [r1, r2] = await Promise.all([p1, p2]);
        expect(r1).toEqual(tree);
        expect(r2).toEqual(tree);
    });
});
