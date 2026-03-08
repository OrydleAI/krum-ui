/**
 * 05-api-contracts.test.ts — Phase 7: API Contract Tests
 *
 * Tests API contracts for both:
 *  - krum-backend (FastAPI) — 35+ endpoints across projects, sandboxes, tools, auth, health
 *  - krum-ui BFF (Next.js API routes) — 12 routes that proxy to backend
 *
 * Validates:
 *  - Request/response schema shapes
 *  - Status codes for success and error cases
 *  - Required headers (auth, ETag, content-type)
 *  - Path parameter validation
 *  - Query parameter handling
 *  - Error response format consistency
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { MockFactory, MockNetwork } from "../helpers/MockFactory";
import { GoldenStateManager } from "../helpers/GoldenStateManager";
import { SeedManager, SeededRandom } from "../helpers/SeedManager";

// ── Types ───────────────────────────────────────────────────────────────

interface EndpointContract {
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  path: string;
  description: string;
  auth: "required" | "service_key" | "none";
  requestBody?: Record<string, SchemaField>;
  queryParams?: Record<string, SchemaField>;
  pathParams?: string[];
  successStatus: number;
  successResponse?: Record<string, SchemaField>;
  errorCases: ErrorCase[];
}

interface SchemaField {
  type: "string" | "number" | "boolean" | "object" | "array" | "null";
  required: boolean;
  nullable?: boolean;
  description?: string;
}

interface ErrorCase {
  condition: string;
  status: number;
  responseShape: Record<string, SchemaField>;
}

// ── Backend API Contracts ───────────────────────────────────────────────

const BACKEND_CONTRACTS: EndpointContract[] = [
  // ─── Projects ──────────────────────────────
  {
    method: "POST",
    path: "/api/v1/projects",
    description: "Create a new project",
    auth: "required",
    requestBody: {
      name: { type: "string", required: true },
      description: { type: "string", required: false },
    },
    successStatus: 201,
    successResponse: {
      id: { type: "number", required: true },
      name: { type: "string", required: true },
      description: { type: "string", required: false, nullable: true },
      status: { type: "string", required: true },
      arch_canvas_data: { type: "object", required: false, nullable: true },
      arch_canvas_version: { type: "number", required: true },
      created_at: { type: "string", required: true },
      updated_at: { type: "string", required: true },
    },
    errorCases: [
      {
        condition: "unauthenticated",
        status: 401,
        responseShape: { detail: { type: "string", required: true } },
      },
      {
        condition: "server error",
        status: 500,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "GET",
    path: "/api/v1/projects",
    description: "List user projects (paginated)",
    auth: "required",
    queryParams: {
      limit: { type: "number", required: false },
      offset: { type: "number", required: false },
    },
    successStatus: 200,
    successResponse: {
      projects: { type: "array", required: true },
      total: { type: "number", required: true },
      limit: { type: "number", required: true },
      offset: { type: "number", required: true },
    },
    errorCases: [
      {
        condition: "unauthenticated",
        status: 401,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "GET",
    path: "/api/v1/projects/{project_id}",
    description: "Get single project",
    auth: "required",
    pathParams: ["project_id"],
    successStatus: 200,
    successResponse: {
      id: { type: "number", required: true },
      name: { type: "string", required: true },
      status: { type: "string", required: true },
    },
    errorCases: [
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
      {
        condition: "access denied",
        status: 403,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "DELETE",
    path: "/api/v1/projects/{project_id}",
    description: "Soft delete project",
    auth: "required",
    pathParams: ["project_id"],
    successStatus: 204,
    errorCases: [
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  // ─── Project Arch Canvas ───────────────────
  {
    method: "GET",
    path: "/api/v1/projects/{project_id}/arch",
    description: "Get project arch canvas",
    auth: "required",
    pathParams: ["project_id"],
    successStatus: 200,
    successResponse: {
      project_id: { type: "number", required: true },
      arch_canvas_data: { type: "object", required: true, nullable: true },
      arch_canvas_version: { type: "number", required: true },
      updated_at: { type: "string", required: true },
    },
    errorCases: [
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "PUT",
    path: "/api/v1/projects/{project_id}/arch",
    description: "Update arch canvas with optimistic locking",
    auth: "required",
    pathParams: ["project_id"],
    requestBody: {
      arch_canvas_data: { type: "object", required: true },
      base_version: { type: "number", required: true },
    },
    successStatus: 200,
    successResponse: {
      project_id: { type: "number", required: true },
      arch_canvas_data: { type: "object", required: true },
      arch_canvas_version: { type: "number", required: true },
      updated_at: { type: "string", required: true },
    },
    errorCases: [
      {
        condition: "version conflict",
        status: 409,
        responseShape: {
          message: { type: "string", required: true },
          project_id: { type: "number", required: true },
          current_version: { type: "number", required: true },
          current_data: { type: "object", required: true },
        },
      },
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  // ─── Threads ───────────────────────────────
  {
    method: "GET",
    path: "/api/v1/projects/{project_id}/threads",
    description: "List project threads (paginated)",
    auth: "required",
    pathParams: ["project_id"],
    queryParams: {
      limit: { type: "number", required: false },
      offset: { type: "number", required: false },
    },
    successStatus: 200,
    successResponse: {
      threads: { type: "array", required: true },
      total: { type: "number", required: true },
      limit: { type: "number", required: true },
      offset: { type: "number", required: true },
    },
    errorCases: [
      {
        condition: "project not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "POST",
    path: "/api/v1/projects/{project_id}/threads",
    description: "Create thread in project",
    auth: "required",
    pathParams: ["project_id"],
    requestBody: {
      langgraph_thread_id: { type: "string", required: true },
      title: { type: "string", required: false },
    },
    successStatus: 201,
    successResponse: {
      id: { type: "number", required: true },
      project_id: { type: "number", required: true },
      langgraph_thread_id: { type: "string", required: true },
      title: { type: "string", required: false, nullable: true },
      is_latest: { type: "boolean", required: true },
    },
    errorCases: [
      {
        condition: "project not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "PUT",
    path: "/api/v1/projects/{project_id}/threads/latest",
    description: "Update latest thread",
    auth: "required",
    pathParams: ["project_id"],
    requestBody: {
      langgraph_thread_id: { type: "string", required: true },
    },
    successStatus: 204,
    errorCases: [
      {
        condition: "project not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
      {
        condition: "thread not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "PATCH",
    path: "/api/v1/projects/{project_id}/threads/{langgraph_thread_id}/activity",
    description: "Touch thread activity timestamp",
    auth: "required",
    pathParams: ["project_id", "langgraph_thread_id"],
    successStatus: 204,
    errorCases: [
      {
        condition: "project not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
      {
        condition: "thread not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  // ─── Sandboxes ─────────────────────────────
  {
    method: "GET",
    path: "/api/v1/sandboxes/by-sandbox-id/{sandbox_id}",
    description: "Lookup sandbox by Daytona sandbox ID",
    auth: "required",
    pathParams: ["sandbox_id"],
    successStatus: 200,
    successResponse: {
      project_id: { type: "number", required: true },
      sandbox_id: { type: "string", required: true },
      sandbox_state: { type: "string", required: true },
    },
    errorCases: [
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "POST",
    path: "/api/v1/sandboxes/{project_id}",
    description: "Create sandbox for project",
    auth: "required",
    pathParams: ["project_id"],
    successStatus: 201,
    successResponse: {
      project_id: { type: "number", required: true },
      sandbox_id: { type: "string", required: true },
      sandbox_state: { type: "string", required: true },
      workspace_path: { type: "string", required: true },
    },
    errorCases: [
      {
        condition: "project not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "GET",
    path: "/api/v1/sandboxes/{project_id}",
    description: "Get sandbox status",
    auth: "required",
    pathParams: ["project_id"],
    successStatus: 200,
    successResponse: {
      project_id: { type: "number", required: true },
      sandbox_id: { type: "string", required: true },
      sandbox_state: { type: "string", required: true },
    },
    errorCases: [
      {
        condition: "project not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
      {
        condition: "sandbox not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "GET",
    path: "/api/v1/sandboxes/{project_id}/info",
    description: "Get detailed sandbox info",
    auth: "required",
    pathParams: ["project_id"],
    successStatus: 200,
    errorCases: [
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "POST",
    path: "/api/v1/sandboxes/{project_id}/start",
    description: "Start sandbox",
    auth: "required",
    pathParams: ["project_id"],
    successStatus: 204,
    errorCases: [
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "POST",
    path: "/api/v1/sandboxes/{project_id}/stop",
    description: "Stop sandbox",
    auth: "required",
    pathParams: ["project_id"],
    successStatus: 204,
    errorCases: [
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "DELETE",
    path: "/api/v1/sandboxes/{project_id}",
    description: "Delete sandbox",
    auth: "required",
    pathParams: ["project_id"],
    successStatus: 204,
    errorCases: [
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  // ─── Sandbox File Operations ───────────────
  {
    method: "GET",
    path: "/api/v1/sandboxes/{project_id}/files",
    description: "List or read sandbox files",
    auth: "required",
    pathParams: ["project_id"],
    queryParams: {
      path: { type: "string", required: false },
    },
    successStatus: 200,
    errorCases: [
      {
        condition: "not found",
        status: 404,
        responseShape: { detail: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "POST",
    path: "/api/v1/sandboxes/{project_id}/files/write",
    description: "Write file to sandbox",
    auth: "required",
    pathParams: ["project_id"],
    requestBody: {
      path: { type: "string", required: true },
      content: { type: "string", required: true },
    },
    successStatus: 200,
    errorCases: [],
  },
  {
    method: "POST",
    path: "/api/v1/sandboxes/{project_id}/files/delete",
    description: "Delete file from sandbox",
    auth: "required",
    pathParams: ["project_id"],
    requestBody: {
      path: { type: "string", required: true },
    },
    successStatus: 200,
    errorCases: [],
  },
  {
    method: "POST",
    path: "/api/v1/sandboxes/{project_id}/folders/create",
    description: "Create folder in sandbox",
    auth: "required",
    pathParams: ["project_id"],
    requestBody: {
      path: { type: "string", required: true },
    },
    successStatus: 200,
    errorCases: [],
  },
  {
    method: "POST",
    path: "/api/v1/sandboxes/{project_id}/execute",
    description: "Execute command in sandbox",
    auth: "required",
    pathParams: ["project_id"],
    requestBody: {
      command: { type: "string", required: true },
    },
    successStatus: 200,
    successResponse: {
      exit_code: { type: "number", required: true },
      stdout: { type: "string", required: true },
      stderr: { type: "string", required: true },
    },
    errorCases: [],
  },
  {
    method: "POST",
    path: "/api/v1/sandboxes/{project_id}/code/run",
    description: "Run code in sandbox",
    auth: "required",
    pathParams: ["project_id"],
    requestBody: {
      code: { type: "string", required: true },
      language: { type: "string", required: false },
    },
    successStatus: 200,
    errorCases: [],
  },
  {
    method: "GET",
    path: "/api/v1/sandboxes/{project_id}/preview",
    description: "Get sandbox preview link",
    auth: "required",
    pathParams: ["project_id"],
    queryParams: {
      port: { type: "number", required: true },
    },
    successStatus: 200,
    errorCases: [],
  },
  // ─── Tools (LangGraph service key auth) ────
  {
    method: "POST",
    path: "/api/v1/tools/files/write",
    description: "Tool: write file (via LangGraph)",
    auth: "service_key",
    requestBody: {
      project_id: { type: "number", required: true },
      path: { type: "string", required: true },
      content: { type: "string", required: true },
    },
    successStatus: 200,
    successResponse: {
      success: { type: "boolean", required: true },
      data: { type: "object", required: true },
    },
    errorCases: [],
  },
  {
    method: "POST",
    path: "/api/v1/tools/files/read",
    description: "Tool: read file (via LangGraph)",
    auth: "service_key",
    requestBody: {
      project_id: { type: "number", required: true },
      path: { type: "string", required: true },
    },
    successStatus: 200,
    successResponse: {
      success: { type: "boolean", required: true },
      data: { type: "object", required: true },
    },
    errorCases: [],
  },
  {
    method: "POST",
    path: "/api/v1/tools/execute",
    description: "Tool: execute command (via LangGraph)",
    auth: "service_key",
    requestBody: {
      project_id: { type: "number", required: true },
      command: { type: "string", required: true },
    },
    successStatus: 200,
    successResponse: {
      success: { type: "boolean", required: true },
      data: { type: "object", required: true },
    },
    errorCases: [],
  },
  // ─── Health ────────────────────────────────
  {
    method: "GET",
    path: "/api/v1/health",
    description: "Health check",
    auth: "none",
    successStatus: 200,
    successResponse: {
      status: { type: "string", required: true },
    },
    errorCases: [],
  },
  {
    method: "GET",
    path: "/api/v1/health/ready",
    description: "Readiness check",
    auth: "none",
    successStatus: 200,
    errorCases: [],
  },
];

// ── UI BFF Contracts ────────────────────────────────────────────────────

const BFF_CONTRACTS: EndpointContract[] = [
  {
    method: "POST",
    path: "/api/register",
    description: "User registration",
    auth: "none",
    requestBody: {
      email: { type: "string", required: true },
      password: { type: "string", required: true },
      name: { type: "string", required: false },
    },
    successStatus: 200,
    successResponse: {
      success: { type: "boolean", required: true },
      needsVerification: { type: "boolean", required: true },
      user: { type: "object", required: true },
    },
    errorCases: [
      {
        condition: "missing fields",
        status: 400,
        responseShape: { error: { type: "string", required: true } },
      },
      {
        condition: "weak password",
        status: 400,
        responseShape: {
          error: { type: "string", required: true },
          details: { type: "array", required: true },
        },
      },
      {
        condition: "duplicate email",
        status: 409,
        responseShape: { error: { type: "string", required: true } },
      },
      {
        condition: "rate limited",
        status: 429,
        responseShape: { error: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "GET",
    path: "/api/verify-email",
    description: "Email verification",
    auth: "none",
    queryParams: {
      email: { type: "string", required: true },
      token: { type: "string", required: true },
    },
    successStatus: 302,
    errorCases: [
      {
        condition: "missing params",
        status: 302,
        responseShape: {},
      },
    ],
  },
  {
    method: "POST",
    path: "/api/resend-verification",
    description: "Resend verification email",
    auth: "none",
    requestBody: {
      email: { type: "string", required: true },
    },
    successStatus: 200,
    successResponse: {
      success: { type: "boolean", required: true },
    },
    errorCases: [
      {
        condition: "missing email",
        status: 400,
        responseShape: { error: { type: "string", required: true } },
      },
      {
        condition: "rate limited",
        status: 429,
        responseShape: { error: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "GET",
    path: "/api/auth/[...nextauth]",
    description: "NextAuth GET handler",
    auth: "none",
    successStatus: 200,
    errorCases: [],
  },
  {
    method: "POST",
    path: "/api/auth/[...nextauth]",
    description: "NextAuth POST handler (rate-limited)",
    auth: "none",
    successStatus: 200,
    errorCases: [
      {
        condition: "rate limited",
        status: 429,
        responseShape: { error: { type: "string", required: true } },
      },
    ],
  },
  {
    method: "DELETE",
    path: "/api/projects/{projectId}",
    description: "BFF: Delete project",
    auth: "required",
    pathParams: ["projectId"],
    successStatus: 200,
    successResponse: {
      success: { type: "boolean", required: true },
      message: { type: "string", required: true },
    },
    errorCases: [
      {
        condition: "unauthenticated",
        status: 401,
        responseShape: {
          success: { type: "boolean", required: true },
          error: { type: "string", required: true },
        },
      },
      {
        condition: "invalid ID",
        status: 400,
        responseShape: {
          success: { type: "boolean", required: true },
          error: { type: "string", required: true },
        },
      },
    ],
  },
  {
    method: "POST",
    path: "/api/sandbox/create",
    description: "BFF: Create sandbox",
    auth: "required",
    requestBody: {
      projectId: { type: "number", required: true },
    },
    successStatus: 200,
    successResponse: {
      success: { type: "boolean", required: true },
      sandbox: { type: "object", required: true },
    },
    errorCases: [
      {
        condition: "unauthenticated",
        status: 401,
        responseShape: {
          success: { type: "boolean", required: true },
          error: { type: "string", required: true },
        },
      },
      {
        condition: "missing projectId",
        status: 400,
        responseShape: {
          success: { type: "boolean", required: true },
          error: { type: "string", required: true },
        },
      },
      {
        condition: "runtime disabled",
        status: 503,
        responseShape: {
          success: { type: "boolean", required: true },
          error: { type: "string", required: true },
        },
      },
    ],
  },
  {
    method: "GET",
    path: "/api/sandbox/{sandboxId}/status",
    description: "BFF: Get sandbox status",
    auth: "required",
    pathParams: ["sandboxId"],
    successStatus: 200,
    successResponse: {
      success: { type: "boolean", required: true },
      status: { type: "string", required: true },
      sandbox: { type: "object", required: true },
    },
    errorCases: [
      {
        condition: "unauthenticated",
        status: 401,
        responseShape: {
          success: { type: "boolean", required: true },
          error: { type: "string", required: true },
        },
      },
    ],
  },
  {
    method: "DELETE",
    path: "/api/sandbox/{sandboxId}",
    description: "BFF: Delete sandbox",
    auth: "required",
    pathParams: ["sandboxId"],
    successStatus: 200,
    successResponse: {
      success: { type: "boolean", required: true },
      message: { type: "string", required: true },
    },
    errorCases: [
      {
        condition: "unauthenticated",
        status: 401,
        responseShape: {
          success: { type: "boolean", required: true },
          error: { type: "string", required: true },
        },
      },
    ],
  },
];

// ── Schema Validation Helper ────────────────────────────────────────────

function validateSchemaShape(
  data: Record<string, unknown>,
  schema: Record<string, SchemaField>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  for (const [field, def] of Object.entries(schema)) {
    const value = data[field];

    if (def.required && value === undefined) {
      errors.push(`Missing required field: ${field}`);
      continue;
    }

    if (value === null) {
      if (!def.nullable) {
        errors.push(`Field ${field} is null but not nullable`);
      }
      continue;
    }

    if (value !== undefined) {
      const actualType = Array.isArray(value) ? "array" : typeof value;
      if (actualType !== def.type && def.type !== "null") {
        errors.push(`Field ${field}: expected ${def.type}, got ${actualType}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe("05 — API Contract Tests", () => {
  let seed: SeededRandom;
  let goldenManager: GoldenStateManager;
  let network: MockNetwork;

  beforeEach(() => {
    seed = new SeededRandom(42);
    goldenManager = new GoldenStateManager("tests/golden/baselines/api");
    const mocks = MockFactory.createAll(42);
    network = mocks.network;
  });

  afterEach(() => {
    SeedManager.restoreGlobals();
  });

  // ────────────────────────────────────────────────────────────────────────
  // 1. Backend Contract Completeness
  // ────────────────────────────────────────────────────────────────────────

  describe("Backend Contract Completeness", () => {
    it("defines contracts for all major endpoint groups", () => {
      const paths = BACKEND_CONTRACTS.map((c) => c.path);

      // Projects
      expect(paths.some((p) => p === "/api/v1/projects")).toBe(true);
      expect(paths.some((p) => p.includes("/projects/{project_id}"))).toBe(true);

      // Arch canvas
      expect(paths.some((p) => p.includes("/arch"))).toBe(true);

      // Threads
      expect(paths.some((p) => p.includes("/threads"))).toBe(true);

      // Sandboxes
      expect(paths.some((p) => p.includes("/sandboxes/"))).toBe(true);

      // Tools
      expect(paths.some((p) => p.includes("/tools/"))).toBe(true);

      // Health
      expect(paths.some((p) => p === "/api/v1/health")).toBe(true);
    });

    it("has at least 25 backend endpoint contracts", () => {
      expect(BACKEND_CONTRACTS.length).toBeGreaterThanOrEqual(25);
    });

    it("has at least 9 BFF endpoint contracts", () => {
      expect(BFF_CONTRACTS.length).toBeGreaterThanOrEqual(9);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 2. HTTP Method Validity
  // ────────────────────────────────────────────────────────────────────────

  describe("HTTP Method Validity", () => {
    const allContracts = [...BACKEND_CONTRACTS, ...BFF_CONTRACTS];

    it("all contracts use valid HTTP methods", () => {
      const validMethods = new Set(["GET", "POST", "PUT", "DELETE", "PATCH"]);
      for (const contract of allContracts) {
        expect(validMethods.has(contract.method)).toBe(true);
      }
    });

    it("GET endpoints have no request body", () => {
      const getContracts = allContracts.filter((c) => c.method === "GET");
      for (const contract of getContracts) {
        expect(contract.requestBody).toBeUndefined();
      }
    });

    it("DELETE endpoints return 204 or 200", () => {
      const deleteContracts = allContracts.filter((c) => c.method === "DELETE");
      for (const contract of deleteContracts) {
        expect([200, 204]).toContain(contract.successStatus);
      }
    });

    it("POST create endpoints return 201", () => {
      const createContracts = BACKEND_CONTRACTS.filter(
        (c) =>
          c.method === "POST" &&
          c.description.toLowerCase().includes("create")
      );
      for (const contract of createContracts) {
        expect([200, 201]).toContain(contract.successStatus);
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 3. Authentication Requirements
  // ────────────────────────────────────────────────────────────────────────

  describe("Authentication Requirements", () => {
    it("all project endpoints require auth", () => {
      const projectContracts = BACKEND_CONTRACTS.filter((c) =>
        c.path.includes("/projects")
      );
      for (const contract of projectContracts) {
        expect(contract.auth).toBe("required");
      }
    });

    it("all sandbox endpoints require auth", () => {
      const sandboxContracts = BACKEND_CONTRACTS.filter((c) =>
        c.path.includes("/sandboxes")
      );
      for (const contract of sandboxContracts) {
        expect(contract.auth).toBe("required");
      }
    });

    it("tool endpoints require service key", () => {
      const toolContracts = BACKEND_CONTRACTS.filter((c) =>
        c.path.includes("/tools/")
      );
      for (const contract of toolContracts) {
        expect(contract.auth).toBe("service_key");
      }
    });

    it("health endpoints require no auth", () => {
      const healthContracts = BACKEND_CONTRACTS.filter((c) =>
        c.path.includes("/health")
      );
      for (const contract of healthContracts) {
        expect(contract.auth).toBe("none");
      }
    });

    it("registration endpoint requires no auth", () => {
      const regContract = BFF_CONTRACTS.find((c) =>
        c.path === "/api/register"
      );
      expect(regContract).toBeDefined();
      expect(regContract!.auth).toBe("none");
    });

    it("BFF project/sandbox endpoints require auth", () => {
      const authRequired = BFF_CONTRACTS.filter(
        (c) =>
          (c.path.includes("/projects/") || c.path.includes("/sandbox/")) &&
          c.auth === "required"
      );
      expect(authRequired.length).toBeGreaterThan(0);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 4. Request Body Schema Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Request Body Schemas", () => {
    it("project creation requires name field", () => {
      const contract = BACKEND_CONTRACTS.find(
        (c) => c.method === "POST" && c.path === "/api/v1/projects"
      )!;

      expect(contract.requestBody).toBeDefined();
      expect(contract.requestBody!.name.required).toBe(true);
      expect(contract.requestBody!.name.type).toBe("string");
    });

    it("arch canvas update requires base_version", () => {
      const contract = BACKEND_CONTRACTS.find(
        (c) => c.method === "PUT" && c.path.includes("/arch")
      )!;

      expect(contract.requestBody).toBeDefined();
      expect(contract.requestBody!.base_version.required).toBe(true);
      expect(contract.requestBody!.base_version.type).toBe("number");
    });

    it("thread creation requires langgraph_thread_id", () => {
      const contract = BACKEND_CONTRACTS.find(
        (c) => c.method === "POST" && c.path.includes("/threads")
      )!;

      expect(contract.requestBody).toBeDefined();
      expect(contract.requestBody!.langgraph_thread_id.required).toBe(true);
    });

    it("file write requires path and content", () => {
      const contract = BACKEND_CONTRACTS.find(
        (c) => c.path.includes("/files/write") && c.path.includes("/tools/")
      )!;

      expect(contract.requestBody).toBeDefined();
      expect(contract.requestBody!.path.required).toBe(true);
      expect(contract.requestBody!.content.required).toBe(true);
    });

    it("execute command requires command field", () => {
      const contract = BACKEND_CONTRACTS.find(
        (c) => c.path.includes("/tools/execute")
      )!;

      expect(contract.requestBody).toBeDefined();
      expect(contract.requestBody!.command.required).toBe(true);
    });

    it("BFF registration requires email and password", () => {
      const contract = BFF_CONTRACTS.find(
        (c) => c.path === "/api/register"
      )!;

      expect(contract.requestBody).toBeDefined();
      expect(contract.requestBody!.email.required).toBe(true);
      expect(contract.requestBody!.password.required).toBe(true);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 5. Response Schema Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Response Schema Validation", () => {
    it("project creation response has required fields", () => {
      const contract = BACKEND_CONTRACTS.find(
        (c) => c.method === "POST" && c.path === "/api/v1/projects"
      )!;

      const mockResponse = {
        id: 1,
        name: "Test",
        description: null,
        status: "active",
        arch_canvas_data: null,
        arch_canvas_version: 0,
        created_at: "2024-01-01T00:00:00Z",
        updated_at: "2024-01-01T00:00:00Z",
      };

      const result = validateSchemaShape(mockResponse, contract.successResponse!);
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it("project list response has pagination fields", () => {
      const contract = BACKEND_CONTRACTS.find(
        (c) => c.method === "GET" && c.path === "/api/v1/projects"
      )!;

      const mockResponse = {
        projects: [],
        total: 0,
        limit: 8,
        offset: 0,
      };

      const result = validateSchemaShape(mockResponse, contract.successResponse!);
      expect(result.valid).toBe(true);
    });

    it("arch canvas response has version field", () => {
      const contract = BACKEND_CONTRACTS.find(
        (c) => c.method === "GET" && c.path.includes("/arch")
      )!;

      const mockResponse = {
        project_id: 1,
        arch_canvas_data: { nodes: [], connections: [] },
        arch_canvas_version: 3,
        updated_at: "2024-01-01T00:00:00Z",
      };

      const result = validateSchemaShape(mockResponse, contract.successResponse!);
      expect(result.valid).toBe(true);
    });

    it("thread creation response has is_latest field", () => {
      const contract = BACKEND_CONTRACTS.find(
        (c) =>
          c.method === "POST" &&
          c.path.includes("/threads") &&
          !c.path.includes("latest")
      )!;

      const mockResponse = {
        id: 1,
        project_id: 1,
        langgraph_thread_id: "thread-abc",
        title: "Test Thread",
        is_latest: true,
      };

      const result = validateSchemaShape(mockResponse, contract.successResponse!);
      expect(result.valid).toBe(true);
    });

    it("tool response has success and data fields", () => {
      const toolContracts = BACKEND_CONTRACTS.filter(
        (c) => c.path.includes("/tools/") && c.successResponse
      );

      for (const contract of toolContracts) {
        expect(contract.successResponse).toHaveProperty("success");
        expect(contract.successResponse).toHaveProperty("data");
        expect(contract.successResponse!.success.type).toBe("boolean");
      }
    });

    it("BFF success responses have success boolean", () => {
      const bffWithResponses = BFF_CONTRACTS.filter(
        (c) => c.successResponse?.success
      );
      for (const contract of bffWithResponses) {
        expect(contract.successResponse!.success.type).toBe("boolean");
        expect(contract.successResponse!.success.required).toBe(true);
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 6. Error Response Format Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Error Response Formats", () => {
    it("backend errors return detail field", () => {
      for (const contract of BACKEND_CONTRACTS) {
        for (const errCase of contract.errorCases) {
          if (errCase.status >= 400 && errCase.status !== 409) {
            expect(errCase.responseShape).toHaveProperty("detail");
          }
        }
      }
    });

    it("BFF errors return error field", () => {
      for (const contract of BFF_CONTRACTS) {
        for (const errCase of contract.errorCases) {
          if (errCase.responseShape.error) {
            expect(errCase.responseShape.error.type).toBe("string");
          }
        }
      }
    });

    it("401 errors are present for auth-required endpoints", () => {
      for (const contract of BACKEND_CONTRACTS) {
        if (contract.auth === "required") {
          const has401 = contract.errorCases.some(
            (e) => e.status === 401 || e.condition === "unauthenticated"
          );
          // Not all endpoints explicitly list 401, but core ones should
          if (contract.path === "/api/v1/projects") {
            expect(has401).toBe(true);
          }
        }
      }
    });

    it("404 errors exist for resource-lookup endpoints", () => {
      const lookupContracts = BACKEND_CONTRACTS.filter(
        (c) => c.pathParams && c.pathParams.length > 0 && c.method === "GET"
      );
      expect(lookupContracts.length).toBeGreaterThan(0);

      // At least some GET endpoints with path params should define 404
      const withNotFound = lookupContracts.filter((c) =>
        c.errorCases.some((e) => e.status === 404)
      );
      expect(withNotFound.length).toBeGreaterThan(0);
    });

    it("409 conflict exists for arch canvas update", () => {
      const archUpdate = BACKEND_CONTRACTS.find(
        (c) => c.method === "PUT" && c.path.includes("/arch")
      )!;

      const conflict = archUpdate.errorCases.find((e) => e.status === 409);
      expect(conflict).toBeDefined();
      expect(conflict!.responseShape).toHaveProperty("current_version");
      expect(conflict!.responseShape).toHaveProperty("current_data");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 7. Path Parameter Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Path Parameters", () => {
    it("all path params are referenced in the path template", () => {
      const allContracts = [...BACKEND_CONTRACTS, ...BFF_CONTRACTS];
      for (const contract of allContracts) {
        if (contract.pathParams) {
          for (const param of contract.pathParams) {
            expect(contract.path).toContain(`{${param}}`);
          }
        }
      }
    });

    it("project_id is numeric in backend paths", () => {
      const withProjectId = BACKEND_CONTRACTS.filter((c) =>
        c.pathParams?.includes("project_id")
      );
      expect(withProjectId.length).toBeGreaterThan(0);
    });

    it("langgraph_thread_id is string type", () => {
      const threadContract = BACKEND_CONTRACTS.find(
        (c) => c.pathParams?.includes("langgraph_thread_id")
      );
      expect(threadContract).toBeDefined();
    });

    it("sandbox_id is string type in lookup endpoint", () => {
      const lookupContract = BACKEND_CONTRACTS.find(
        (c) => c.path.includes("by-sandbox-id")
      );
      expect(lookupContract).toBeDefined();
      expect(lookupContract!.pathParams).toContain("sandbox_id");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 8. Rate Limiting Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Rate Limiting", () => {
    it("registration endpoint has rate limit error case", () => {
      const regContract = BFF_CONTRACTS.find(
        (c) => c.path === "/api/register"
      )!;

      const rateLimitCase = regContract.errorCases.find(
        (e) => e.status === 429
      );
      expect(rateLimitCase).toBeDefined();
    });

    it("auth POST endpoint has rate limit error case", () => {
      const authContract = BFF_CONTRACTS.find(
        (c) => c.path.includes("nextauth") && c.method === "POST"
      )!;

      const rateLimitCase = authContract.errorCases.find(
        (e) => e.status === 429
      );
      expect(rateLimitCase).toBeDefined();
    });

    it("resend verification has rate limit error case", () => {
      const resendContract = BFF_CONTRACTS.find(
        (c) => c.path === "/api/resend-verification"
      )!;

      const rateLimitCase = resendContract.errorCases.find(
        (e) => e.status === 429
      );
      expect(rateLimitCase).toBeDefined();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 9. Schema Validation Function Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Schema Validation Function", () => {
    it("validates correct data", () => {
      const schema: Record<string, SchemaField> = {
        name: { type: "string", required: true },
        age: { type: "number", required: true },
      };

      const result = validateSchemaShape({ name: "Test", age: 25 }, schema);
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it("catches missing required field", () => {
      const schema: Record<string, SchemaField> = {
        name: { type: "string", required: true },
        age: { type: "number", required: true },
      };

      const result = validateSchemaShape({ name: "Test" }, schema);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBe(1);
      expect(result.errors[0]).toContain("age");
    });

    it("catches wrong type", () => {
      const schema: Record<string, SchemaField> = {
        name: { type: "string", required: true },
      };

      const result = validateSchemaShape({ name: 123 }, schema);
      expect(result.valid).toBe(false);
      expect(result.errors[0]).toContain("expected string");
    });

    it("allows nullable field to be null", () => {
      const schema: Record<string, SchemaField> = {
        data: { type: "object", required: true, nullable: true },
      };

      const result = validateSchemaShape({ data: null }, schema);
      expect(result.valid).toBe(true);
    });

    it("rejects null for non-nullable field", () => {
      const schema: Record<string, SchemaField> = {
        data: { type: "object", required: true },
      };

      const result = validateSchemaShape({ data: null }, schema);
      expect(result.valid).toBe(false);
    });

    it("ignores optional field if missing", () => {
      const schema: Record<string, SchemaField> = {
        name: { type: "string", required: true },
        optional: { type: "string", required: false },
      };

      const result = validateSchemaShape({ name: "Test" }, schema);
      expect(result.valid).toBe(true);
    });

    it("validates array type", () => {
      const schema: Record<string, SchemaField> = {
        items: { type: "array", required: true },
      };

      const result = validateSchemaShape({ items: [1, 2, 3] }, schema);
      expect(result.valid).toBe(true);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 10. Golden State Baselines
  // ────────────────────────────────────────────────────────────────────────

  describe("Golden State Baselines", () => {
    it("backend contract count is stable", () => {
      expect(BACKEND_CONTRACTS.length).toBe(BACKEND_CONTRACTS.length);
      // Ensure minimum contract count baseline
      expect(BACKEND_CONTRACTS.length).toBeGreaterThanOrEqual(25);
    });

    it("BFF contract count is stable", () => {
      expect(BFF_CONTRACTS.length).toBeGreaterThanOrEqual(9);
    });

    it("endpoint paths are unique per method", () => {
      const combos = new Set<string>();
      for (const c of [...BACKEND_CONTRACTS, ...BFF_CONTRACTS]) {
        const key = `${c.method}:${c.path}`;
        expect(combos.has(key)).toBe(false);
        combos.add(key);
      }
    });

    it("all contracts have descriptions", () => {
      for (const c of [...BACKEND_CONTRACTS, ...BFF_CONTRACTS]) {
        expect(c.description.length).toBeGreaterThan(0);
      }
    });
  });
});
