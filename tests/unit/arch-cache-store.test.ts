/**
 * Tests for lib/stores/arch-cache-store.ts
 *
 * The ArchCacheStore holds the latest fetched arch canvas data per project.
 * It avoids redundant re-fetches when the user switches between the chat
 * and arch tabs.
 */
import { describe, expect, it, beforeEach } from "vitest";
import { useArchCacheStore } from "@/lib/stores/arch-cache-store";

describe("useArchCacheStore", () => {
    beforeEach(() => {
        useArchCacheStore.setState({ cacheByProjectId: {} });
    });

    it("setProjectCache stores an entry for the project", () => {
        const entry = {
            workflow: { nodes: [] } as any,
            version: 3,
            updatedAt: "2026-01-01T00:00:00Z",
            lastSyncedAt: Date.now(),
        };
        useArchCacheStore.getState().setProjectCache(1, entry);

        expect(useArchCacheStore.getState().cacheByProjectId[1]).toEqual(entry);
    });

    it("setProjectCache overwrites previous entry for same project", () => {
        const entry1 = { workflow: {}, version: 1, updatedAt: "", lastSyncedAt: 0 } as any;
        const entry2 = { workflow: {}, version: 2, updatedAt: "", lastSyncedAt: 1 } as any;

        useArchCacheStore.getState().setProjectCache(1, entry1);
        useArchCacheStore.getState().setProjectCache(1, entry2);

        expect(useArchCacheStore.getState().cacheByProjectId[1].version).toBe(2);
    });

    it("clearProjectCache removes entry for the project", () => {
        const entry = { workflow: {}, version: 1, updatedAt: "", lastSyncedAt: 0 } as any;
        useArchCacheStore.getState().setProjectCache(5, entry);
        useArchCacheStore.getState().clearProjectCache(5);

        expect(useArchCacheStore.getState().cacheByProjectId[5]).toBeUndefined();
    });

    it("clearProjectCache does not affect other projects", () => {
        const entryA = { workflow: {}, version: 1, updatedAt: "", lastSyncedAt: 0 } as any;
        const entryB = { workflow: {}, version: 2, updatedAt: "", lastSyncedAt: 0 } as any;

        useArchCacheStore.getState().setProjectCache(1, entryA);
        useArchCacheStore.getState().setProjectCache(2, entryB);
        useArchCacheStore.getState().clearProjectCache(1);

        expect(useArchCacheStore.getState().cacheByProjectId[1]).toBeUndefined();
        expect(useArchCacheStore.getState().cacheByProjectId[2]).toEqual(entryB);
    });
});
