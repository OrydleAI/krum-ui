/**
 * Tests for lib/api/fastapi-client.ts
 *
 * This is the **BFF (Backend-for-Frontend) HTTP client** that sits between
 * the Next.js server (server actions / route handlers) and the FastAPI
 * backend.  Testing goals:
 *
 * 1. Error mapping – FastAPIError surface with correct status/detail
 * 2. ArchVersionConflictClientError promotion on 409
 * 3. Convenience methods (GET/POST/PUT/DELETE) delegate correctly
 * 4. skipAuth prevents header attachment
 * 5. 204 no-content handled gracefully
 *
 * We mock `global.fetch` and `next-auth` session to isolate from network.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

// Mock next-auth before importing the module
vi.mock("next-auth", () => ({
    getServerSession: vi.fn().mockResolvedValue({
        user: { id: "user-42", email: "dev@krum.ai" },
    }),
}));

vi.mock("@/lib/auth/config", () => ({
    authOptions: {},
}));

import {
    fastapi,
    fastapiGet,
    fastapiPost,
    fastapiPut,
    fastapiDelete,
    FastAPIError,
    ArchVersionConflictClientError,
    archApi,
} from "./fastapi-client";

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

// The fastapi-client reads process.env.FASTAPI_URL with fallback to localhost:8000
const BASE_URL = process.env.FASTAPI_URL || "http://localhost:8000";

function mockFetch(
    body: unknown,
    status = 200,
    statusText = "OK",
) {
    const response = {
        ok: status >= 200 && status < 300,
        status,
        statusText,
        json: vi.fn().mockResolvedValue(body),
        headers: new Headers(),
    };
    global.fetch = vi.fn().mockResolvedValue(response);
    return global.fetch as ReturnType<typeof vi.fn>;
}

afterEach(() => {
    vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Core fastapi() function
// ---------------------------------------------------------------------------
describe("fastapi()", () => {
    it("makes a GET request to the correct URL", async () => {
        const fetchMock = mockFetch({ ok: true });
        await fastapi("/projects");

        expect(fetchMock).toHaveBeenCalledWith(
            `${BASE_URL}/api/v1/projects`,
            expect.objectContaining({ method: "GET" }),
        );
    });

    it("attaches X-User-ID and X-User-Email headers from session", async () => {
        const fetchMock = mockFetch({ ok: true });
        await fastapi("/projects");

        const headers = fetchMock.mock.calls[0][1].headers;
        expect(headers["X-User-ID"]).toBe("user-42");
        expect(headers["X-User-Email"]).toBe("dev@krum.ai");
    });

    it("skips auth headers when skipAuth is true", async () => {
        const fetchMock = mockFetch({ ok: true });
        await fastapi("/public-endpoint", { skipAuth: true });

        const headers = fetchMock.mock.calls[0][1].headers;
        expect(headers["X-User-ID"]).toBeUndefined();
    });

    it("sends JSON body for POST/PUT", async () => {
        const fetchMock = mockFetch({ created: true });
        await fastapi("/projects", {
            method: "POST",
            body: { name: "Test" },
        });

        expect(fetchMock.mock.calls[0][1].body).toBe(
            JSON.stringify({ name: "Test" }),
        );
    });

    it("returns data and status on success", async () => {
        mockFetch({ id: 1 }, 200);
        const result = await fastapi<{ id: number }>("/projects/1");
        expect(result.data).toEqual({ id: 1 });
        expect(result.status).toBe(200);
    });

    it("returns null data for 204 no-content", async () => {
        const response = {
            ok: true,
            status: 204,
            statusText: "No Content",
            json: vi.fn(),
            headers: new Headers(),
        };
        global.fetch = vi.fn().mockResolvedValue(response);

        const result = await fastapi("/projects/1", { method: "DELETE" });
        expect(result.data).toBeNull();
        expect(result.status).toBe(204);
        // json() should NOT be called on 204
        expect(response.json).not.toHaveBeenCalled();
    });
});

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------
describe("FastAPIError", () => {
    it("throws FastAPIError with status and detail on non-ok response", async () => {
        mockFetch({ detail: "Not Found" }, 404, "Not Found");

        await expect(fastapi("/projects/99")).rejects.toThrow(FastAPIError);

        try {
            await fastapi("/projects/99");
        } catch (err) {
            const e = err as FastAPIError;
            expect(e.status).toBe(404);
            expect(e.detail).toBe("Not Found");
        }
    });

    it("handles non-JSON error bodies gracefully", async () => {
        const response = {
            ok: false,
            status: 500,
            statusText: "Internal Server Error",
            json: vi.fn().mockRejectedValue(new Error("not json")),
            headers: new Headers(),
        };
        global.fetch = vi.fn().mockResolvedValue(response);

        await expect(fastapi("/crash")).rejects.toThrow(FastAPIError);
    });
});

// ---------------------------------------------------------------------------
// archApi.update version conflict
// ---------------------------------------------------------------------------
describe("archApi.update", () => {
    it("throws ArchVersionConflictClientError on 409 with correct shape", async () => {
        const conflictBody = {
            error: "version_conflict",
            message: "Conflict",
            project_id: 1,
            current_version: 5,
            current_data: {},
            updated_at: "2026-01-01T00:00:00Z",
        };
        mockFetch(conflictBody, 409, "Conflict");

        await expect(
            archApi.update(1, {
                arch_canvas_data: {} as any,
                base_version: 4,
            }),
        ).rejects.toThrow(ArchVersionConflictClientError);
    });

    it("re-throws non-conflict FastAPIError untouched", async () => {
        mockFetch({ detail: "Server error" }, 500, "Internal Server Error");

        try {
            await archApi.update(1, {
                arch_canvas_data: {} as any,
                base_version: 4,
            });
            expect.fail("should have thrown");
        } catch (err) {
            expect(err).toBeInstanceOf(FastAPIError);
            expect(err).not.toBeInstanceOf(ArchVersionConflictClientError);
        }
    });
});

// ---------------------------------------------------------------------------
// Convenience methods
// ---------------------------------------------------------------------------
describe("convenience methods", () => {
    it("fastapiGet returns data directly (unwraps response)", async () => {
        mockFetch([{ id: 1 }]);
        const result = await fastapiGet<Array<{ id: number }>>("/items");
        expect(result).toEqual([{ id: 1 }]);
    });

    it("fastapiPost sends body and returns data", async () => {
        mockFetch({ id: 2 });
        const result = await fastapiPost<{ id: number }>("/items", {
            name: "new",
        });
        expect(result).toEqual({ id: 2 });
    });

    it("fastapiPut sends body and returns data", async () => {
        mockFetch({ id: 2, name: "updated" });
        const result = await fastapiPut<{ id: number; name: string }>(
            "/items/2",
            { name: "updated" },
        );
        expect(result.name).toBe("updated");
    });

    it("fastapiDelete returns data", async () => {
        mockFetch(null, 200);
        const result = await fastapiDelete("/items/1");
        expect(result).toBeNull();
    });
});
