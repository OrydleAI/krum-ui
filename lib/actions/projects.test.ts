/**
 * Tests for lib/actions/projects.ts (server actions)
 *
 * These server actions are the **contract boundary** between React Server
 * Components / client code and the FastAPI backend.  They wrap API calls
 * and translate errors into `{ success, error? }` result objects.
 *
 * Testing intent:
 * - Verify success returns have expected shape
 * - FastAPIError details are surfaced in error result
 * - 404 produces "Project not found"
 * - Generic errors produce fallback message
 * - Sandbox creation failure doesn't block project creation
 * - Runtime-disabled flag skips sandbox creation
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

// Mock revalidatePath (Next.js cache)
vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

// Mock runtime flags
vi.mock("@/lib/config/runtime-flags", () => ({
    isAgentRuntimeEnabled: true,
}));

// Mock the FastAPI client
vi.mock("@/lib/api/fastapi-client", () => {
    const FastAPIError = class extends Error {
        constructor(
            message: string,
            public status: number,
            public detail?: string,
            public data?: unknown,
        ) {
            super(message);
            this.name = "FastAPIError";
        }
    };

    return {
        FastAPIError,
        projectsApi: {
            create: vi.fn(),
            list: vi.fn(),
            get: vi.fn(),
            delete: vi.fn(),
        },
        threadsApi: {
            updateLatest: vi.fn(),
        },
        sandboxApi: {
            create: vi.fn(),
        },
    };
});

import {
    createProject,
    getUserProjects,
    getProject,
    updateProjectLatestThread,
    deleteProject,
} from "./projects";

import { projectsApi, threadsApi, sandboxApi, FastAPIError } from "@/lib/api/fastapi-client";

const mockedProjectsApi = vi.mocked(projectsApi);
const mockedThreadsApi = vi.mocked(threadsApi);
const mockedSandboxApi = vi.mocked(sandboxApi);

beforeEach(() => {
    vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// createProject
// ---------------------------------------------------------------------------
describe("createProject", () => {
    it("creates project and attempts sandbox creation on success", async () => {
        const fakeProject = { id: 1, name: "Test", user_id: 1 } as any;
        mockedProjectsApi.create.mockResolvedValue(fakeProject);
        mockedSandboxApi.create.mockResolvedValue({} as any);

        const result = await createProject("Test", 1);

        expect(result.success).toBe(true);
        expect(result.project).toEqual(fakeProject);
        expect(mockedSandboxApi.create).toHaveBeenCalledWith(1);
    });

    it("returns success even if sandbox creation fails (non-blocking)", async () => {
        const fakeProject = { id: 2, name: "Test2" } as any;
        mockedProjectsApi.create.mockResolvedValue(fakeProject);
        mockedSandboxApi.create.mockRejectedValue(new Error("sandbox failed"));

        const result = await createProject("Test2", 1);
        expect(result.success).toBe(true);
        expect(result.project).toEqual(fakeProject);
    });

    it("returns error with FastAPIError detail on API failure", async () => {
        mockedProjectsApi.create.mockRejectedValue(
            new FastAPIError("fail", 400, "Bad name"),
        );

        const result = await createProject("Bad", 1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("Bad name");
    });

    it("returns generic error for unknown exceptions", async () => {
        mockedProjectsApi.create.mockRejectedValue(new Error("oops"));

        const result = await createProject("X", 1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("Failed to create project");
    });
});

// ---------------------------------------------------------------------------
// getUserProjects
// ---------------------------------------------------------------------------
describe("getUserProjects", () => {
    it("returns projects on success", async () => {
        mockedProjectsApi.list.mockResolvedValue({
            projects: [{ id: 1 }],
            total: 1,
        } as any);

        const result = await getUserProjects(1);
        expect(result.success).toBe(true);
        expect(result.projects).toHaveLength(1);
    });

    it("returns error on FastAPIError", async () => {
        mockedProjectsApi.list.mockRejectedValue(
            new FastAPIError("fail", 500, "DB down"),
        );

        const result = await getUserProjects(1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("DB down");
    });
});

// ---------------------------------------------------------------------------
// getProject
// ---------------------------------------------------------------------------
describe("getProject", () => {
    it("returns 'Project not found' on 404", async () => {
        mockedProjectsApi.get.mockRejectedValue(
            new FastAPIError("Not found", 404, "Not found"),
        );

        const result = await getProject(999, 1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("Project not found");
    });

    it("returns project on success", async () => {
        const fakeProject = { id: 1 } as any;
        mockedProjectsApi.get.mockResolvedValue(fakeProject);

        const result = await getProject(1, 1);
        expect(result.success).toBe(true);
        expect(result.project).toEqual(fakeProject);
    });
});

// ---------------------------------------------------------------------------
// updateProjectLatestThread
// ---------------------------------------------------------------------------
describe("updateProjectLatestThread", () => {
    it("calls threadsApi.updateLatest and returns success", async () => {
        mockedThreadsApi.updateLatest.mockResolvedValue(undefined as any);

        const result = await updateProjectLatestThread(1, "thread-uuid", 1);
        expect(result.success).toBe(true);
        expect(mockedThreadsApi.updateLatest).toHaveBeenCalledWith(1, "thread-uuid");
    });

    it("returns error on failure", async () => {
        mockedThreadsApi.updateLatest.mockRejectedValue(
            new FastAPIError("fail", 500, "update failed"),
        );

        const result = await updateProjectLatestThread(1, "x", 1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("update failed");
    });
});

// ---------------------------------------------------------------------------
// deleteProject
// ---------------------------------------------------------------------------
describe("deleteProject", () => {
    it("returns success on deletion", async () => {
        mockedProjectsApi.delete.mockResolvedValue(undefined as any);

        const result = await deleteProject(1, 1);
        expect(result.success).toBe(true);
    });

    it("returns 'Project not found' on 404", async () => {
        mockedProjectsApi.delete.mockRejectedValue(
            new FastAPIError("Not found", 404),
        );

        const result = await deleteProject(999, 1);
        expect(result.success).toBe(false);
        expect(result.error).toBe("Project not found");
    });
});
