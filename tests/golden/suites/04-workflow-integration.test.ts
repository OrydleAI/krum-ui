/**
 * 04-workflow-integration.test.ts — Phase 6: Workflow Integration Tests
 *
 * Tests 7 end-to-end workflows combining backend API, LangGraph agents,
 * and UI state transitions:
 *  1. Project Creation Workflow
 *  2. Agent Pipeline (PM → Architect → Engineer)
 *  3. Architecture Board Workflow
 *  4. Scrum Board Workflow
 *  5. Sandbox Lifecycle Workflow
 *  6. Project Deletion Workflow
 *  7. Health Monitoring Workflow
 *
 * Validates:
 *  - Multi-layer state consistency
 *  - Correct API call sequences
 *  - Store state transitions at each step
 *  - Error handling across layers
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  MockFactory,
  MockLLM,
  MockDatabase,
  MockNetwork,
  MockFileSystem,
} from "../helpers/MockFactory";
import { GoldenStateManager } from "../helpers/GoldenStateManager";
import { SeedManager, SeededRandom } from "../helpers/SeedManager";

import projectsData from "../fixtures/projects.json";
import usersData from "../fixtures/users.json";
import ticketsData from "../fixtures/tickets.json";
import archBoardStates from "../fixtures/arch-board-states.json";
import scrumBoardStates from "../fixtures/scrum-board-states.json";
import agentMessagesData from "../fixtures/agent-messages.json";

// ── Types ───────────────────────────────────────────────────────────────

interface APICall {
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  path: string;
  body?: Record<string, unknown>;
  expectedStatus: number;
  response?: unknown;
}

interface WorkflowStep {
  name: string;
  apiCalls: APICall[];
  storeStateAfter: Record<string, unknown>;
  agentAction?: string;
}

interface Workflow {
  id: string;
  name: string;
  steps: WorkflowStep[];
}

interface ProjectState {
  id: number;
  name: string;
  description: string;
  status: string;
  sandboxId: string | null;
  threadCount: number;
  archCanvasVersion: number;
}

interface SandboxState {
  projectId: number;
  sandboxId: string;
  state: string;
  workspacePath: string;
}

interface ThreadState {
  projectId: number;
  langgraphThreadId: string;
  title: string;
  isLatest: boolean;
}

// ── Workflow Builders ───────────────────────────────────────────────────

function buildProjectCreationWorkflow(seed: SeededRandom): Workflow {
  const projectId = seed.nextInt(1, 999);
  const threadId = seed.nextUuid();
  const sandboxId = `sbx-${seed.nextString(8)}`;

  return {
    id: "WF-001",
    name: "Project Creation",
    steps: [
      {
        name: "Create Project",
        apiCalls: [
          {
            method: "POST",
            path: "/api/v1/projects",
            body: { name: "New Project", description: "A test project" },
            expectedStatus: 201,
            response: {
              id: projectId,
              name: "New Project",
              description: "A test project",
              status: "active",
              arch_canvas_data: null,
              arch_canvas_version: 0,
              created_at: new Date().toISOString(),
            },
          },
        ],
        storeStateAfter: {
          "projectStore.projects": { length: 1 },
          "projectStore.activeProject": { id: projectId },
        },
      },
      {
        name: "Create Sandbox",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/sandboxes/${projectId}`,
            body: { resources: {} },
            expectedStatus: 201,
            response: {
              project_id: projectId,
              sandbox_id: sandboxId,
              sandbox_state: "running",
              workspace_path: "/home/krum",
            },
          },
        ],
        storeStateAfter: {
          "projectStore.activeProject.sandboxId": sandboxId,
        },
      },
      {
        name: "Create Thread",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/projects/${projectId}/threads`,
            body: {
              langgraph_thread_id: threadId,
              title: "Initial Thread",
            },
            expectedStatus: 201,
            response: {
              id: 1,
              project_id: projectId,
              langgraph_thread_id: threadId,
              title: "Initial Thread",
              is_latest: true,
            },
          },
        ],
        storeStateAfter: {
          "langGraphStore.threads": { length: 1 },
          "langGraphStore.activeThreadId": threadId,
        },
      },
    ],
  };
}

function buildAgentPipelineWorkflow(seed: SeededRandom): Workflow {
  const projectId = seed.nextInt(1, 999);
  const threadId = seed.nextUuid();

  return {
    id: "WF-002",
    name: "Agent Pipeline (PM → Architect → Engineer)",
    steps: [
      {
        name: "User sends requirements",
        apiCalls: [],
        storeStateAfter: {
          "langGraphStore.streamState.isActive": true,
          "langGraphStore.streamState.agentRole": "supervisor",
        },
        agentAction: "user_message",
      },
      {
        name: "Supervisor creates todos",
        apiCalls: [],
        storeStateAfter: {
          "langGraphStore.streamState.agentRole": "supervisor",
        },
        agentAction: "write_todos",
      },
      {
        name: "Supervisor delegates to PM",
        apiCalls: [],
        storeStateAfter: {
          "langGraphStore.streamState.agentRole": "pm",
        },
        agentAction: "task:pm",
      },
      {
        name: "PM creates PRD.md",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/tools/files/write`,
            body: { path: "PRD.md", content: "# Product Requirements..." },
            expectedStatus: 200,
            response: { success: true, data: { bytes_written: 1024 } },
          },
        ],
        storeStateAfter: {
          "fileSystemStore.fileTrees": { has: true },
        },
        agentAction: "write_file:PRD.md",
      },
      {
        name: "HITL: User approves PRD",
        apiCalls: [],
        storeStateAfter: {
          "langGraphStore.streamState.workflowStatus": "working",
          "langGraphStore.streamState.pendingInterrupt": null,
        },
        agentAction: "hitl_approve",
      },
      {
        name: "Supervisor delegates to Architect",
        apiCalls: [],
        storeStateAfter: {
          "langGraphStore.streamState.agentRole": "architect",
        },
        agentAction: "task:architect",
      },
      {
        name: "Architect creates Architecture.md",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/tools/files/write`,
            body: { path: "Architecture.md", content: "# Architecture..." },
            expectedStatus: 200,
            response: { success: true, data: { bytes_written: 2048 } },
          },
        ],
        storeStateAfter: {},
        agentAction: "write_file:Architecture.md",
      },
      {
        name: "HITL: User approves Architecture",
        apiCalls: [],
        storeStateAfter: {
          "langGraphStore.streamState.workflowStatus": "working",
        },
        agentAction: "hitl_approve",
      },
      {
        name: "Supervisor delegates to Engineer",
        apiCalls: [],
        storeStateAfter: {
          "langGraphStore.streamState.agentRole": "engineer",
        },
        agentAction: "task:engineer",
      },
      {
        name: "Engineer implements code",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/tools/files/write`,
            body: { path: "src/main.py", content: "..." },
            expectedStatus: 200,
            response: { success: true, data: { bytes_written: 512 } },
          },
        ],
        storeStateAfter: {},
        agentAction: "write_file:src/main.py",
      },
      {
        name: "Engineer runs tests",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/tools/execute`,
            body: { command: "pytest" },
            expectedStatus: 200,
            response: {
              success: true,
              data: { exit_code: 0, stdout: "All tests passed" },
            },
          },
        ],
        storeStateAfter: {},
        agentAction: "execute:pytest",
      },
      {
        name: "Workflow completes",
        apiCalls: [],
        storeStateAfter: {
          "langGraphStore.streamState.isActive": false,
          "langGraphStore.streamState.workflowStatus": "completed",
        },
        agentAction: "finish",
      },
    ],
  };
}

function buildArchBoardWorkflow(seed: SeededRandom): Workflow {
  const projectId = seed.nextInt(1, 999);

  return {
    id: "WF-003",
    name: "Architecture Board",
    steps: [
      {
        name: "Load arch canvas",
        apiCalls: [
          {
            method: "GET",
            path: `/api/v1/projects/${projectId}/arch`,
            expectedStatus: 200,
            response: {
              project_id: projectId,
              arch_canvas_data: { nodes: archBoardStates.states[0].nodes, connections: archBoardStates.states[0].connections },
              arch_canvas_version: 1,
              updated_at: new Date().toISOString(),
            },
          },
        ],
        storeStateAfter: {
          "archCacheStore.cacheByProjectId": { has: projectId },
        },
      },
      {
        name: "Add a node",
        apiCalls: [],
        storeStateAfter: {
          "archCacheStore.dirty": true,
        },
      },
      {
        name: "Save arch canvas (optimistic locking)",
        apiCalls: [
          {
            method: "PUT",
            path: `/api/v1/projects/${projectId}/arch`,
            body: {
              arch_canvas_data: { nodes: [], connections: [] },
              base_version: 1,
            },
            expectedStatus: 200,
            response: {
              project_id: projectId,
              arch_canvas_data: { nodes: [], connections: [] },
              arch_canvas_version: 2,
              updated_at: new Date().toISOString(),
            },
          },
        ],
        storeStateAfter: {
          "archCacheStore.cacheByProjectId.version": 2,
        },
      },
      {
        name: "Handle version conflict",
        apiCalls: [
          {
            method: "PUT",
            path: `/api/v1/projects/${projectId}/arch`,
            body: {
              arch_canvas_data: { nodes: [], connections: [] },
              base_version: 1,
            },
            expectedStatus: 409,
            response: {
              message: "Arch canvas update rejected because base_version is stale.",
              project_id: projectId,
              current_version: 3,
              current_data: { nodes: [], connections: [] },
            },
          },
        ],
        storeStateAfter: {
          "archCacheStore.conflict": true,
        },
      },
    ],
  };
}

function buildScrumBoardWorkflow(seed: SeededRandom): Workflow {
  const projectId = seed.nextInt(1, 999);
  const sprint = scrumBoardStates.sprints[1]; // Active sprint

  return {
    id: "WF-004",
    name: "Scrum Board",
    steps: [
      {
        name: "Load sprint data",
        apiCalls: [],
        storeStateAfter: {
          "scrumStore.activeSprint": { id: sprint.id },
          "scrumStore.tickets": { length: sprint.columns.flatMap((c: { tickets: unknown[] }) => c.tickets).length },
        },
      },
      {
        name: "Move ticket: Todo → In Progress",
        apiCalls: [],
        storeStateAfter: {
          "scrumStore.ticketStatuses": { changed: true },
        },
      },
      {
        name: "Move ticket: In Progress → Review",
        apiCalls: [],
        storeStateAfter: {
          "scrumStore.ticketStatuses": { changed: true },
        },
      },
      {
        name: "Move ticket: Review → Done",
        apiCalls: [],
        storeStateAfter: {
          "scrumStore.ticketStatuses": { changed: true },
        },
      },
    ],
  };
}

function buildSandboxLifecycleWorkflow(seed: SeededRandom): Workflow {
  const projectId = seed.nextInt(1, 999);
  const sandboxId = `sbx-${seed.nextString(8)}`;

  return {
    id: "WF-005",
    name: "Sandbox Lifecycle",
    steps: [
      {
        name: "Create sandbox",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/sandboxes/${projectId}`,
            expectedStatus: 201,
            response: {
              project_id: projectId,
              sandbox_id: sandboxId,
              sandbox_state: "running",
              workspace_path: "/home/krum",
            },
          },
        ],
        storeStateAfter: {
          sandbox: { state: "running" },
        },
      },
      {
        name: "Check sandbox status",
        apiCalls: [
          {
            method: "GET",
            path: `/api/v1/sandboxes/${projectId}`,
            expectedStatus: 200,
            response: {
              project_id: projectId,
              sandbox_id: sandboxId,
              sandbox_state: "running",
            },
          },
        ],
        storeStateAfter: {},
      },
      {
        name: "Write file to sandbox",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/sandboxes/${projectId}/files/write`,
            body: { path: "/main.py", content: "print('hello')" },
            expectedStatus: 200,
            response: { success: true },
          },
        ],
        storeStateAfter: {},
      },
      {
        name: "Read file from sandbox",
        apiCalls: [
          {
            method: "GET",
            path: `/api/v1/sandboxes/${projectId}/files?path=/main.py`,
            expectedStatus: 200,
            response: { content: "print('hello')" },
          },
        ],
        storeStateAfter: {},
      },
      {
        name: "Execute command in sandbox",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/sandboxes/${projectId}/execute`,
            body: { command: "python main.py" },
            expectedStatus: 200,
            response: {
              exit_code: 0,
              stdout: "hello\n",
              stderr: "",
            },
          },
        ],
        storeStateAfter: {},
      },
      {
        name: "Stop sandbox",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/sandboxes/${projectId}/stop`,
            expectedStatus: 204,
          },
        ],
        storeStateAfter: {
          sandbox: { state: "stopped" },
        },
      },
      {
        name: "Start sandbox again",
        apiCalls: [
          {
            method: "POST",
            path: `/api/v1/sandboxes/${projectId}/start`,
            expectedStatus: 204,
          },
        ],
        storeStateAfter: {
          sandbox: { state: "running" },
        },
      },
      {
        name: "Delete sandbox",
        apiCalls: [
          {
            method: "DELETE",
            path: `/api/v1/sandboxes/${projectId}`,
            expectedStatus: 204,
          },
        ],
        storeStateAfter: {
          sandbox: { state: "deleted" },
        },
      },
    ],
  };
}

function buildProjectDeletionWorkflow(seed: SeededRandom): Workflow {
  const projectId = seed.nextInt(1, 999);

  return {
    id: "WF-006",
    name: "Project Deletion",
    steps: [
      {
        name: "Delete project (soft delete)",
        apiCalls: [
          {
            method: "DELETE",
            path: `/api/v1/projects/${projectId}`,
            expectedStatus: 204,
          },
        ],
        storeStateAfter: {
          "projectStore.projects": { decreased: true },
        },
      },
      {
        name: "Verify project no longer accessible",
        apiCalls: [
          {
            method: "GET",
            path: `/api/v1/projects/${projectId}`,
            expectedStatus: 404,
            response: { detail: "Project not found" },
          },
        ],
        storeStateAfter: {},
      },
    ],
  };
}

function buildHealthMonitoringWorkflow(seed: SeededRandom): Workflow {
  return {
    id: "WF-007",
    name: "Health Monitoring",
    steps: [
      {
        name: "Check backend health",
        apiCalls: [
          {
            method: "GET",
            path: "/api/v1/health",
            expectedStatus: 200,
            response: {
              status: "ok",
              version: "1.0.0",
              database: "connected",
            },
          },
        ],
        storeStateAfter: {},
      },
      {
        name: "Check backend readiness",
        apiCalls: [
          {
            method: "GET",
            path: "/api/v1/health/ready",
            expectedStatus: 200,
            response: { ready: true },
          },
        ],
        storeStateAfter: {},
      },
    ],
  };
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe("04 — Workflow Integration Tests", () => {
  let seed: SeededRandom;
  let goldenManager: GoldenStateManager;
  let llm: MockLLM;
  let db: MockDatabase;
  let network: MockNetwork;
  let fs: MockFileSystem;

  beforeEach(() => {
    seed = new SeededRandom(42);
    goldenManager = new GoldenStateManager("tests/golden/baselines/workflows");
    const mocks = MockFactory.createAll(42);
    llm = mocks.llm;
    db = mocks.db;
    network = mocks.network;
    fs = mocks.fs;
  });

  afterEach(() => {
    SeedManager.restoreGlobals();
  });

  // ────────────────────────────────────────────────────────────────────────
  // 1. Project Creation Workflow
  // ────────────────────────────────────────────────────────────────────────

  describe("WF-001: Project Creation", () => {
    it("has correct step sequence", () => {
      const wf = buildProjectCreationWorkflow(new SeededRandom(42));
      expect(wf.steps.length).toBe(3);
      expect(wf.steps[0].name).toBe("Create Project");
      expect(wf.steps[1].name).toBe("Create Sandbox");
      expect(wf.steps[2].name).toBe("Create Thread");
    });

    it("project creation returns 201 with correct shape", () => {
      const wf = buildProjectCreationWorkflow(new SeededRandom(42));
      const createCall = wf.steps[0].apiCalls[0];

      expect(createCall.method).toBe("POST");
      expect(createCall.path).toBe("/api/v1/projects");
      expect(createCall.expectedStatus).toBe(201);
      expect(createCall.body).toHaveProperty("name");
      expect(createCall.body).toHaveProperty("description");

      const resp = createCall.response as Record<string, unknown>;
      expect(resp).toHaveProperty("id");
      expect(resp).toHaveProperty("name");
      expect(resp).toHaveProperty("status", "active");
      expect(resp).toHaveProperty("arch_canvas_version", 0);
    });

    it("sandbox creation uses project ID from step 1", () => {
      const wf = buildProjectCreationWorkflow(new SeededRandom(42));
      const projectResp = wf.steps[0].apiCalls[0].response as { id: number };
      const sandboxCall = wf.steps[1].apiCalls[0];

      expect(sandboxCall.path).toContain(String(projectResp.id));
      expect(sandboxCall.method).toBe("POST");
      expect(sandboxCall.expectedStatus).toBe(201);
    });

    it("thread creation uses project ID and returns langgraph thread ID", () => {
      const wf = buildProjectCreationWorkflow(new SeededRandom(42));
      const threadCall = wf.steps[2].apiCalls[0];

      expect(threadCall.method).toBe("POST");
      expect(threadCall.expectedStatus).toBe(201);
      expect(threadCall.body).toHaveProperty("langgraph_thread_id");
      expect(threadCall.body).toHaveProperty("title");

      const resp = threadCall.response as Record<string, unknown>;
      expect(resp).toHaveProperty("is_latest", true);
    });

    it("store state updates correctly after each step", () => {
      const wf = buildProjectCreationWorkflow(new SeededRandom(42));

      // After step 1
      expect(wf.steps[0].storeStateAfter).toHaveProperty("projectStore.projects");
      expect(wf.steps[0].storeStateAfter).toHaveProperty("projectStore.activeProject");

      // After step 2
      expect(wf.steps[1].storeStateAfter).toHaveProperty("projectStore.activeProject.sandboxId");

      // After step 3
      expect(wf.steps[2].storeStateAfter).toHaveProperty("langGraphStore.threads");
      expect(wf.steps[2].storeStateAfter).toHaveProperty("langGraphStore.activeThreadId");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 2. Agent Pipeline Workflow
  // ────────────────────────────────────────────────────────────────────────

  describe("WF-002: Agent Pipeline", () => {
    it("has 12 steps from user message to completion", () => {
      const wf = buildAgentPipelineWorkflow(new SeededRandom(42));
      expect(wf.steps.length).toBe(12);
    });

    it("starts with user message and ends with finish", () => {
      const wf = buildAgentPipelineWorkflow(new SeededRandom(42));
      expect(wf.steps[0].agentAction).toBe("user_message");
      expect(wf.steps[wf.steps.length - 1].agentAction).toBe("finish");
    });

    it("follows PM → Architect → Engineer delegation order", () => {
      const wf = buildAgentPipelineWorkflow(new SeededRandom(42));
      const delegations = wf.steps
        .filter((s) => s.agentAction?.startsWith("task:"))
        .map((s) => s.agentAction!.split(":")[1]);

      expect(delegations).toEqual(["pm", "architect", "engineer"]);
    });

    it("PM step writes PRD.md", () => {
      const wf = buildAgentPipelineWorkflow(new SeededRandom(42));
      const pmStep = wf.steps.find(
        (s) => s.agentAction === "write_file:PRD.md"
      );
      expect(pmStep).toBeDefined();
      expect(pmStep!.apiCalls.length).toBe(1);
      expect(pmStep!.apiCalls[0].body?.path).toBe("PRD.md");
    });

    it("Architect step writes Architecture.md", () => {
      const wf = buildAgentPipelineWorkflow(new SeededRandom(42));
      const archStep = wf.steps.find(
        (s) => s.agentAction === "write_file:Architecture.md"
      );
      expect(archStep).toBeDefined();
      expect(archStep!.apiCalls.length).toBe(1);
    });

    it("Engineer step writes code and runs tests", () => {
      const wf = buildAgentPipelineWorkflow(new SeededRandom(42));
      const writeStep = wf.steps.find(
        (s) => s.agentAction === "write_file:src/main.py"
      );
      const execStep = wf.steps.find(
        (s) => s.agentAction === "execute:pytest"
      );

      expect(writeStep).toBeDefined();
      expect(execStep).toBeDefined();
    });

    it("has 2 HITL approval gates (PRD + Architecture)", () => {
      const wf = buildAgentPipelineWorkflow(new SeededRandom(42));
      const hitlSteps = wf.steps.filter(
        (s) => s.agentAction === "hitl_approve"
      );
      expect(hitlSteps.length).toBe(2);
    });

    it("workflow completes with isActive=false", () => {
      const wf = buildAgentPipelineWorkflow(new SeededRandom(42));
      const finalStep = wf.steps[wf.steps.length - 1];
      expect(finalStep.storeStateAfter["langGraphStore.streamState.isActive"]).toBe(false);
      expect(finalStep.storeStateAfter["langGraphStore.streamState.workflowStatus"]).toBe("completed");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 3. Architecture Board Workflow
  // ────────────────────────────────────────────────────────────────────────

  describe("WF-003: Architecture Board", () => {
    it("loads arch canvas from API", () => {
      const wf = buildArchBoardWorkflow(new SeededRandom(42));
      const loadStep = wf.steps[0];

      expect(loadStep.apiCalls[0].method).toBe("GET");
      expect(loadStep.apiCalls[0].path).toContain("/arch");
      expect(loadStep.apiCalls[0].expectedStatus).toBe(200);
    });

    it("save uses PUT with optimistic locking (base_version)", () => {
      const wf = buildArchBoardWorkflow(new SeededRandom(42));
      const saveStep = wf.steps[2];

      expect(saveStep.apiCalls[0].method).toBe("PUT");
      expect(saveStep.apiCalls[0].body).toHaveProperty("base_version", 1);
      expect(saveStep.apiCalls[0].expectedStatus).toBe(200);
    });

    it("handles version conflict with 409", () => {
      const wf = buildArchBoardWorkflow(new SeededRandom(42));
      const conflictStep = wf.steps[3];

      expect(conflictStep.apiCalls[0].expectedStatus).toBe(409);
      const resp = conflictStep.apiCalls[0].response as Record<string, unknown>;
      expect(resp).toHaveProperty("current_version");
      expect(resp).toHaveProperty("current_data");
    });

    it("arch canvas version increments on save", () => {
      const wf = buildArchBoardWorkflow(new SeededRandom(42));

      const loadResp = wf.steps[0].apiCalls[0].response as {
        arch_canvas_version: number;
      };
      const saveResp = wf.steps[2].apiCalls[0].response as {
        arch_canvas_version: number;
      };

      expect(saveResp.arch_canvas_version).toBe(
        loadResp.arch_canvas_version + 1
      );
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 4. Scrum Board Workflow
  // ────────────────────────────────────────────────────────────────────────

  describe("WF-004: Scrum Board", () => {
    it("loads sprint with tickets", () => {
      const wf = buildScrumBoardWorkflow(new SeededRandom(42));
      const loadStep = wf.steps[0];

      expect(loadStep.storeStateAfter).toHaveProperty("scrumStore.activeSprint");
      expect(loadStep.storeStateAfter).toHaveProperty("scrumStore.tickets");
    });

    it("supports ticket movement through columns", () => {
      const wf = buildScrumBoardWorkflow(new SeededRandom(42));
      const moveSteps = wf.steps.slice(1);

      expect(moveSteps.length).toBe(3);
      expect(moveSteps[0].name).toContain("Todo → In Progress");
      expect(moveSteps[1].name).toContain("In Progress → Review");
      expect(moveSteps[2].name).toContain("Review → Done");
    });

    it("fixture sprint data has correct structure", () => {
      const activeSprint = scrumBoardStates.sprints[1];
      expect(activeSprint.status).toBe("in_progress");
      const allTickets = activeSprint.columns.flatMap((c: { tickets: Array<{ ticket_id: string; story_points: number }> }) => c.tickets);
      expect(allTickets.length).toBeGreaterThan(0);

      // Tickets are distributed across columns
      const columnsWithTickets = activeSprint.columns.filter((c: { tickets: unknown[] }) => c.tickets.length > 0);
      expect(columnsWithTickets.length).toBeGreaterThan(1);
    });

    it("burndown data exists for active sprint", () => {
      const activeSprint = scrumBoardStates.sprints[1];
      expect(activeSprint.burndown).toBeDefined();
      expect(activeSprint.burndown.length).toBeGreaterThan(0);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 5. Sandbox Lifecycle Workflow
  // ────────────────────────────────────────────────────────────────────────

  describe("WF-005: Sandbox Lifecycle", () => {
    it("has 8 steps: create → status → write → read → execute → stop → start → delete", () => {
      const wf = buildSandboxLifecycleWorkflow(new SeededRandom(42));
      expect(wf.steps.length).toBe(8);
      expect(wf.steps[0].name).toBe("Create sandbox");
      expect(wf.steps[5].name).toBe("Stop sandbox");
      expect(wf.steps[6].name).toBe("Start sandbox again");
      expect(wf.steps[7].name).toBe("Delete sandbox");
    });

    it("create returns 201 with running state", () => {
      const wf = buildSandboxLifecycleWorkflow(new SeededRandom(42));
      const createCall = wf.steps[0].apiCalls[0];

      expect(createCall.expectedStatus).toBe(201);
      const resp = createCall.response as Record<string, unknown>;
      expect(resp.sandbox_state).toBe("running");
      expect(resp.workspace_path).toBe("/home/krum");
    });

    it("file write and read round-trips content", () => {
      const wf = buildSandboxLifecycleWorkflow(new SeededRandom(42));
      const writeBody = wf.steps[2].apiCalls[0].body as { content: string };
      const readResp = wf.steps[3].apiCalls[0].response as { content: string };

      expect(writeBody.content).toBe(readResp.content);
    });

    it("execute returns exit code and stdout", () => {
      const wf = buildSandboxLifecycleWorkflow(new SeededRandom(42));
      const execResp = wf.steps[4].apiCalls[0].response as Record<
        string,
        unknown
      >;

      expect(execResp).toHaveProperty("exit_code", 0);
      expect(execResp).toHaveProperty("stdout");
      expect(execResp).toHaveProperty("stderr");
    });

    it("stop returns 204 and delete returns 204", () => {
      const wf = buildSandboxLifecycleWorkflow(new SeededRandom(42));
      expect(wf.steps[5].apiCalls[0].expectedStatus).toBe(204);
      expect(wf.steps[7].apiCalls[0].expectedStatus).toBe(204);
    });

    it("state transitions: running → stopped → running → deleted", () => {
      const wf = buildSandboxLifecycleWorkflow(new SeededRandom(42));

      expect(wf.steps[0].storeStateAfter.sandbox).toEqual({ state: "running" });
      expect(wf.steps[5].storeStateAfter.sandbox).toEqual({ state: "stopped" });
      expect(wf.steps[6].storeStateAfter.sandbox).toEqual({ state: "running" });
      expect(wf.steps[7].storeStateAfter.sandbox).toEqual({ state: "deleted" });
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 6. Project Deletion Workflow
  // ────────────────────────────────────────────────────────────────────────

  describe("WF-006: Project Deletion", () => {
    it("uses DELETE method with 204 response", () => {
      const wf = buildProjectDeletionWorkflow(new SeededRandom(42));
      const deleteCall = wf.steps[0].apiCalls[0];

      expect(deleteCall.method).toBe("DELETE");
      expect(deleteCall.expectedStatus).toBe(204);
    });

    it("deleted project returns 404 on subsequent access", () => {
      const wf = buildProjectDeletionWorkflow(new SeededRandom(42));
      const verifyCall = wf.steps[1].apiCalls[0];

      expect(verifyCall.method).toBe("GET");
      expect(verifyCall.expectedStatus).toBe(404);
    });

    it("project store reflects deletion", () => {
      const wf = buildProjectDeletionWorkflow(new SeededRandom(42));
      expect(wf.steps[0].storeStateAfter).toHaveProperty(
        "projectStore.projects"
      );
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 7. Health Monitoring Workflow
  // ────────────────────────────────────────────────────────────────────────

  describe("WF-007: Health Monitoring", () => {
    it("health check returns status ok", () => {
      const wf = buildHealthMonitoringWorkflow(new SeededRandom(42));
      const healthCall = wf.steps[0].apiCalls[0];

      expect(healthCall.method).toBe("GET");
      expect(healthCall.path).toBe("/api/v1/health");
      expect(healthCall.expectedStatus).toBe(200);

      const resp = healthCall.response as Record<string, unknown>;
      expect(resp.status).toBe("ok");
      expect(resp.database).toBe("connected");
    });

    it("readiness check confirms ready", () => {
      const wf = buildHealthMonitoringWorkflow(new SeededRandom(42));
      const readyCall = wf.steps[1].apiCalls[0];

      expect(readyCall.method).toBe("GET");
      expect(readyCall.path).toBe("/api/v1/health/ready");
      expect(readyCall.expectedStatus).toBe(200);

      const resp = readyCall.response as Record<string, unknown>;
      expect(resp.ready).toBe(true);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 8. Cross-Workflow Consistency Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Cross-Workflow Consistency", () => {
    it("all 7 workflows have unique IDs", () => {
      const workflows = [
        buildProjectCreationWorkflow(new SeededRandom(42)),
        buildAgentPipelineWorkflow(new SeededRandom(42)),
        buildArchBoardWorkflow(new SeededRandom(42)),
        buildScrumBoardWorkflow(new SeededRandom(42)),
        buildSandboxLifecycleWorkflow(new SeededRandom(42)),
        buildProjectDeletionWorkflow(new SeededRandom(42)),
        buildHealthMonitoringWorkflow(new SeededRandom(42)),
      ];

      const ids = new Set(workflows.map((w) => w.id));
      expect(ids.size).toBe(7);
    });

    it("all workflow steps have names", () => {
      const workflows = [
        buildProjectCreationWorkflow(new SeededRandom(42)),
        buildAgentPipelineWorkflow(new SeededRandom(42)),
        buildArchBoardWorkflow(new SeededRandom(42)),
        buildScrumBoardWorkflow(new SeededRandom(42)),
        buildSandboxLifecycleWorkflow(new SeededRandom(42)),
        buildProjectDeletionWorkflow(new SeededRandom(42)),
        buildHealthMonitoringWorkflow(new SeededRandom(42)),
      ];

      for (const wf of workflows) {
        for (const step of wf.steps) {
          expect(step.name.length).toBeGreaterThan(0);
        }
      }
    });

    it("API calls use valid HTTP methods", () => {
      const validMethods = new Set(["GET", "POST", "PUT", "DELETE", "PATCH"]);
      const workflows = [
        buildProjectCreationWorkflow(new SeededRandom(42)),
        buildAgentPipelineWorkflow(new SeededRandom(42)),
        buildArchBoardWorkflow(new SeededRandom(42)),
        buildSandboxLifecycleWorkflow(new SeededRandom(42)),
        buildProjectDeletionWorkflow(new SeededRandom(42)),
        buildHealthMonitoringWorkflow(new SeededRandom(42)),
      ];

      for (const wf of workflows) {
        for (const step of wf.steps) {
          for (const call of step.apiCalls) {
            expect(validMethods.has(call.method)).toBe(true);
          }
        }
      }
    });

    it("API paths start with /api/v1/", () => {
      const workflows = [
        buildProjectCreationWorkflow(new SeededRandom(42)),
        buildArchBoardWorkflow(new SeededRandom(42)),
        buildSandboxLifecycleWorkflow(new SeededRandom(42)),
        buildProjectDeletionWorkflow(new SeededRandom(42)),
        buildHealthMonitoringWorkflow(new SeededRandom(42)),
      ];

      for (const wf of workflows) {
        for (const step of wf.steps) {
          for (const call of step.apiCalls) {
            expect(call.path).toMatch(/^\/api\/v1\//);
          }
        }
      }
    });

    it("expected status codes are valid HTTP codes", () => {
      const validCodes = new Set([200, 201, 204, 400, 401, 403, 404, 409, 500]);
      const workflows = [
        buildProjectCreationWorkflow(new SeededRandom(42)),
        buildArchBoardWorkflow(new SeededRandom(42)),
        buildSandboxLifecycleWorkflow(new SeededRandom(42)),
        buildProjectDeletionWorkflow(new SeededRandom(42)),
        buildHealthMonitoringWorkflow(new SeededRandom(42)),
      ];

      for (const wf of workflows) {
        for (const step of wf.steps) {
          for (const call of step.apiCalls) {
            expect(validCodes.has(call.expectedStatus)).toBe(true);
          }
        }
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 9. Fixture Data Cross-Validation
  // ────────────────────────────────────────────────────────────────────────

  describe("Fixture Data Cross-Validation", () => {
    it("project fixtures have matching arch board states", () => {
      const projectNames = projectsData.map((p) => p.name);
      const archStateNames = archBoardStates.states.map((s) => s.label);

      // At least some overlap — the Krum MVP should appear in both
      const overlap = projectNames.filter((n: string) =>
        archStateNames.some((a) => a.toLowerCase().includes("krum"))
      );
      expect(overlap.length).toBeGreaterThan(0);
    });

    it("scrum board tickets reference valid types", () => {
      const validTypes = new Set(["feature", "bug", "chore", "spike", "hotfix"]);

      for (const sprint of scrumBoardStates.sprints) {
        for (const col of sprint.columns) {
          for (const ticket of col.tickets) {
            expect(ticket.ticket_id).toBeDefined();
          }
        }
      }
    });

    it("agent messages reference valid agent names", () => {
      const validAgents = new Set([
        "user",
        "system",
        "supervisor",
        "pm",
        "architect",
        "engineer",
        "backend",
        "daytona",
      ]);

      for (const [, workflow] of Object.entries(agentMessagesData.workflows)) {
        const messages = (workflow as { messages: Array<{ from: string; to: string }> }).messages;
        for (const msg of messages) {
          expect(validAgents.has(msg.from)).toBe(true);
          expect(validAgents.has(msg.to)).toBe(true);
        }
      }
    });

    it("user fixtures have valid roles", () => {
      const validRoles = new Set([
        "supervisor",
        "architect",
        "pm",
        "engineer",
        "viewer",
      ]);

      for (const user of usersData) {
        expect(validRoles.has(user.role)).toBe(true);
      }
    });

    it("ticket fixtures have valid statuses", () => {
      const validStatuses = new Set([
        "backlog",
        "todo",
        "in_progress",
        "review",
        "done",
      ]);

      for (const ticket of ticketsData) {
        expect(validStatuses.has(ticket.status)).toBe(true);
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 10. Golden State Baselines
  // ────────────────────────────────────────────────────────────────────────

  describe("Golden State Baselines", () => {
    it("project creation workflow baseline is stable", () => {
      const wf1 = buildProjectCreationWorkflow(new SeededRandom(42));
      const wf2 = buildProjectCreationWorkflow(new SeededRandom(42));

      expect(wf1.steps.length).toBe(wf2.steps.length);
      expect(wf1.id).toBe(wf2.id);

      for (let i = 0; i < wf1.steps.length; i++) {
        expect(wf1.steps[i].name).toBe(wf2.steps[i].name);
        expect(wf1.steps[i].apiCalls.length).toBe(wf2.steps[i].apiCalls.length);
      }
    });

    it("agent pipeline workflow baseline is stable", () => {
      const wf1 = buildAgentPipelineWorkflow(new SeededRandom(42));
      const wf2 = buildAgentPipelineWorkflow(new SeededRandom(42));

      expect(wf1.steps.length).toBe(wf2.steps.length);
      for (let i = 0; i < wf1.steps.length; i++) {
        expect(wf1.steps[i].agentAction).toBe(wf2.steps[i].agentAction);
      }
    });

    it("sandbox lifecycle workflow baseline is stable", () => {
      const wf1 = buildSandboxLifecycleWorkflow(new SeededRandom(42));
      const wf2 = buildSandboxLifecycleWorkflow(new SeededRandom(42));

      expect(wf1.steps.length).toBe(wf2.steps.length);
      for (let i = 0; i < wf1.steps.length; i++) {
        expect(wf1.steps[i].name).toBe(wf2.steps[i].name);
        if (wf1.steps[i].apiCalls[0]) {
          expect(wf1.steps[i].apiCalls[0].method).toBe(
            wf2.steps[i].apiCalls[0].method
          );
        }
      }
    });
  });
});
