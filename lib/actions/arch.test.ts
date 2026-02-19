/**
 * Tests for lib/actions/arch.ts (server actions)
 *
 * Arch canvas actions wrap the arch API with optimistic-concurrency conflict
 * detection.  `saveProjectArch` must surface version_conflict errors as a
 * structured result so the UI can show the user a conflict resolution dialog.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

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

    const ArchVersionConflictClientError = class extends FastAPIError {
        constructor(public conflict: any) {
            super(conflict.message, 409, conflict.message, conflict);
            this.name = "ArchVersionConflictClientError";
        }
    };

    return {
        FastAPIError,
        ArchVersionConflictClientError,
        archApi: {
            get: vi.fn(),
            update: vi.fn(),
        },
    };
});

import { getProjectArch, saveProjectArch } from "./arch";
import {
    archApi,
    FastAPIError,
    ArchVersionConflictClientError,
} from "@/lib/api/fastapi-client";

const mockedArchApi = vi.mocked(archApi);

beforeEach(() => {
    vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// getProjectArch
// ---------------------------------------------------------------------------
describe("getProjectArch", () => {
    it("returns arch canvas data on success", async () => {
        const fakeData = {
            project_id: 1,
            arch_canvas_data: { nodes: [] },
            arch_canvas_version: 3,
            updated_at: "2026-01-01T00:00:00Z",
        };
        mockedArchApi.get.mockResolvedValue(fakeData as any);

        const result = await getProjectArch(1);
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data).toEqual(fakeData);
        }
    });

    it("returns error string on FastAPIError", async () => {
        mockedArchApi.get.mockRejectedValue(
            new FastAPIError("fail", 500, "DB error"),
        );

        const result = await getProjectArch(1);
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error).toBe("DB error");
        }
    });

    it("returns generic message for unknown errors", async () => {
        mockedArchApi.get.mockRejectedValue(new Error("network issue"));

        const result = await getProjectArch(1);
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error).toBe("Failed to load arch canvas");
        }
    });
});

// ---------------------------------------------------------------------------
// saveProjectArch – conflict handling is critical
// ---------------------------------------------------------------------------
describe("saveProjectArch", () => {
    it("returns saved data on success", async () => {
        const savedData = {
            project_id: 1,
            arch_canvas_data: { nodes: [{ id: "n1" }] },
            arch_canvas_version: 4,
            updated_at: "2026-01-02T00:00:00Z",
        };
        mockedArchApi.update.mockResolvedValue(savedData as any);

        const result = await saveProjectArch(1, { nodes: [{ id: "n1" }] } as any, 3);
        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.arch_canvas_version).toBe(4);
        }
    });

    it("surfaces version_conflict with conflict payload for UI to handle", async () => {
        const conflict = {
            error: "version_conflict" as const,
            message: "Conflict",
            project_id: 1,
            current_version: 5,
            current_data: { nodes: [], connections: [], stickyNotes: [], meta: {} },
            updated_at: "2026-01-01T00:00:00Z",
        } as any;
        mockedArchApi.update.mockRejectedValue(
            new ArchVersionConflictClientError(conflict),
        );

        const result = await saveProjectArch(1, {} as any, 4);
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error).toBe("version_conflict");
            expect((result as any).conflict).toEqual(conflict);
        }
    });

    it("returns non-conflict FastAPIError detail", async () => {
        mockedArchApi.update.mockRejectedValue(
            new FastAPIError("fail", 400, "Invalid data"),
        );

        const result = await saveProjectArch(1, {} as any, 3);
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error).toBe("Invalid data");
        }
    });

    it("returns generic error for unknown exceptions", async () => {
        mockedArchApi.update.mockRejectedValue(new Error("boom"));

        const result = await saveProjectArch(1, {} as any, 3);
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error).toBe("Failed to save arch canvas");
        }
    });
});
