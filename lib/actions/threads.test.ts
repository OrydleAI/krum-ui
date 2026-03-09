/**
 * Tests for lib/actions/threads.ts (server actions)
 *
 * These actions manage the mapping between LangGraph thread UUIDs and
 * project-level thread metadata in the FastAPI backend.
 *
 * Testing intent:
 * - createThreadInProject sends correct payload and returns success
 * - getProjectThreads returns threads list
 * - getLatestThreadForProject picks the thread with is_latest === true
 * - updateThreadActivity is a no-op that returns success
 * - 404 errors produce "Project not found"
 * - Unknown errors produce generic fallback
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

vi.mock("@/lib/api/fastapi-client", () => {
    const FastAPIError = class extends Error {
        constructor(
            message: string,
            public status: number,
            public detail?: string,
        ) {
            super(message);
            this.name = "FastAPIError";
        }
    };

    return {
        FastAPIError,
        threadsApi: {
            create: vi.fn(),
            list: vi.fn(),
            touchActivity: vi.fn().mockResolvedValue(undefined),
        },
    };
});

import {
    createThreadInProject,
    getProjectThreads,
    getLatestThreadForProject,
    updateThreadActivity,
} from "./threads";

import { threadsApi, FastAPIError } from "@/lib/api/fastapi-client";

const mockedThreadsApi = vi.mocked(threadsApi);

beforeEach(() => {
    vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// createThreadInProject
// ---------------------------------------------------------------------------
describe("createThreadInProject", () => {
    it("creates a thread with correct payload and returns success", async () => {
        mockedThreadsApi.create.mockResolvedValue({} as any);

        const result = await createThreadInProject(1, "lg-uuid-1", 42, "My Chat");

        expect(result.success).toBe(true);
        expect(mockedThreadsApi.create).toHaveBeenCalledWith(1, {
            langgraph_thread_id: "lg-uuid-1",
            title: "My Chat",
        });
    });

    it("uses 'New Conversation' as default title", async () => {
        mockedThreadsApi.create.mockResolvedValue({} as any);

        await createThreadInProject(1, "lg-uuid-2", 42);

        expect(mockedThreadsApi.create).toHaveBeenCalledWith(1, {
            langgraph_thread_id: "lg-uuid-2",
            title: "New Conversation",
        });
    });

    it("returns 'Project not found' on 404", async () => {
        mockedThreadsApi.create.mockRejectedValue(
            new FastAPIError("Not found", 404),
        );

        const result = await createThreadInProject(999, "uuid", 1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("Project not found");
    });

    it("returns FastAPIError detail on other API errors", async () => {
        mockedThreadsApi.create.mockRejectedValue(
            new FastAPIError("fail", 500, "DB unavailable"),
        );

        const result = await createThreadInProject(1, "uuid", 1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("DB unavailable");
    });

    it("returns generic error for unknown exceptions", async () => {
        mockedThreadsApi.create.mockRejectedValue(new Error("random"));

        const result = await createThreadInProject(1, "uuid", 1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("Failed to create thread");
    });
});

// ---------------------------------------------------------------------------
// getProjectThreads
// ---------------------------------------------------------------------------
describe("getProjectThreads", () => {
    it("returns threads on success", async () => {
        const fakeThreads = [
            { id: 1, langgraph_thread_id: "a", is_latest: true },
            { id: 2, langgraph_thread_id: "b", is_latest: false },
        ];
        mockedThreadsApi.list.mockResolvedValue({
            threads: fakeThreads,
            total: 2,
        } as any);

        const result = await getProjectThreads(1, 42);
        expect(result.success).toBe(true);
        expect(result.threads).toHaveLength(2);
    });

    it("returns 'Project not found' on 404", async () => {
        mockedThreadsApi.list.mockRejectedValue(
            new FastAPIError("Not found", 404),
        );

        const result = await getProjectThreads(999, 1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("Project not found");
    });
});

// ---------------------------------------------------------------------------
// getLatestThreadForProject
// ---------------------------------------------------------------------------
describe("getLatestThreadForProject", () => {
    it("returns the thread where is_latest is true", async () => {
        mockedThreadsApi.list.mockResolvedValue({
            threads: [
                { id: 1, is_latest: false },
                { id: 2, is_latest: true },
            ],
            total: 2,
        } as any);

        const result = await getLatestThreadForProject(1, 42);
        expect(result.success).toBe(true);
        expect(result.thread).toMatchObject({ id: 2, is_latest: true });
    });

    it("returns null when no thread has is_latest", async () => {
        mockedThreadsApi.list.mockResolvedValue({
            threads: [{ id: 1, is_latest: false }],
            total: 1,
        } as any);

        const result = await getLatestThreadForProject(1, 42);
        expect(result.success).toBe(true);
        expect(result.thread).toBeNull();
    });
});

// ---------------------------------------------------------------------------
// updateThreadActivity (no-op)
// ---------------------------------------------------------------------------
describe("updateThreadActivity", () => {
    it("always returns success (no-op kept for compatibility)", async () => {
        const result = await updateThreadActivity("thread-uuid", 1, 42);
        expect(result.success).toBe(true);
    });
});
