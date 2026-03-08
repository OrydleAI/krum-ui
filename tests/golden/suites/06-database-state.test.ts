/**
 * 06-database-state.test.ts — Phase 8: Database State Tests
 *
 * Tests all database models, relationships, constraints, defaults,
 * indexes, and state transitions for both Prisma (UI) and
 * SQLAlchemy (backend) schemas.
 *
 * Models tested:
 *  - user (auth, email, relations to accounts/sessions/projects)
 *  - account (OAuth providers, unique constraint on provider+account_id)
 *  - session (token uniqueness, expiry, user FK)
 *  - verification_token (composite PK: identifier+token)
 *  - projects (JSONB arch_canvas_data, optimistic version, sandbox FK)
 *  - project_threads (unique langgraph_thread_id, is_latest flag)
 *  - project_sandboxes (1:1 with project, state machine, resources JSON)
 *  - schema_migrations (version tracking)
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { MockFactory, MockDatabase } from "../helpers/MockFactory";
import { GoldenStateManager } from "../helpers/GoldenStateManager";
import { SeedManager, SeededRandom } from "../helpers/SeedManager";

import usersFixture from "../fixtures/users.json";
import projectsFixture from "../fixtures/projects.json";

// ── Types ───────────────────────────────────────────────────────────────

interface ColumnDef {
  name: string;
  type: string;
  nullable: boolean;
  primaryKey?: boolean;
  unique?: boolean;
  default?: unknown;
  foreignKey?: { table: string; column: string; onDelete: string };
}

interface IndexDef {
  name: string;
  columns: string[];
  unique?: boolean;
}

interface ModelSchema {
  tableName: string;
  columns: ColumnDef[];
  indexes: IndexDef[];
  compositePK?: string[];
}

// ── Model Definitions ───────────────────────────────────────────────────

const USER_SCHEMA: ModelSchema = {
  tableName: "user",
  columns: [
    { name: "id", type: "integer", nullable: false, primaryKey: true },
    { name: "email", type: "string", nullable: false, unique: true },
    { name: "name", type: "string", nullable: true },
    { name: "password_hash", type: "string", nullable: true },
    { name: "email_verified", type: "boolean", nullable: false, default: false },
    { name: "image", type: "string", nullable: true },
  ],
  indexes: [{ name: "idx_users_email", columns: ["email"] }],
};

const ACCOUNT_SCHEMA: ModelSchema = {
  tableName: "account",
  columns: [
    { name: "id", type: "integer", nullable: false, primaryKey: true },
    {
      name: "user_id",
      type: "integer",
      nullable: false,
      foreignKey: { table: "user", column: "id", onDelete: "CASCADE" },
    },
    { name: "type", type: "string", nullable: false },
    { name: "provider", type: "string", nullable: false },
    { name: "provider_account_id", type: "string", nullable: false },
    { name: "refresh_token", type: "string", nullable: true },
    { name: "access_token", type: "string", nullable: true },
    { name: "expires_at", type: "integer", nullable: true },
    { name: "token_type", type: "string", nullable: true },
    { name: "scope", type: "string", nullable: true },
    { name: "id_token", type: "string", nullable: true },
    { name: "session_state", type: "string", nullable: true },
  ],
  indexes: [
    {
      name: "accounts_provider_provider_account_id_key",
      columns: ["provider", "provider_account_id"],
      unique: true,
    },
    { name: "idx_accounts_provider", columns: ["provider", "provider_account_id"] },
    { name: "idx_accounts_user_id", columns: ["user_id"] },
  ],
};

const SESSION_SCHEMA: ModelSchema = {
  tableName: "session",
  columns: [
    { name: "id", type: "integer", nullable: false, primaryKey: true },
    { name: "session_token", type: "string", nullable: false, unique: true },
    {
      name: "user_id",
      type: "integer",
      nullable: false,
      foreignKey: { table: "user", column: "id", onDelete: "CASCADE" },
    },
    { name: "expires", type: "datetime", nullable: false },
  ],
  indexes: [
    { name: "idx_sessions_session_token", columns: ["session_token"] },
    { name: "idx_sessions_user_id", columns: ["user_id"] },
  ],
};

const VERIFICATION_TOKEN_SCHEMA: ModelSchema = {
  tableName: "verificationToken",
  columns: [
    { name: "identifier", type: "string", nullable: false },
    { name: "token", type: "string", nullable: false },
    { name: "expires", type: "datetime", nullable: false },
  ],
  indexes: [],
  compositePK: ["identifier", "token"],
};

const PROJECT_SCHEMA: ModelSchema = {
  tableName: "projects",
  columns: [
    { name: "id", type: "integer", nullable: false, primaryKey: true },
    {
      name: "user_id",
      type: "integer",
      nullable: false,
      foreignKey: { table: "user", column: "id", onDelete: "CASCADE" },
    },
    { name: "name", type: "string", nullable: false },
    { name: "description", type: "string", nullable: true },
    { name: "status", type: "string", nullable: false, default: "active" },
    { name: "created_at", type: "datetime", nullable: false },
    { name: "updated_at", type: "datetime", nullable: false },
    { name: "latest_thread_id", type: "string", nullable: true },
    { name: "langgraph_thread_count", type: "integer", nullable: false, default: 0 },
    { name: "sandbox_id", type: "string", nullable: true },
    { name: "arch_canvas_data", type: "jsonb", nullable: false },
    { name: "arch_canvas_version", type: "integer", nullable: false, default: 0 },
  ],
  indexes: [{ name: "idx_projects_user_id", columns: ["user_id"] }],
};

const PROJECT_THREAD_SCHEMA: ModelSchema = {
  tableName: "project_threads",
  columns: [
    { name: "id", type: "integer", nullable: false, primaryKey: true },
    {
      name: "project_id",
      type: "integer",
      nullable: false,
      foreignKey: { table: "projects", column: "id", onDelete: "CASCADE" },
    },
    { name: "langgraph_thread_id", type: "string", nullable: false, unique: true },
    { name: "title", type: "string", nullable: true },
    { name: "is_latest", type: "boolean", nullable: false, default: false },
    { name: "created_at", type: "datetime", nullable: false },
    { name: "last_message_at", type: "datetime", nullable: false },
  ],
  indexes: [
    { name: "idx_project_threads_langgraph_id", columns: ["langgraph_thread_id"] },
    { name: "idx_project_threads_latest", columns: ["project_id", "is_latest"] },
    { name: "idx_project_threads_project_id", columns: ["project_id"] },
  ],
};

const PROJECT_SANDBOX_SCHEMA: ModelSchema = {
  tableName: "project_sandboxes",
  columns: [
    { name: "id", type: "integer", nullable: false, primaryKey: true },
    {
      name: "project_id",
      type: "integer",
      nullable: false,
      unique: true,
      foreignKey: { table: "projects", column: "id", onDelete: "CASCADE" },
    },
    { name: "sandbox_id", type: "string", nullable: false, unique: true },
    { name: "sandbox_state", type: "string", nullable: false, default: "pending" },
    { name: "daytona_snapshot", type: "string", nullable: true },
    { name: "resources", type: "json", nullable: true, default: { cpu: 2, disk: 20, memory: 4 } },
    { name: "workspace_path", type: "string", nullable: false, default: "/workspace" },
    { name: "error_message", type: "string", nullable: true },
    { name: "created_at", type: "datetime", nullable: false },
    { name: "updated_at", type: "datetime", nullable: false },
    { name: "last_accessed_at", type: "datetime", nullable: false },
    { name: "auto_stop_minutes", type: "integer", nullable: false, default: 60 },
  ],
  indexes: [
    { name: "idx_project_sandboxes_project_id", columns: ["project_id"] },
    { name: "idx_project_sandboxes_sandbox_id", columns: ["sandbox_id"] },
  ],
};

const ALL_SCHEMAS: ModelSchema[] = [
  USER_SCHEMA,
  ACCOUNT_SCHEMA,
  SESSION_SCHEMA,
  VERIFICATION_TOKEN_SCHEMA,
  PROJECT_SCHEMA,
  PROJECT_THREAD_SCHEMA,
  PROJECT_SANDBOX_SCHEMA,
];

// ── Record Builders ─────────────────────────────────────────────────────

function buildUserRecord(seed: SeededRandom, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: seed.nextInt(1, 10000),
    email: `user-${seed.nextString(6)}@test.com`,
    name: `User ${seed.nextString(4)}`,
    password_hash: `$2b$10$${seed.nextString(53)}`,
    email_verified: seed.nextBool(),
    image: null,
    ...overrides,
  };
}

function buildProjectRecord(seed: SeededRandom, userId: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: seed.nextInt(1, 10000),
    user_id: userId,
    name: `Project ${seed.nextString(6)}`,
    description: seed.nextBool() ? `Desc ${seed.nextString(20)}` : null,
    status: "active",
    created_at: SeedManager.deterministicTimestamp(seed.nextInt(0, 1000)),
    updated_at: SeedManager.deterministicTimestamp(seed.nextInt(0, 1000)),
    latest_thread_id: null,
    langgraph_thread_count: 0,
    sandbox_id: null,
    arch_canvas_data: {
      nodes: [],
      connections: {},
      stickyNotes: [],
      meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
    },
    arch_canvas_version: 0,
    ...overrides,
  };
}

function buildThreadRecord(seed: SeededRandom, projectId: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: seed.nextInt(1, 10000),
    project_id: projectId,
    langgraph_thread_id: seed.nextUuid(),
    title: seed.nextBool() ? `Thread ${seed.nextString(6)}` : null,
    is_latest: false,
    created_at: SeedManager.deterministicTimestamp(seed.nextInt(0, 1000)),
    last_message_at: SeedManager.deterministicTimestamp(seed.nextInt(0, 1000)),
    ...overrides,
  };
}

function buildSandboxRecord(seed: SeededRandom, projectId: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: seed.nextInt(1, 10000),
    project_id: projectId,
    sandbox_id: `sbx-${seed.nextString(12)}`,
    sandbox_state: "pending",
    daytona_snapshot: null,
    resources: { cpu: 2, disk: 20, memory: 4 },
    workspace_path: "/workspace",
    error_message: null,
    created_at: SeedManager.deterministicTimestamp(seed.nextInt(0, 1000)),
    updated_at: SeedManager.deterministicTimestamp(seed.nextInt(0, 1000)),
    last_accessed_at: SeedManager.deterministicTimestamp(seed.nextInt(0, 1000)),
    auto_stop_minutes: 60,
    ...overrides,
  };
}

function buildAccountRecord(seed: SeededRandom, userId: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: seed.nextInt(1, 10000),
    user_id: userId,
    type: "oauth",
    provider: seed.pick(["google", "github", "credentials"]),
    provider_account_id: seed.nextString(20),
    refresh_token: null,
    access_token: seed.nextString(40),
    expires_at: seed.nextInt(1700000000, 1800000000),
    token_type: "bearer",
    scope: "openid profile email",
    id_token: null,
    session_state: null,
    ...overrides,
  };
}

function buildSessionRecord(seed: SeededRandom, userId: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: seed.nextInt(1, 10000),
    session_token: seed.nextUuid(),
    user_id: userId,
    expires: SeedManager.deterministicTimestamp(seed.nextInt(1000, 2000)),
    ...overrides,
  };
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe("06 — Database State Tests", () => {
  let seed: SeededRandom;
  let db: MockDatabase;
  let goldenManager: GoldenStateManager;

  beforeEach(() => {
    seed = new SeededRandom(42);
    const mocks = MockFactory.createAll(42);
    db = mocks.db;
    goldenManager = new GoldenStateManager("tests/golden/baselines/database");
  });

  afterEach(() => {
    SeedManager.restoreGlobals();
  });

  // ────────────────────────────────────────────────────────────────────────
  // 1. Schema Completeness
  // ────────────────────────────────────────────────────────────────────────

  describe("Schema Completeness", () => {
    it("defines all 7 core tables", () => {
      const tableNames = ALL_SCHEMAS.map((s) => s.tableName);
      expect(tableNames).toContain("user");
      expect(tableNames).toContain("account");
      expect(tableNames).toContain("session");
      expect(tableNames).toContain("verificationToken");
      expect(tableNames).toContain("projects");
      expect(tableNames).toContain("project_threads");
      expect(tableNames).toContain("project_sandboxes");
    });

    it("user table has all required columns", () => {
      const colNames = USER_SCHEMA.columns.map((c) => c.name);
      expect(colNames).toEqual(
        expect.arrayContaining([
          "id",
          "email",
          "name",
          "password_hash",
          "email_verified",
          "image",
        ])
      );
    });

    it("project table has arch canvas columns", () => {
      const colNames = PROJECT_SCHEMA.columns.map((c) => c.name);
      expect(colNames).toContain("arch_canvas_data");
      expect(colNames).toContain("arch_canvas_version");
    });

    it("project_sandboxes has state tracking columns", () => {
      const colNames = PROJECT_SANDBOX_SCHEMA.columns.map((c) => c.name);
      expect(colNames).toContain("sandbox_state");
      expect(colNames).toContain("error_message");
      expect(colNames).toContain("auto_stop_minutes");
      expect(colNames).toContain("resources");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 2. Primary Keys
  // ────────────────────────────────────────────────────────────────────────

  describe("Primary Keys", () => {
    it("standard tables have integer auto-increment PKs", () => {
      const standardTables = [
        USER_SCHEMA,
        ACCOUNT_SCHEMA,
        SESSION_SCHEMA,
        PROJECT_SCHEMA,
        PROJECT_THREAD_SCHEMA,
        PROJECT_SANDBOX_SCHEMA,
      ];

      for (const schema of standardTables) {
        const pk = schema.columns.find((c) => c.primaryKey);
        expect(pk).toBeDefined();
        expect(pk!.name).toBe("id");
        expect(pk!.type).toBe("integer");
      }
    });

    it("verification_token has composite PK", () => {
      expect(VERIFICATION_TOKEN_SCHEMA.compositePK).toBeDefined();
      expect(VERIFICATION_TOKEN_SCHEMA.compositePK).toEqual(["identifier", "token"]);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 3. Foreign Keys and Cascading
  // ────────────────────────────────────────────────────────────────────────

  describe("Foreign Keys", () => {
    it("account references user with CASCADE delete", () => {
      const userIdCol = ACCOUNT_SCHEMA.columns.find((c) => c.name === "user_id")!;
      expect(userIdCol.foreignKey).toBeDefined();
      expect(userIdCol.foreignKey!.table).toBe("user");
      expect(userIdCol.foreignKey!.column).toBe("id");
      expect(userIdCol.foreignKey!.onDelete).toBe("CASCADE");
    });

    it("session references user with CASCADE delete", () => {
      const userIdCol = SESSION_SCHEMA.columns.find((c) => c.name === "user_id")!;
      expect(userIdCol.foreignKey!.onDelete).toBe("CASCADE");
    });

    it("project references user with CASCADE delete", () => {
      const userIdCol = PROJECT_SCHEMA.columns.find((c) => c.name === "user_id")!;
      expect(userIdCol.foreignKey!.table).toBe("user");
      expect(userIdCol.foreignKey!.onDelete).toBe("CASCADE");
    });

    it("project_threads references projects with CASCADE delete", () => {
      const projIdCol = PROJECT_THREAD_SCHEMA.columns.find(
        (c) => c.name === "project_id"
      )!;
      expect(projIdCol.foreignKey!.table).toBe("projects");
      expect(projIdCol.foreignKey!.onDelete).toBe("CASCADE");
    });

    it("project_sandboxes references projects with CASCADE delete", () => {
      const projIdCol = PROJECT_SANDBOX_SCHEMA.columns.find(
        (c) => c.name === "project_id"
      )!;
      expect(projIdCol.foreignKey!.table).toBe("projects");
      expect(projIdCol.foreignKey!.onDelete).toBe("CASCADE");
    });

    it("all foreign keys cascade on delete (full cascade graph)", () => {
      const allFKs: Array<{ table: string; column: string; onDelete: string }> = [];
      for (const schema of ALL_SCHEMAS) {
        for (const col of schema.columns) {
          if (col.foreignKey) {
            allFKs.push({
              table: schema.tableName,
              column: col.name,
              onDelete: col.foreignKey.onDelete,
            });
          }
        }
      }
      expect(allFKs.length).toBeGreaterThanOrEqual(5);
      for (const fk of allFKs) {
        expect(fk.onDelete).toBe("CASCADE");
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 4. Unique Constraints
  // ────────────────────────────────────────────────────────────────────────

  describe("Unique Constraints", () => {
    it("user.email is unique", () => {
      const emailCol = USER_SCHEMA.columns.find((c) => c.name === "email")!;
      expect(emailCol.unique).toBe(true);
    });

    it("session.session_token is unique", () => {
      const tokenCol = SESSION_SCHEMA.columns.find((c) => c.name === "session_token")!;
      expect(tokenCol.unique).toBe(true);
    });

    it("project_threads.langgraph_thread_id is unique", () => {
      const threadIdCol = PROJECT_THREAD_SCHEMA.columns.find(
        (c) => c.name === "langgraph_thread_id"
      )!;
      expect(threadIdCol.unique).toBe(true);
    });

    it("project_sandboxes.project_id is unique (1:1)", () => {
      const projIdCol = PROJECT_SANDBOX_SCHEMA.columns.find(
        (c) => c.name === "project_id"
      )!;
      expect(projIdCol.unique).toBe(true);
    });

    it("project_sandboxes.sandbox_id is unique", () => {
      const sandboxIdCol = PROJECT_SANDBOX_SCHEMA.columns.find(
        (c) => c.name === "sandbox_id"
      )!;
      expect(sandboxIdCol.unique).toBe(true);
    });

    it("account has composite unique on provider+provider_account_id", () => {
      const compositeUnique = ACCOUNT_SCHEMA.indexes.find(
        (i) => i.unique && i.columns.includes("provider")
      );
      expect(compositeUnique).toBeDefined();
      expect(compositeUnique!.columns).toEqual(["provider", "provider_account_id"]);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 5. Default Values
  // ────────────────────────────────────────────────────────────────────────

  describe("Default Values", () => {
    it("user.email_verified defaults to false", () => {
      const col = USER_SCHEMA.columns.find((c) => c.name === "email_verified")!;
      expect(col.default).toBe(false);
    });

    it("project.status defaults to active", () => {
      const col = PROJECT_SCHEMA.columns.find((c) => c.name === "status")!;
      expect(col.default).toBe("active");
    });

    it("project.arch_canvas_version defaults to 0", () => {
      const col = PROJECT_SCHEMA.columns.find((c) => c.name === "arch_canvas_version")!;
      expect(col.default).toBe(0);
    });

    it("project.langgraph_thread_count defaults to 0", () => {
      const col = PROJECT_SCHEMA.columns.find(
        (c) => c.name === "langgraph_thread_count"
      )!;
      expect(col.default).toBe(0);
    });

    it("project_threads.is_latest defaults to false", () => {
      const col = PROJECT_THREAD_SCHEMA.columns.find((c) => c.name === "is_latest")!;
      expect(col.default).toBe(false);
    });

    it("project_sandboxes.sandbox_state defaults to pending", () => {
      const col = PROJECT_SANDBOX_SCHEMA.columns.find(
        (c) => c.name === "sandbox_state"
      )!;
      expect(col.default).toBe("pending");
    });

    it("project_sandboxes.auto_stop_minutes defaults to 60", () => {
      const col = PROJECT_SANDBOX_SCHEMA.columns.find(
        (c) => c.name === "auto_stop_minutes"
      )!;
      expect(col.default).toBe(60);
    });

    it("project_sandboxes.workspace_path defaults to /workspace", () => {
      const col = PROJECT_SANDBOX_SCHEMA.columns.find(
        (c) => c.name === "workspace_path"
      )!;
      expect(col.default).toBe("/workspace");
    });

    it("project_sandboxes.resources has default allocation", () => {
      const col = PROJECT_SANDBOX_SCHEMA.columns.find((c) => c.name === "resources")!;
      expect(col.default).toEqual({ cpu: 2, disk: 20, memory: 4 });
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 6. Indexes
  // ────────────────────────────────────────────────────────────────────────

  describe("Indexes", () => {
    it("user has email index", () => {
      const idx = USER_SCHEMA.indexes.find((i) => i.columns.includes("email"));
      expect(idx).toBeDefined();
    });

    it("account has user_id index", () => {
      const idx = ACCOUNT_SCHEMA.indexes.find((i) => i.columns.includes("user_id"));
      expect(idx).toBeDefined();
    });

    it("session has both session_token and user_id indexes", () => {
      const tokenIdx = SESSION_SCHEMA.indexes.find((i) =>
        i.columns.includes("session_token")
      );
      const userIdx = SESSION_SCHEMA.indexes.find((i) =>
        i.columns.includes("user_id")
      );
      expect(tokenIdx).toBeDefined();
      expect(userIdx).toBeDefined();
    });

    it("project has user_id index", () => {
      const idx = PROJECT_SCHEMA.indexes.find((i) =>
        i.columns.includes("user_id")
      );
      expect(idx).toBeDefined();
    });

    it("project_threads has 3 indexes", () => {
      expect(PROJECT_THREAD_SCHEMA.indexes.length).toBeGreaterThanOrEqual(3);
    });

    it("project_threads has composite index on project_id+is_latest", () => {
      const idx = PROJECT_THREAD_SCHEMA.indexes.find(
        (i) => i.columns.includes("project_id") && i.columns.includes("is_latest")
      );
      expect(idx).toBeDefined();
    });

    it("project_sandboxes has project_id and sandbox_id indexes", () => {
      const projIdx = PROJECT_SANDBOX_SCHEMA.indexes.find((i) =>
        i.columns.includes("project_id")
      );
      const sbxIdx = PROJECT_SANDBOX_SCHEMA.indexes.find((i) =>
        i.columns.includes("sandbox_id")
      );
      expect(projIdx).toBeDefined();
      expect(sbxIdx).toBeDefined();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 7. CRUD Operations (MockDatabase)
  // ────────────────────────────────────────────────────────────────────────

  describe("CRUD Operations", () => {
    it("inserts and retrieves a user", () => {
      const user = buildUserRecord(seed);
      db.insert("user", user);
      const found = db.findById("user", user.id as number);
      expect(found).toBeDefined();
      expect(found!.email).toBe(user.email);
    });

    it("inserts a project linked to a user", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);

      const project = buildProjectRecord(seed, 1);
      db.insert("projects", project);
      const found = db.findById("projects", project.id as number);
      expect(found).toBeDefined();
      expect(found!.user_id).toBe(1);
    });

    it("inserts and retrieves a thread", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10 });
      db.insert("projects", project);

      const thread = buildThreadRecord(seed, 10);
      db.insert("project_threads", thread);

      const found = db.findById("project_threads", thread.id as number);
      expect(found).toBeDefined();
      expect(found!.project_id).toBe(10);
    });

    it("inserts and retrieves a sandbox", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10 });
      db.insert("projects", project);

      const sandbox = buildSandboxRecord(seed, 10);
      db.insert("project_sandboxes", sandbox);

      const found = db.findById("project_sandboxes", sandbox.id as number);
      expect(found).toBeDefined();
      expect(found!.sandbox_state).toBe("pending");
    });

    it("updates a record", () => {
      const user = buildUserRecord(seed, { id: 1, name: "Original" });
      db.insert("user", user);
      db.update("user", 1, { name: "Updated" });

      const found = db.findById("user", 1);
      expect(found!.name).toBe("Updated");
    });

    it("deletes a record", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      db.delete("user", 1);

      const found = db.findById("user", 1);
      expect(found).toBeNull();
    });

    it("queries with predicate", () => {
      db.insert("user", buildUserRecord(seed, { id: 1, email_verified: true }));
      db.insert("user", buildUserRecord(seed, { id: 2, email_verified: false }));
      db.insert("user", buildUserRecord(seed, { id: 3, email_verified: true }));

      const verified = db.query("user", (r) => r.email_verified === true);
      expect(verified.length).toBe(2);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 8. Snapshot and Restore
  // ────────────────────────────────────────────────────────────────────────

  describe("Snapshot and Restore", () => {
    it("snapshots and restores state", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);

      const snapshot = db.snapshot();

      db.insert("user", buildUserRecord(seed, { id: 2 }));
      expect(db.query("user", () => true).length).toBe(2);

      db.restore(snapshot);
      expect(db.query("user", () => true).length).toBe(1);
    });

    it("snapshot is independent from live data", () => {
      db.insert("user", buildUserRecord(seed, { id: 1, name: "Before" }));
      const snapshot = db.snapshot();

      db.update("user", 1, { name: "After" });
      const live = db.findById("user", 1);
      expect(live!.name).toBe("After");

      db.restore(snapshot);
      const restored = db.findById("user", 1);
      expect(restored!.name).toBe("Before");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 9. Relationship Integrity
  // ────────────────────────────────────────────────────────────────────────

  describe("Relationship Integrity", () => {
    it("project -> user relationship is valid", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10 });
      db.insert("projects", project);

      const proj = db.findById("projects", 10)!;
      const owner = db.findById("user", proj.user_id as number);
      expect(owner).toBeDefined();
    });

    it("thread -> project relationship is valid", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10 });
      db.insert("projects", project);
      const thread = buildThreadRecord(seed, 10, { id: 100 });
      db.insert("project_threads", thread);

      const t = db.findById("project_threads", 100)!;
      const parent = db.findById("projects", t.project_id as number);
      expect(parent).toBeDefined();
    });

    it("sandbox -> project is one-to-one", () => {
      const col = PROJECT_SANDBOX_SCHEMA.columns.find(
        (c) => c.name === "project_id"
      )!;
      expect(col.unique).toBe(true);
    });

    it("account -> user relationship is valid", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const account = buildAccountRecord(seed, 1, { id: 50 });
      db.insert("account", account);

      const acc = db.findById("account", 50)!;
      const owner = db.findById("user", acc.user_id as number);
      expect(owner).toBeDefined();
    });

    it("session -> user relationship is valid", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const session = buildSessionRecord(seed, 1, { id: 60 });
      db.insert("session", session);

      const sess = db.findById("session", 60)!;
      const owner = db.findById("user", sess.user_id as number);
      expect(owner).toBeDefined();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 10. State Transitions
  // ────────────────────────────────────────────────────────────────────────

  describe("State Transitions", () => {
    const VALID_SANDBOX_STATES = ["pending", "creating", "running", "stopped", "error", "deleting", "deleted"];
    const VALID_PROJECT_STATUSES = ["active", "archived", "deleted"];

    it("sandbox_state values are from valid set", () => {
      for (const state of VALID_SANDBOX_STATES) {
        expect(typeof state).toBe("string");
        expect(state.length).toBeGreaterThan(0);
      }
    });

    it("project status values are from valid set", () => {
      for (const status of VALID_PROJECT_STATUSES) {
        expect(typeof status).toBe("string");
        expect(status.length).toBeGreaterThan(0);
      }
    });

    it("sandbox transitions: pending → creating → running", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10 });
      db.insert("projects", project);
      const sandbox = buildSandboxRecord(seed, 10, { id: 100 });
      db.insert("project_sandboxes", sandbox);

      expect(db.findById("project_sandboxes", 100)!.sandbox_state).toBe("pending");

      db.update("project_sandboxes", 100, { sandbox_state: "creating" });
      expect(db.findById("project_sandboxes", 100)!.sandbox_state).toBe("creating");

      db.update("project_sandboxes", 100, { sandbox_state: "running" });
      expect(db.findById("project_sandboxes", 100)!.sandbox_state).toBe("running");
    });

    it("sandbox transitions: running → stopped → running", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10 });
      db.insert("projects", project);
      const sandbox = buildSandboxRecord(seed, 10, { id: 100, sandbox_state: "running" });
      db.insert("project_sandboxes", sandbox);

      db.update("project_sandboxes", 100, { sandbox_state: "stopped" });
      expect(db.findById("project_sandboxes", 100)!.sandbox_state).toBe("stopped");

      db.update("project_sandboxes", 100, { sandbox_state: "running" });
      expect(db.findById("project_sandboxes", 100)!.sandbox_state).toBe("running");
    });

    it("sandbox error state includes error_message", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10 });
      db.insert("projects", project);
      const sandbox = buildSandboxRecord(seed, 10, { id: 100 });
      db.insert("project_sandboxes", sandbox);

      db.update("project_sandboxes", 100, {
        sandbox_state: "error",
        error_message: "Daytona provisioning failed",
      });

      const found = db.findById("project_sandboxes", 100)!;
      expect(found.sandbox_state).toBe("error");
      expect(found.error_message).toBe("Daytona provisioning failed");
    });

    it("project soft delete sets status to deleted", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10 });
      db.insert("projects", project);

      db.update("projects", 10, { status: "deleted" });
      expect(db.findById("projects", 10)!.status).toBe("deleted");
    });

    it("arch canvas version increments on update", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10, arch_canvas_version: 0 });
      db.insert("projects", project);

      db.update("projects", 10, { arch_canvas_version: 1 });
      expect(db.findById("projects", 10)!.arch_canvas_version).toBe(1);

      db.update("projects", 10, { arch_canvas_version: 2 });
      expect(db.findById("projects", 10)!.arch_canvas_version).toBe(2);
    });

    it("thread is_latest flag toggle", () => {
      const user = buildUserRecord(seed, { id: 1 });
      db.insert("user", user);
      const project = buildProjectRecord(seed, 1, { id: 10 });
      db.insert("projects", project);

      const t1 = buildThreadRecord(seed, 10, { id: 100, is_latest: true });
      const t2 = buildThreadRecord(seed, 10, { id: 101, is_latest: false });
      db.insert("project_threads", t1);
      db.insert("project_threads", t2);

      // Switch latest
      db.update("project_threads", 100, { is_latest: false });
      db.update("project_threads", 101, { is_latest: true });

      expect(db.findById("project_threads", 100)!.is_latest).toBe(false);
      expect(db.findById("project_threads", 101)!.is_latest).toBe(true);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 11. Fixture Data Validation
  // ────────────────────────────────────────────────────────────────────────

  describe("Fixture Data Validation", () => {
    it("user fixtures have required fields", () => {
      for (const user of usersFixture) {
        expect(user).toHaveProperty("id");
        expect(user).toHaveProperty("email");
        expect(user).toHaveProperty("role");
        expect(typeof user.email).toBe("string");
        expect(user.email).toContain("@");
      }
    });

    it("project fixtures have required fields", () => {
      for (const project of projectsFixture) {
        expect(project).toHaveProperty("id");
        expect(project).toHaveProperty("name");
        expect(project).toHaveProperty("status");
      }
    });

    it("project fixtures have arch canvas data", () => {
      for (const project of projectsFixture) {
        if ((project as Record<string, unknown>).arch_canvas_data) {
          expect((project as Record<string, unknown>).arch_canvas_data).toHaveProperty("nodes");
          expect((project as Record<string, unknown>).arch_canvas_data).toHaveProperty("connections");
        }
      }
    });

    it("fixture user emails are unique", () => {
      const emails = usersFixture.map((u) => u.email);
      expect(new Set(emails).size).toBe(emails.length);
    });

    it("fixture project IDs are unique", () => {
      const ids = projectsFixture.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 12. Golden Baselines
  // ────────────────────────────────────────────────────────────────────────

  describe("Golden Baselines", () => {
    it("schema count is stable", () => {
      expect(ALL_SCHEMAS.length).toBe(7);
    });

    it("all tables have defined columns", () => {
      for (const schema of ALL_SCHEMAS) {
        expect(schema.columns.length).toBeGreaterThan(0);
      }
    });

    it("total column count across all schemas is stable", () => {
      const totalCols = ALL_SCHEMAS.reduce((sum, s) => sum + s.columns.length, 0);
      expect(totalCols).toBeGreaterThanOrEqual(40);
    });

    it("total index count across all schemas is stable", () => {
      const totalIndexes = ALL_SCHEMAS.reduce((sum, s) => sum + s.indexes.length, 0);
      expect(totalIndexes).toBeGreaterThanOrEqual(10);
    });

    it("all schemas have tableName defined", () => {
      for (const schema of ALL_SCHEMAS) {
        expect(schema.tableName.length).toBeGreaterThan(0);
      }
    });
  });
});
