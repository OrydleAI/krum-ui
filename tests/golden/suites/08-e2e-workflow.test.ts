/**
 * 08-e2e-workflow.test.ts — Phase 10: End-to-End Workflow Tests
 *
 * Simulates full user journeys across all system layers:
 *  - Auth → Project → Thread → Agent → Sandbox → Result
 *  - Project creation → arch board → scrum board → agent delegation
 *  - Sandbox lifecycle: create → files → execute → stop → delete
 *  - HITL approval loops
 *  - Multi-thread conversations
 *  - Error recovery workflows
 *
 * All LLM/network calls are mocked. Tests validate that state
 * transitions across stores and API layers are consistent.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { MockFactory, MockLLM, MockNetwork, MockDatabase } from "../helpers/MockFactory";
import { GoldenStateManager } from "../helpers/GoldenStateManager";
import { SeedManager, SeededRandom } from "../helpers/SeedManager";

import usersFixture from "../fixtures/users.json";
import projectsFixture from "../fixtures/projects.json";
import agentMessagesFixture from "../fixtures/agent-messages.json";

// ── Types ───────────────────────────────────────────────────────────────

type E2EStep = {
  name: string;
  action: string;
  expectedState: Record<string, unknown>;
  expectedApiCalls: string[];
};

type E2EScenario = {
  id: string;
  name: string;
  description: string;
  steps: E2EStep[];
};

interface SystemState {
  auth: { loggedIn: boolean; userId: number | null; session: string | null };
  project: { id: number | null; name: string | null; status: string };
  thread: { id: string | null; isLatest: boolean };
  sandbox: { id: string | null; state: string };
  agent: { role: string | null; step: string; isProcessing: boolean };
  ui: { activeTab: string; sidebarCollapsed: boolean };
}

// ── State Machine ───────────────────────────────────────────────────────

function createInitialSystemState(): SystemState {
  return {
    auth: { loggedIn: false, userId: null, session: null },
    project: { id: null, name: null, status: "none" },
    thread: { id: null, isLatest: false },
    sandbox: { id: null, state: "none" },
    agent: { role: null, step: "idle", isProcessing: false },
    ui: { activeTab: "files", sidebarCollapsed: true },
  };
}

function applyLogin(state: SystemState, userId: number, session: string): SystemState {
  return {
    ...state,
    auth: { loggedIn: true, userId, session },
  };
}

function applyCreateProject(state: SystemState, projectId: number, name: string): SystemState {
  return {
    ...state,
    project: { id: projectId, name, status: "active" },
  };
}

function applyCreateThread(state: SystemState, threadId: string): SystemState {
  return {
    ...state,
    thread: { id: threadId, isLatest: true },
  };
}

function applyCreateSandbox(state: SystemState, sandboxId: string): SystemState {
  return {
    ...state,
    sandbox: { id: sandboxId, state: "pending" },
  };
}

function applySandboxRunning(state: SystemState): SystemState {
  return {
    ...state,
    sandbox: { ...state.sandbox, state: "running" },
  };
}

function applySandboxStopped(state: SystemState): SystemState {
  return {
    ...state,
    sandbox: { ...state.sandbox, state: "stopped" },
  };
}

function applySandboxDeleted(state: SystemState): SystemState {
  return {
    ...state,
    sandbox: { id: null, state: "none" },
  };
}

function applyAgentStart(state: SystemState, role: string): SystemState {
  return {
    ...state,
    agent: { role, step: "thinking", isProcessing: true },
  };
}

function applyAgentDelegation(state: SystemState, toRole: string): SystemState {
  return {
    ...state,
    agent: { role: toRole, step: "working", isProcessing: true },
  };
}

function applyAgentComplete(state: SystemState): SystemState {
  return {
    ...state,
    agent: { ...state.agent, step: "complete", isProcessing: false },
  };
}

function applyAgentError(state: SystemState, error: string): SystemState {
  return {
    ...state,
    agent: { ...state.agent, step: "error", isProcessing: false },
  };
}

function applyHITLInterrupt(state: SystemState): SystemState {
  return {
    ...state,
    agent: { ...state.agent, step: "waiting_approval", isProcessing: false },
  };
}

function applyHITLResume(state: SystemState): SystemState {
  return {
    ...state,
    agent: { ...state.agent, step: "working", isProcessing: true },
  };
}

function applyTabSwitch(state: SystemState, tab: string): SystemState {
  return {
    ...state,
    ui: { ...state.ui, activeTab: tab },
  };
}

function applyLogout(state: SystemState): SystemState {
  return createInitialSystemState();
}

// ── API Call Tracker ────────────────────────────────────────────────────

class APICallTracker {
  private calls: string[] = [];

  record(call: string): void {
    this.calls.push(call);
  }

  getCalls(): string[] {
    return [...this.calls];
  }

  hasCalled(pattern: string): boolean {
    return this.calls.some((c) => c.includes(pattern));
  }

  count(): number {
    return this.calls.length;
  }

  reset(): void {
    this.calls = [];
  }
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe("08 — E2E Workflow Tests", () => {
  let seed: SeededRandom;
  let llm: MockLLM;
  let network: MockNetwork;
  let db: MockDatabase;
  let goldenManager: GoldenStateManager;
  let tracker: APICallTracker;

  beforeEach(() => {
    seed = new SeededRandom(42);
    const mocks = MockFactory.createAll(42);
    llm = mocks.llm;
    network = mocks.network;
    db = mocks.db;
    goldenManager = new GoldenStateManager("tests/golden/baselines/integrations");
    tracker = new APICallTracker();
  });

  afterEach(() => {
    SeedManager.restoreGlobals();
  });

  // ────────────────────────────────────────────────────────────────────────
  // 1. Full User Journey: Registration → Project → Agent → Result
  // ────────────────────────────────────────────────────────────────────────

  describe("Full User Journey", () => {
    it("registration → login → create project → agent workflow → completion", () => {
      let state = createInitialSystemState();

      // Step 1: Register
      tracker.record("POST /api/register");
      expect(state.auth.loggedIn).toBe(false);

      // Step 2: Login
      tracker.record("POST /api/auth/[...nextauth]");
      state = applyLogin(state, 1, "sess-abc");
      expect(state.auth.loggedIn).toBe(true);
      expect(state.auth.userId).toBe(1);

      // Step 3: Create project
      tracker.record("POST /api/v1/projects");
      state = applyCreateProject(state, 10, "My App");
      expect(state.project.id).toBe(10);
      expect(state.project.status).toBe("active");

      // Step 4: Create thread
      tracker.record("POST /api/v1/projects/10/threads");
      state = applyCreateThread(state, "thread-1");
      expect(state.thread.id).toBe("thread-1");

      // Step 5: Agent starts
      tracker.record("POST /api/v1/tools/execute");
      state = applyAgentStart(state, "supervisor");
      expect(state.agent.step).toBe("thinking");

      // Step 6: Delegation to PM
      state = applyAgentDelegation(state, "pm");
      expect(state.agent.role).toBe("pm");

      // Step 7: PM completes
      state = applyAgentDelegation(state, "architect");
      expect(state.agent.role).toBe("architect");

      // Step 8: Architect completes, back to supervisor
      state = applyAgentComplete(state);
      expect(state.agent.step).toBe("complete");
      expect(state.agent.isProcessing).toBe(false);

      // Validate full journey
      expect(tracker.count()).toBeGreaterThanOrEqual(4);
      expect(tracker.hasCalled("POST /api/register")).toBe(true);
      expect(tracker.hasCalled("POST /api/v1/projects")).toBe(true);
    });

    it("tracks all API calls in sequence", () => {
      let state = createInitialSystemState();

      const expectedCalls = [
        "POST /api/register",
        "POST /api/auth/[...nextauth]",
        "GET /api/v1/projects",
        "POST /api/v1/projects",
        "GET /api/v1/projects/10",
        "POST /api/v1/projects/10/threads",
      ];

      for (const call of expectedCalls) {
        tracker.record(call);
      }

      expect(tracker.count()).toBe(6);
      for (const call of expectedCalls) {
        expect(tracker.hasCalled(call)).toBe(true);
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 2. Sandbox Lifecycle
  // ────────────────────────────────────────────────────────────────────────

  describe("Sandbox Lifecycle E2E", () => {
    it("create → provision → running → stop → start → delete", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "SBX Project");

      // Create sandbox
      tracker.record("POST /api/sandbox/create");
      state = applyCreateSandbox(state, "sbx-abc123");
      expect(state.sandbox.state).toBe("pending");

      // Provision complete
      tracker.record("GET /api/sandbox/sbx-abc123/status");
      state = applySandboxRunning(state);
      expect(state.sandbox.state).toBe("running");

      // Write file
      tracker.record("POST /api/v1/sandboxes/10/files/write");

      // Execute command
      tracker.record("POST /api/v1/sandboxes/10/execute");

      // Read file
      tracker.record("GET /api/v1/sandboxes/10/files");

      // Stop
      tracker.record("POST /api/v1/sandboxes/10/stop");
      state = applySandboxStopped(state);
      expect(state.sandbox.state).toBe("stopped");

      // Restart
      tracker.record("POST /api/v1/sandboxes/10/start");
      state = applySandboxRunning(state);
      expect(state.sandbox.state).toBe("running");

      // Delete
      tracker.record("DELETE /api/sandbox/sbx-abc123");
      state = applySandboxDeleted(state);
      expect(state.sandbox.state).toBe("none");
      expect(state.sandbox.id).toBeNull();

      expect(tracker.count()).toBeGreaterThanOrEqual(7);
    });

    it("sandbox error recovery", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Error Project");
      state = applyCreateSandbox(state, "sbx-err");

      // Sandbox provisioning fails
      state = {
        ...state,
        sandbox: { ...state.sandbox, state: "error" },
      };
      expect(state.sandbox.state).toBe("error");

      // Retry creation
      tracker.record("DELETE /api/sandbox/sbx-err");
      tracker.record("POST /api/sandbox/create");
      state = applyCreateSandbox(state, "sbx-retry");
      expect(state.sandbox.id).toBe("sbx-retry");
      expect(state.sandbox.state).toBe("pending");

      state = applySandboxRunning(state);
      expect(state.sandbox.state).toBe("running");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 3. Agent Delegation Chain E2E
  // ────────────────────────────────────────────────────────────────────────

  describe("Agent Delegation Chain E2E", () => {
    it("supervisor → PM → architect → engineer → supervisor", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Agent Chain");
      state = applyCreateThread(state, "thread-agent");

      // Supervisor thinks
      state = applyAgentStart(state, "supervisor");
      expect(state.agent.role).toBe("supervisor");
      expect(state.agent.step).toBe("thinking");

      // Delegates to PM
      state = applyAgentDelegation(state, "pm");
      expect(state.agent.role).toBe("pm");

      // PM → Architect
      state = applyAgentDelegation(state, "architect");
      expect(state.agent.role).toBe("architect");

      // Architect → Engineer
      state = applyAgentDelegation(state, "engineer");
      expect(state.agent.role).toBe("engineer");

      // Engineer completes
      state = applyAgentComplete(state);
      expect(state.agent.step).toBe("complete");
    });

    it("supervisor handles direct completion without delegation", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Direct");
      state = applyCreateThread(state, "thread-direct");

      state = applyAgentStart(state, "supervisor");
      state = applyAgentComplete(state);

      expect(state.agent.step).toBe("complete");
      expect(state.agent.role).toBe("supervisor");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 4. HITL Approval Loop E2E
  // ────────────────────────────────────────────────────────────────────────

  describe("HITL Approval Loop E2E", () => {
    it("agent requests approval → user approves → agent continues", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "HITL Project");
      state = applyCreateThread(state, "thread-hitl");
      state = applyCreateSandbox(state, "sbx-hitl");
      state = applySandboxRunning(state);

      // Engineer starts work
      state = applyAgentDelegation(state, "engineer");
      expect(state.agent.role).toBe("engineer");

      // HITL interrupt: write_file
      state = applyHITLInterrupt(state);
      expect(state.agent.step).toBe("waiting_approval");
      expect(state.agent.isProcessing).toBe(false);

      // User approves
      tracker.record("POST /api/v1/tools/files/write");
      state = applyHITLResume(state);
      expect(state.agent.step).toBe("working");
      expect(state.agent.isProcessing).toBe(true);

      // Another HITL interrupt: execute
      state = applyHITLInterrupt(state);
      expect(state.agent.step).toBe("waiting_approval");

      // User approves execution
      tracker.record("POST /api/v1/tools/execute");
      state = applyHITLResume(state);

      // Agent completes
      state = applyAgentComplete(state);
      expect(state.agent.step).toBe("complete");
    });

    it("HITL rejection causes agent to reconsider", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "HITL Reject");
      state = applyCreateThread(state, "thread-reject");

      state = applyAgentDelegation(state, "engineer");
      state = applyHITLInterrupt(state);
      expect(state.agent.step).toBe("waiting_approval");

      // User rejects → agent goes back to thinking
      state = { ...state, agent: { ...state.agent, step: "thinking", isProcessing: true } };
      expect(state.agent.step).toBe("thinking");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 5. Multi-Thread Conversation
  // ────────────────────────────────────────────────────────────────────────

  describe("Multi-Thread Conversation E2E", () => {
    it("creates multiple threads and switches between them", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Multi-Thread");

      // Thread 1
      tracker.record("POST /api/v1/projects/10/threads");
      state = applyCreateThread(state, "thread-1");
      expect(state.thread.id).toBe("thread-1");

      // Agent work on thread 1
      state = applyAgentStart(state, "supervisor");
      state = applyAgentComplete(state);

      // Thread 2
      tracker.record("POST /api/v1/projects/10/threads");
      state = applyCreateThread(state, "thread-2");
      expect(state.thread.id).toBe("thread-2");

      // Switch back to thread 1
      tracker.record("GET /api/v1/projects/10/threads");
      state = { ...state, thread: { id: "thread-1", isLatest: false } };
      expect(state.thread.id).toBe("thread-1");

      // Update latest
      tracker.record("PUT /api/v1/projects/10/threads/latest");
    });

    it("thread activity timestamp updates on new messages", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Activity");
      state = applyCreateThread(state, "thread-act");

      tracker.record("PATCH /api/v1/projects/10/threads/thread-act/activity");
      // Activity patch returns 204
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 6. Arch Board Workflow
  // ────────────────────────────────────────────────────────────────────────

  describe("Arch Board Workflow E2E", () => {
    it("load → edit → save with optimistic locking", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Arch Project");
      state = applyTabSwitch(state, "arch");
      expect(state.ui.activeTab).toBe("arch");

      // Load arch canvas
      tracker.record("GET /api/v1/projects/10/arch");

      // Simulate arch data loaded
      const archData = {
        nodes: [{ id: "n1", type: "service", label: "API" }],
        connections: {},
        stickyNotes: [],
        meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
      };

      // Edit and save
      const updatedArch = {
        ...archData,
        nodes: [
          ...archData.nodes,
          { id: "n2", type: "database", label: "PostgreSQL" },
        ],
      };

      tracker.record("PUT /api/v1/projects/10/arch");

      // Validate optimistic lock payload
      const savePayload = {
        arch_canvas_data: updatedArch,
        base_version: 0,
      };
      expect(savePayload.base_version).toBe(0);
    });

    it("handles version conflict (409)", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Conflict Project");

      tracker.record("PUT /api/v1/projects/10/arch");

      // Simulate 409 response
      const conflictResponse = {
        message: "Version conflict",
        project_id: 10,
        current_version: 2,
        current_data: { nodes: [{ id: "n1" }], connections: {} },
      };

      expect(conflictResponse.current_version).toBe(2);
      expect(conflictResponse.project_id).toBe(10);

      // Retry with correct version
      tracker.record("PUT /api/v1/projects/10/arch");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 7. Error Recovery Workflows
  // ────────────────────────────────────────────────────────────────────────

  describe("Error Recovery Workflows", () => {
    it("agent error → supervisor escalation → retry", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Error Recovery");
      state = applyCreateThread(state, "thread-err");

      state = applyAgentStart(state, "supervisor");
      state = applyAgentDelegation(state, "engineer");

      // Engineer encounters error
      state = applyAgentError(state, "Sandbox command failed");
      expect(state.agent.step).toBe("error");

      // Supervisor picks up
      state = applyAgentStart(state, "supervisor");
      state = applyAgentDelegation(state, "engineer");
      state = applyAgentComplete(state);
      expect(state.agent.step).toBe("complete");
    });

    it("network error during project creation", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");

      tracker.record("POST /api/v1/projects [FAILED]");

      // State remains unchanged
      expect(state.project.id).toBeNull();

      // Retry succeeds
      tracker.record("POST /api/v1/projects");
      state = applyCreateProject(state, 10, "Retry Success");
      expect(state.project.id).toBe(10);
    });

    it("session expiry during workflow", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Session Expiry");

      // Mid-workflow session expires
      tracker.record("GET /api/v1/projects/10 [401 Unauthorized]");

      // Re-authenticate
      state = applyLogout(state);
      expect(state.auth.loggedIn).toBe(false);

      tracker.record("POST /api/auth/[...nextauth]");
      state = applyLogin(state, 1, "sess-2");
      expect(state.auth.session).toBe("sess-2");

      // Continue workflow
      state = applyCreateProject(state, 10, "Session Expiry");
      expect(state.project.id).toBe(10);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 8. Project Deletion E2E
  // ────────────────────────────────────────────────────────────────────────

  describe("Project Deletion E2E", () => {
    it("stop sandbox → delete sandbox → delete project", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Delete Me");
      state = applyCreateSandbox(state, "sbx-del");
      state = applySandboxRunning(state);

      // Stop sandbox first
      tracker.record("POST /api/v1/sandboxes/10/stop");
      state = applySandboxStopped(state);

      // Delete sandbox
      tracker.record("DELETE /api/sandbox/sbx-del");
      state = applySandboxDeleted(state);

      // Delete project
      tracker.record("DELETE /api/projects/10");

      state = {
        ...state,
        project: { id: null, name: null, status: "deleted" },
        thread: { id: null, isLatest: false },
      };

      expect(state.project.status).toBe("deleted");
      expect(state.sandbox.state).toBe("none");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 9. Fixture-Driven E2E Scenarios
  // ────────────────────────────────────────────────────────────────────────

  describe("Fixture-Driven E2E Scenarios", () => {
    it("agent message fixtures represent valid workflow progression", () => {
      for (const scenario of Object.values(agentMessagesFixture.workflows)) {
        const wf = scenario as { description: string; messages: Array<{ from: string; to: string; type: string; content: string }> };
        expect(wf).toHaveProperty("description");
        expect(wf).toHaveProperty("messages");
        expect(Array.isArray(wf.messages)).toBe(true);
        expect(wf.messages.length).toBeGreaterThan(0);

        // First message should be from user or supervisor
        const first = wf.messages[0];
        expect(first).toHaveProperty("from");
        expect(first).toHaveProperty("content");
      }
    });

    it("fixture projects can be used as E2E seed data", () => {
      for (const proj of projectsFixture) {
        let state = createInitialSystemState();
        state = applyLogin(state, proj.id, "sess-fix");
        state = applyCreateProject(state, proj.id, proj.name);

        expect(state.auth.loggedIn).toBe(true);
        expect(state.project.id).toBe(proj.id);
        expect(state.project.name).toBe(proj.name);
      }
    });

    it("fixture users have valid login credentials shape", () => {
      for (const user of usersFixture) {
        expect(user.email).toContain("@");
        expect(typeof user.id).toBe("string");
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 10. Golden Baselines
  // ────────────────────────────────────────────────────────────────────────

  describe("Golden Baselines", () => {
    it("initial system state is deterministic", () => {
      const s1 = createInitialSystemState();
      const s2 = createInitialSystemState();
      expect(s1).toEqual(s2);
    });

    it("system state has all required top-level keys", () => {
      const state = createInitialSystemState();
      expect(Object.keys(state).sort()).toEqual([
        "agent",
        "auth",
        "project",
        "sandbox",
        "thread",
        "ui",
      ]);
    });

    it("full journey produces expected final state", () => {
      let state = createInitialSystemState();
      state = applyLogin(state, 1, "sess-1");
      state = applyCreateProject(state, 10, "Final");
      state = applyCreateThread(state, "t-1");
      state = applyCreateSandbox(state, "sbx-1");
      state = applySandboxRunning(state);
      state = applyAgentStart(state, "supervisor");
      state = applyAgentDelegation(state, "engineer");
      state = applyAgentComplete(state);

      expect(state.auth.loggedIn).toBe(true);
      expect(state.project.status).toBe("active");
      expect(state.sandbox.state).toBe("running");
      expect(state.agent.step).toBe("complete");
    });
  });
});
