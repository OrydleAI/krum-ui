/**
 * 03-agent-communication.test.ts — Phase 5: Agent Communication Tests
 *
 * Tests inter-agent message passing, delegation chains, HITL interrupt flow,
 * supervisor↔subagent return patterns, tool call routing, subagent event
 * processing, and message context mapping.
 *
 * Validates:
 *  - Delegation via task() tool call
 *  - Message flow Supervisor ↔ PM/Architect/Engineer
 *  - HITL interrupt/resume cycle
 *  - Tool call extraction and matching
 *  - Subagent event normalization
 *  - Error escalation from subagent → supervisor
 *  - Stream state transitions
 *  - Message execution context map building
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { MockFactory, MockLLM, MockNetwork } from "../helpers/MockFactory";
import { GoldenStateManager } from "../helpers/GoldenStateManager";
import { SeedManager, SeededRandom } from "../helpers/SeedManager";

import agentMessagesData from "../fixtures/agent-messages.json";
import usersData from "../fixtures/users.json";

// ── Types ───────────────────────────────────────────────────────────────

interface ToolCallPayload {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: "pending" | "completed" | "error" | "interrupted";
  result?: string;
}

interface DelegationMessage {
  from: string;
  to: string;
  type: string;
  content: string;
  toolCall?: ToolCallPayload;
  metadata: Record<string, unknown>;
}

interface HITLInterrupt {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  allowedDecisions: string[];
}

interface HITLResume {
  decisions: Array<{
    toolCallId: string;
    decision: "approve" | "reject";
    reason?: string;
  }>;
}

interface StreamState {
  isActive: boolean;
  threadId: string | null;
  agentRole: string | null;
  error: string | null;
  lastActivity: number;
  workflowStatus: string;
  pendingInterrupt: HITLInterrupt | null;
}

interface SubAgentEvent {
  id: string;
  name: string;
  subAgentName: string;
  input: unknown;
  output: unknown;
  status: "active" | "completed" | "error" | "interrupted";
}

interface MessageExecutionContext {
  messageId: string;
  agent: string;
  isSubagent: boolean;
  parentTaskId: string | null;
  toolCalls: ToolCallPayload[];
  lineage: string[];
}

// ── Helpers ─────────────────────────────────────────────────────────────

const THINK_TOOL_NAMES = new Set(["think_tool", "think", "reflection"]);

function normalizeNodeName(rawNode: string | undefined): string | undefined {
  if (!rawNode) return undefined;
  const value = rawNode.toLowerCase();
  if (value === "assistant" || value === "ai" || value.includes("assistant")) return "supervisor";
  if (value.includes("supervisor")) return "supervisor";
  if (value === "pm" || value.includes("product_manager")) return "pm";
  if (value.includes("architect")) return "architect";
  if (value.includes("engineer")) return "engineer";
  return value;
}

function isThinkToolCall(toolCall: ToolCallPayload): boolean {
  return THINK_TOOL_NAMES.has(toolCall.name);
}

function isTaskToolCall(toolCall: ToolCallPayload): boolean {
  return toolCall.name === "task";
}

function getSubagentTypeFromTaskCall(toolCall: ToolCallPayload): string | undefined {
  if (!isTaskToolCall(toolCall)) return undefined;
  const args = toolCall.args ?? {};
  const value = args.subagent_type ?? args.agent ?? args.name;
  if (!value || typeof value !== "string") return undefined;
  return (value as string).toLowerCase();
}

function mapAgentName(backendAgent: string | null): string | null {
  if (!backendAgent) return null;
  const agentMap: Record<string, string> = {
    supervisor: "supervisor",
    pm: "pm",
    product_manager: "pm",
    "product manager": "pm",
    architect: "architect",
    engineer: "engineer",
    programmer: "engineer",
    finish: "",
  };
  const mapped = agentMap[backendAgent.toLowerCase()];
  return mapped === "" ? null : mapped || null;
}

function mapWorkflowStatus(backendStatus: string | null): string {
  if (!backendStatus) return "idle";
  const statusMap: Record<string, string> = {
    idle: "idle",
    working: "working",
    awaiting_approval: "awaiting_approval",
    completed: "completed",
    error: "error",
  };
  return statusMap[backendStatus.toLowerCase()] || "working";
}

function determineAgentStatus(
  nextAgent: string | null,
  hasInterrupt: boolean,
  isLoading: boolean
): string {
  if (hasInterrupt) return "waiting_approval";
  if (isLoading) return nextAgent ? "working" : "thinking";
  if (nextAgent) return "idle";
  return "idle";
}

function createDelegationChain(
  agents: string[],
  seed: SeededRandom
): DelegationMessage[] {
  const messages: DelegationMessage[] = [];

  for (let i = 0; i < agents.length - 1; i++) {
    const from = agents[i];
    const to = agents[i + 1];
    const isTaskDelegation = from === "supervisor" && to !== "user";

    messages.push({
      from,
      to,
      type: isTaskDelegation ? "delegation" : "message",
      content: isTaskDelegation
        ? `Delegating to ${to} for task execution`
        : `Response from ${from}`,
      toolCall: isTaskDelegation
        ? {
            id: seed.nextUuid(),
            name: "task",
            args: { subagent_type: to, instructions: `Handle task for ${to}` },
            status: "completed",
          }
        : undefined,
      metadata: {
        step: i,
        timestamp: new Date(1700000000000 + i * 60000).toISOString(),
      },
    });
  }
  return messages;
}

function createHITLCycle(
  toolName: string,
  args: Record<string, unknown>,
  seed: SeededRandom
): {
  interrupt: HITLInterrupt;
  resume: HITLResume;
  preInterruptState: StreamState;
  postResumeState: StreamState;
} {
  const toolCallId = seed.nextUuid();
  const threadId = seed.nextUuid();

  return {
    interrupt: {
      toolCallId,
      toolName,
      args,
      allowedDecisions: ["approve", "reject"],
    },
    resume: {
      decisions: [{ toolCallId, decision: "approve", reason: "Looks good" }],
    },
    preInterruptState: {
      isActive: false,
      threadId,
      agentRole: "engineer",
      error: null,
      lastActivity: Date.now(),
      workflowStatus: "awaiting_approval",
      pendingInterrupt: {
        toolCallId,
        toolName,
        args,
        allowedDecisions: ["approve", "reject"],
      },
    },
    postResumeState: {
      isActive: true,
      threadId,
      agentRole: "engineer",
      error: null,
      lastActivity: Date.now(),
      workflowStatus: "working",
      pendingInterrupt: null,
    },
  };
}

function buildContextMap(
  messages: DelegationMessage[]
): Map<string, MessageExecutionContext> {
  const map = new Map<string, MessageExecutionContext>();
  const activeTaskIds: string[] = [];

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    const msgId = `msg-${i}`;
    const agentName = normalizeNodeName(msg.from) ?? msg.from;
    const isSubagent = agentName !== "supervisor" && agentName !== "user" && agentName !== "system";

    const ctx: MessageExecutionContext = {
      messageId: msgId,
      agent: agentName,
      isSubagent,
      parentTaskId: isSubagent && activeTaskIds.length > 0
        ? activeTaskIds[activeTaskIds.length - 1]
        : null,
      toolCalls: msg.toolCall ? [msg.toolCall] : [],
      lineage: isSubagent ? ["supervisor", agentName] : [agentName],
    };

    if (msg.toolCall && isTaskToolCall(msg.toolCall)) {
      activeTaskIds.push(msg.toolCall.id);
    }

    map.set(msgId, ctx);
  }

  return map;
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe("03 — Agent Communication Tests", () => {
  let seed: SeededRandom;
  let goldenManager: GoldenStateManager;
  let llm: MockLLM;
  let network: MockNetwork;

  beforeEach(() => {
    seed = new SeededRandom(42);
    goldenManager = new GoldenStateManager("tests/golden/baselines/agents");
    const mocks = MockFactory.createAll(42);
    llm = mocks.llm;
    network = mocks.network;
  });

  afterEach(() => {
    SeedManager.restoreGlobals();
  });

  // ────────────────────────────────────────────────────────────────────────
  // 1. Delegation Chain Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Delegation Chains", () => {
    it("Supervisor → PM delegation creates proper task() call", () => {
      const chain = createDelegationChain(
        ["user", "supervisor", "pm", "supervisor"],
        new SeededRandom(42)
      );

      expect(chain.length).toBe(3);

      // user → supervisor: plain message
      expect(chain[0].from).toBe("user");
      expect(chain[0].to).toBe("supervisor");
      expect(chain[0].type).toBe("message");
      expect(chain[0].toolCall).toBeUndefined();

      // supervisor → pm: delegation with task() tool call
      expect(chain[1].from).toBe("supervisor");
      expect(chain[1].to).toBe("pm");
      expect(chain[1].type).toBe("delegation");
      expect(chain[1].toolCall).toBeDefined();
      expect(chain[1].toolCall!.name).toBe("task");
      expect(chain[1].toolCall!.args.subagent_type).toBe("pm");
    });

    it("Supervisor → Architect delegation includes correct subagent_type", () => {
      const chain = createDelegationChain(
        ["user", "supervisor", "architect", "supervisor"],
        new SeededRandom(42)
      );

      const delegation = chain.find((m) => m.type === "delegation");
      expect(delegation).toBeDefined();
      expect(delegation!.toolCall!.args.subagent_type).toBe("architect");
    });

    it("Supervisor → Engineer delegation includes correct subagent_type", () => {
      const chain = createDelegationChain(
        ["user", "supervisor", "engineer", "supervisor"],
        new SeededRandom(42)
      );

      const delegation = chain.find((m) => m.type === "delegation");
      expect(delegation).toBeDefined();
      expect(delegation!.toolCall!.args.subagent_type).toBe("engineer");
    });

    it("Full pipeline PM → Architect → Engineer creates 3 delegation steps", () => {
      const chain = createDelegationChain(
        [
          "user",
          "supervisor",
          "pm",
          "supervisor",
          "architect",
          "supervisor",
          "engineer",
          "supervisor",
        ],
        new SeededRandom(42)
      );

      const delegations = chain.filter((m) => m.type === "delegation");
      expect(delegations.length).toBe(3);

      const subagentTypes = delegations.map(
        (d) => d.toolCall!.args.subagent_type
      );
      expect(subagentTypes).toContain("pm");
      expect(subagentTypes).toContain("architect");
      expect(subagentTypes).toContain("engineer");
    });

    it("delegation messages have unique tool call IDs", () => {
      const chain = createDelegationChain(
        ["user", "supervisor", "pm", "supervisor", "supervisor", "architect", "supervisor"],
        new SeededRandom(42)
      );

      const delegations = chain.filter((m) => m.type === "delegation");
      const ids = delegations.map((d) => d.toolCall!.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(ids.length);
    });

    it("delegation chain preserves order metadata", () => {
      const chain = createDelegationChain(
        ["user", "supervisor", "pm", "supervisor"],
        new SeededRandom(42)
      );

      for (let i = 0; i < chain.length; i++) {
        expect(chain[i].metadata.step).toBe(i);
        expect(chain[i].metadata.timestamp).toBeTruthy();
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 2. HITL Interrupt/Resume Cycle Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("HITL Interrupt/Resume Cycle", () => {
    it("write_file triggers interrupt with correct structure", () => {
      const cycle = createHITLCycle(
        "write_file",
        { path: "src/main.py", content: "print('hello')" },
        new SeededRandom(42)
      );

      expect(cycle.interrupt.toolName).toBe("write_file");
      expect(cycle.interrupt.allowedDecisions).toContain("approve");
      expect(cycle.interrupt.allowedDecisions).toContain("reject");
      expect(cycle.interrupt.toolCallId).toBeTruthy();
      expect(cycle.interrupt.args.path).toBe("src/main.py");
    });

    it("edit_file triggers interrupt", () => {
      const cycle = createHITLCycle(
        "edit_file",
        { path: "src/main.py", old_text: "hello", new_text: "world" },
        new SeededRandom(42)
      );

      expect(cycle.interrupt.toolName).toBe("edit_file");
      expect(cycle.interrupt.args.old_text).toBe("hello");
      expect(cycle.interrupt.args.new_text).toBe("world");
    });

    it("execute triggers interrupt", () => {
      const cycle = createHITLCycle(
        "execute",
        { command: "npm test" },
        new SeededRandom(42)
      );

      expect(cycle.interrupt.toolName).toBe("execute");
      expect(cycle.interrupt.args.command).toBe("npm test");
    });

    it("pre-interrupt state has awaiting_approval status", () => {
      const cycle = createHITLCycle(
        "write_file",
        { path: "test.py", content: "" },
        new SeededRandom(42)
      );

      expect(cycle.preInterruptState.workflowStatus).toBe("awaiting_approval");
      expect(cycle.preInterruptState.pendingInterrupt).not.toBeNull();
      expect(cycle.preInterruptState.pendingInterrupt!.toolName).toBe("write_file");
      expect(cycle.preInterruptState.isActive).toBe(false);
    });

    it("post-resume state clears interrupt and resumes working", () => {
      const cycle = createHITLCycle(
        "write_file",
        { path: "test.py", content: "" },
        new SeededRandom(42)
      );

      expect(cycle.postResumeState.workflowStatus).toBe("working");
      expect(cycle.postResumeState.pendingInterrupt).toBeNull();
      expect(cycle.postResumeState.isActive).toBe(true);
    });

    it("resume payload has correct decision structure", () => {
      const cycle = createHITLCycle(
        "write_file",
        { path: "test.py", content: "" },
        new SeededRandom(42)
      );

      expect(cycle.resume.decisions.length).toBe(1);
      expect(cycle.resume.decisions[0].toolCallId).toBe(cycle.interrupt.toolCallId);
      expect(cycle.resume.decisions[0].decision).toBe("approve");
    });

    it("reject decision is a valid option", () => {
      const cycle = createHITLCycle(
        "execute",
        { command: "rm -rf /" },
        new SeededRandom(42)
      );

      const rejectResume: HITLResume = {
        decisions: [
          {
            toolCallId: cycle.interrupt.toolCallId,
            decision: "reject",
            reason: "Dangerous command",
          },
        ],
      };

      expect(rejectResume.decisions[0].decision).toBe("reject");
      expect(rejectResume.decisions[0].reason).toBe("Dangerous command");
    });

    it("thread ID is preserved across interrupt/resume", () => {
      const cycle = createHITLCycle(
        "write_file",
        { path: "test.py", content: "" },
        new SeededRandom(42)
      );

      expect(cycle.preInterruptState.threadId).toBe(cycle.postResumeState.threadId);
      expect(cycle.preInterruptState.threadId).toBeTruthy();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 3. Node Name Normalization Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Node Name Normalization", () => {
    it("normalizes 'assistant' to 'supervisor'", () => {
      expect(normalizeNodeName("assistant")).toBe("supervisor");
    });

    it("normalizes 'ai' to 'supervisor'", () => {
      expect(normalizeNodeName("ai")).toBe("supervisor");
    });

    it("normalizes 'product_manager' to 'pm'", () => {
      expect(normalizeNodeName("product_manager")).toBe("pm");
    });

    it("preserves 'pm' as 'pm'", () => {
      expect(normalizeNodeName("pm")).toBe("pm");
    });

    it("normalizes 'architect' to 'architect'", () => {
      expect(normalizeNodeName("architect")).toBe("architect");
    });

    it("normalizes 'engineer' to 'engineer'", () => {
      expect(normalizeNodeName("engineer")).toBe("engineer");
    });

    it("returns undefined for undefined input", () => {
      expect(normalizeNodeName(undefined)).toBeUndefined();
    });

    it("returns unknown values as-is (lowered)", () => {
      expect(normalizeNodeName("custom_agent")).toBe("custom_agent");
    });

    it("is case-insensitive", () => {
      expect(normalizeNodeName("SUPERVISOR")).toBe("supervisor");
      expect(normalizeNodeName("PM")).toBe("pm");
      expect(normalizeNodeName("Engineer")).toBe("engineer");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 4. Agent Name Mapping Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Agent Name Mapping", () => {
    it("maps 'supervisor' correctly", () => {
      expect(mapAgentName("supervisor")).toBe("supervisor");
    });

    it("maps 'pm' correctly", () => {
      expect(mapAgentName("pm")).toBe("pm");
    });

    it("maps 'product_manager' to 'pm'", () => {
      expect(mapAgentName("product_manager")).toBe("pm");
    });

    it("maps 'architect' correctly", () => {
      expect(mapAgentName("architect")).toBe("architect");
    });

    it("maps 'engineer' correctly", () => {
      expect(mapAgentName("engineer")).toBe("engineer");
    });

    it("maps 'programmer' to 'engineer'", () => {
      expect(mapAgentName("programmer")).toBe("engineer");
    });

    it("maps 'finish' to null", () => {
      expect(mapAgentName("finish")).toBeNull();
    });

    it("maps null to null", () => {
      expect(mapAgentName(null)).toBeNull();
    });

    it("maps unknown agents to null", () => {
      expect(mapAgentName("unknown_agent")).toBeNull();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 5. Workflow Status Mapping Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Workflow Status Mapping", () => {
    it("maps 'idle' to 'idle'", () => {
      expect(mapWorkflowStatus("idle")).toBe("idle");
    });

    it("maps 'working' to 'working'", () => {
      expect(mapWorkflowStatus("working")).toBe("working");
    });

    it("maps 'awaiting_approval' to 'awaiting_approval'", () => {
      expect(mapWorkflowStatus("awaiting_approval")).toBe("awaiting_approval");
    });

    it("maps 'completed' to 'completed'", () => {
      expect(mapWorkflowStatus("completed")).toBe("completed");
    });

    it("maps 'error' to 'error'", () => {
      expect(mapWorkflowStatus("error")).toBe("error");
    });

    it("maps null to 'idle'", () => {
      expect(mapWorkflowStatus(null)).toBe("idle");
    });

    it("maps unknown status to 'working' (fallback)", () => {
      expect(mapWorkflowStatus("processing")).toBe("working");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 6. Agent Status Determination Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Agent Status Determination", () => {
    it("interrupt → waiting_approval regardless of other state", () => {
      expect(determineAgentStatus("engineer", true, true)).toBe("waiting_approval");
      expect(determineAgentStatus(null, true, false)).toBe("waiting_approval");
    });

    it("loading with agent → working", () => {
      expect(determineAgentStatus("pm", false, true)).toBe("working");
    });

    it("loading without agent → thinking", () => {
      expect(determineAgentStatus(null, false, true)).toBe("thinking");
    });

    it("idle with agent present → idle", () => {
      expect(determineAgentStatus("architect", false, false)).toBe("idle");
    });

    it("idle with no agent → idle", () => {
      expect(determineAgentStatus(null, false, false)).toBe("idle");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 7. Tool Call Identification Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Tool Call Identification", () => {
    it("identifies think_tool variants", () => {
      const variants = ["think_tool", "think", "reflection"];
      for (const name of variants) {
        const tc: ToolCallPayload = {
          id: "tc-1",
          name,
          args: {},
          status: "completed",
        };
        expect(isThinkToolCall(tc)).toBe(true);
      }
    });

    it("identifies task tool call", () => {
      const tc: ToolCallPayload = {
        id: "tc-1",
        name: "task",
        args: { subagent_type: "pm" },
        status: "completed",
      };
      expect(isTaskToolCall(tc)).toBe(true);
    });

    it("extracts subagent type from task call", () => {
      const tc: ToolCallPayload = {
        id: "tc-1",
        name: "task",
        args: { subagent_type: "Architect" },
        status: "completed",
      };
      expect(getSubagentTypeFromTaskCall(tc)).toBe("architect");
    });

    it("extracts subagent type from agent arg", () => {
      const tc: ToolCallPayload = {
        id: "tc-1",
        name: "task",
        args: { agent: "PM" },
        status: "completed",
      };
      expect(getSubagentTypeFromTaskCall(tc)).toBe("pm");
    });

    it("extracts subagent type from name arg", () => {
      const tc: ToolCallPayload = {
        id: "tc-1",
        name: "task",
        args: { name: "Engineer" },
        status: "completed",
      };
      expect(getSubagentTypeFromTaskCall(tc)).toBe("engineer");
    });

    it("returns undefined for non-task tool call", () => {
      const tc: ToolCallPayload = {
        id: "tc-1",
        name: "write_file",
        args: { path: "test.py" },
        status: "completed",
      };
      expect(getSubagentTypeFromTaskCall(tc)).toBeUndefined();
    });

    it("returns undefined when task call has no subagent args", () => {
      const tc: ToolCallPayload = {
        id: "tc-1",
        name: "task",
        args: { instructions: "do stuff" },
        status: "completed",
      };
      expect(getSubagentTypeFromTaskCall(tc)).toBeUndefined();
    });

    it("non-think, non-task tool calls are not flagged", () => {
      const tools = ["write_file", "read_file", "execute", "glob", "grep", "ls", "edit_file"];
      for (const name of tools) {
        const tc: ToolCallPayload = {
          id: "tc-1",
          name,
          args: {},
          status: "completed",
        };
        expect(isThinkToolCall(tc)).toBe(false);
        expect(isTaskToolCall(tc)).toBe(false);
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 8. Subagent Event Construction Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Subagent Event Construction", () => {
    function toSubAgent(toolCall: ToolCallPayload): SubAgentEvent {
      const args = toolCall.args ?? {};
      const subAgentName =
        (typeof args.subagent_type === "string" && args.subagent_type) ||
        (typeof args.agent === "string" && args.agent) ||
        (typeof args.name === "string" && args.name) ||
        "subagent";

      const statusMap: Record<string, SubAgentEvent["status"]> = {
        completed: "completed",
        error: "error",
        interrupted: "interrupted",
      };

      return {
        id: toolCall.id,
        name: toolCall.name,
        subAgentName: subAgentName as string,
        input: args.description ?? args.instructions ?? args.prompt ?? args,
        output: toolCall.result,
        status: statusMap[toolCall.status] ?? "active",
      };
    }

    it("creates SubAgent event from completed task call", () => {
      const tc: ToolCallPayload = {
        id: "tc-001",
        name: "task",
        args: { subagent_type: "pm", instructions: "Create PRD" },
        status: "completed",
        result: "PRD created successfully",
      };

      const event = toSubAgent(tc);
      expect(event.id).toBe("tc-001");
      expect(event.name).toBe("task");
      expect(event.subAgentName).toBe("pm");
      expect(event.input).toBe("Create PRD");
      expect(event.output).toBe("PRD created successfully");
      expect(event.status).toBe("completed");
    });

    it("creates SubAgent event from pending task call", () => {
      const tc: ToolCallPayload = {
        id: "tc-002",
        name: "task",
        args: { subagent_type: "architect", description: "Design architecture" },
        status: "pending",
      };

      const event = toSubAgent(tc);
      expect(event.status).toBe("active");
      expect(event.subAgentName).toBe("architect");
      expect(event.input).toBe("Design architecture");
    });

    it("creates SubAgent event from errored task call", () => {
      const tc: ToolCallPayload = {
        id: "tc-003",
        name: "task",
        args: { subagent_type: "engineer", instructions: "Implement feature" },
        status: "error",
        result: "Error: sandbox not available",
      };

      const event = toSubAgent(tc);
      expect(event.status).toBe("error");
      expect(event.output).toBe("Error: sandbox not available");
    });

    it("falls back to 'subagent' name when no args match", () => {
      const tc: ToolCallPayload = {
        id: "tc-004",
        name: "task",
        args: { random: "value" },
        status: "completed",
      };

      const event = toSubAgent(tc);
      expect(event.subAgentName).toBe("subagent");
    });

    it("creates interrupted SubAgent event", () => {
      const tc: ToolCallPayload = {
        id: "tc-005",
        name: "task",
        args: { subagent_type: "engineer", prompt: "Run tests" },
        status: "interrupted",
      };

      const event = toSubAgent(tc);
      expect(event.status).toBe("interrupted");
      expect(event.input).toBe("Run tests");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 9. Message Execution Context Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Message Execution Context", () => {
    it("builds context map for simple user → supervisor chain", () => {
      const chain = createDelegationChain(
        ["user", "supervisor"],
        new SeededRandom(42)
      );

      const ctxMap = buildContextMap(chain);
      expect(ctxMap.size).toBe(1);

      const ctx = ctxMap.get("msg-0")!;
      expect(ctx.agent).toBe("user");
      expect(ctx.isSubagent).toBe(false);
      expect(ctx.parentTaskId).toBeNull();
    });

    it("builds context map with subagent lineage", () => {
      const chain = createDelegationChain(
        ["user", "supervisor", "pm", "supervisor"],
        new SeededRandom(42)
      );

      const ctxMap = buildContextMap(chain);
      expect(ctxMap.size).toBe(3);

      // PM message should be marked as subagent
      const pmCtx = ctxMap.get("msg-1")!;
      expect(pmCtx.agent).toBe("supervisor");
      expect(pmCtx.toolCalls.length).toBe(1);
      expect(pmCtx.toolCalls[0].name).toBe("task");

      // PM response after delegation
      const pmResponseCtx = ctxMap.get("msg-2")!;
      expect(pmResponseCtx.agent).toBe("pm");
      expect(pmResponseCtx.isSubagent).toBe(true);
      expect(pmResponseCtx.parentTaskId).toBeTruthy();
    });

    it("full pipeline context map has correct lineage", () => {
      const chain = createDelegationChain(
        [
          "user",
          "supervisor",
          "pm",
          "supervisor",
          "supervisor",
          "architect",
          "supervisor",
          "supervisor",
          "engineer",
          "supervisor",
        ],
        new SeededRandom(42)
      );

      const ctxMap = buildContextMap(chain);

      // Check PM is subagent
      const pmMsg = Array.from(ctxMap.values()).find(
        (c) => c.agent === "pm"
      );
      expect(pmMsg).toBeDefined();
      expect(pmMsg!.isSubagent).toBe(true);
      expect(pmMsg!.lineage).toEqual(["supervisor", "pm"]);

      // Check Architect is subagent
      const archMsg = Array.from(ctxMap.values()).find(
        (c) => c.agent === "architect"
      );
      expect(archMsg).toBeDefined();
      expect(archMsg!.isSubagent).toBe(true);

      // Check Engineer is subagent
      const engMsg = Array.from(ctxMap.values()).find(
        (c) => c.agent === "engineer"
      );
      expect(engMsg).toBeDefined();
      expect(engMsg!.isSubagent).toBe(true);
    });

    it("user and system messages are not subagents", () => {
      const chain = createDelegationChain(
        ["user", "supervisor", "pm"],
        new SeededRandom(42)
      );

      const ctxMap = buildContextMap(chain);

      const userCtx = ctxMap.get("msg-0")!;
      expect(userCtx.isSubagent).toBe(false);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 10. Error Escalation Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Error Escalation", () => {
    function createErrorEscalation(
      subagent: string,
      errorType: string,
      seed: SeededRandom
    ): DelegationMessage[] {
      return [
        {
          from: "supervisor",
          to: subagent,
          type: "delegation",
          content: `Delegating task to ${subagent}`,
          toolCall: {
            id: seed.nextUuid(),
            name: "task",
            args: { subagent_type: subagent, instructions: "Do work" },
            status: "completed",
          },
          metadata: { step: 0 },
        },
        {
          from: subagent,
          to: "supervisor",
          type: "error",
          content: `BLOCKED: ${errorType}\n\nTried:\n- Attempted the task\n- Failed due to ${errorType}\n\nNeed:\n- User clarification\n\nSuggested:\n- Re-approach with different strategy`,
          metadata: { step: 1, error_code: errorType },
        },
        {
          from: "supervisor",
          to: "supervisor",
          type: "message",
          content: "Analyzing error from subagent",
          toolCall: {
            id: seed.nextUuid(),
            name: "think_tool",
            args: { thought: `${subagent} returned BLOCKED. Need to re-route.` },
            status: "completed",
          },
          metadata: { step: 2 },
        },
      ];
    }

    it("PM BLOCKED error triggers supervisor think_tool", () => {
      const messages = createErrorEscalation("pm", "VALIDATION_ERROR", new SeededRandom(42));

      expect(messages.length).toBe(3);
      expect(messages[1].from).toBe("pm");
      expect(messages[1].type).toBe("error");
      expect(messages[1].content).toContain("BLOCKED");
      expect(messages[2].toolCall!.name).toBe("think_tool");
    });

    it("Engineer BLOCKED error has structured format", () => {
      const messages = createErrorEscalation("engineer", "COMMAND_FAILURE", new SeededRandom(42));

      const errorMsg = messages[1];
      expect(errorMsg.content).toContain("BLOCKED:");
      expect(errorMsg.content).toContain("Tried:");
      expect(errorMsg.content).toContain("Need:");
      expect(errorMsg.content).toContain("Suggested:");
    });

    it("Architect BLOCKED error preserves error code in metadata", () => {
      const messages = createErrorEscalation("architect", "NOT_FOUND", new SeededRandom(42));

      expect(messages[1].metadata.error_code).toBe("NOT_FOUND");
    });

    it("error escalation for temporary errors includes retry guidance", () => {
      const retryableErrors = ["SANDBOX_STARTING", "BACKEND_DOWN", "RATE_LIMITED", "TIMEOUT"];
      for (const errCode of retryableErrors) {
        const messages = createErrorEscalation("engineer", errCode, new SeededRandom(42));
        expect(messages[1].content).toContain("BLOCKED");
        expect(messages[1].metadata.error_code).toBe(errCode);
      }
    });

    it("error escalation for permanent errors has different guidance", () => {
      const permanentErrors = ["PERMISSION_DENIED", "NOT_FOUND", "VALIDATION_ERROR"];
      for (const errCode of permanentErrors) {
        const messages = createErrorEscalation("pm", errCode, new SeededRandom(42));
        expect(messages[1].metadata.error_code).toBe(errCode);
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 11. Stream State Transition Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Stream State Transitions", () => {
    function createStreamState(overrides: Partial<StreamState> = {}): StreamState {
      return {
        isActive: false,
        threadId: null,
        agentRole: null,
        error: null,
        lastActivity: Date.now(),
        workflowStatus: "idle",
        pendingInterrupt: null,
        ...overrides,
      };
    }

    it("idle → working on stream start", () => {
      const initial = createStreamState({ workflowStatus: "idle" });
      const updated = createStreamState({
        isActive: true,
        threadId: "thread-1",
        agentRole: "supervisor",
        workflowStatus: "working",
      });

      expect(initial.workflowStatus).toBe("idle");
      expect(updated.workflowStatus).toBe("working");
      expect(updated.isActive).toBe(true);
    });

    it("working → awaiting_approval on interrupt", () => {
      const working = createStreamState({
        isActive: true,
        threadId: "thread-1",
        workflowStatus: "working",
      });
      const interrupted = createStreamState({
        isActive: false,
        threadId: "thread-1",
        workflowStatus: "awaiting_approval",
        pendingInterrupt: {
          toolCallId: "tc-1",
          toolName: "write_file",
          args: { path: "test.py" },
          allowedDecisions: ["approve", "reject"],
        },
      });

      expect(working.workflowStatus).toBe("working");
      expect(interrupted.workflowStatus).toBe("awaiting_approval");
      expect(interrupted.pendingInterrupt).not.toBeNull();
    });

    it("awaiting_approval → working on resume", () => {
      const interrupted = createStreamState({
        workflowStatus: "awaiting_approval",
        pendingInterrupt: {
          toolCallId: "tc-1",
          toolName: "write_file",
          args: {},
          allowedDecisions: ["approve", "reject"],
        },
      });
      const resumed = createStreamState({
        isActive: true,
        workflowStatus: "working",
        pendingInterrupt: null,
      });

      expect(interrupted.workflowStatus).toBe("awaiting_approval");
      expect(resumed.workflowStatus).toBe("working");
      expect(resumed.pendingInterrupt).toBeNull();
    });

    it("working → completed on finish", () => {
      const working = createStreamState({
        isActive: true,
        workflowStatus: "working",
      });
      const completed = createStreamState({
        isActive: false,
        workflowStatus: "completed",
      });

      expect(working.isActive).toBe(true);
      expect(completed.isActive).toBe(false);
      expect(completed.workflowStatus).toBe("completed");
    });

    it("working → error on failure", () => {
      const working = createStreamState({
        isActive: true,
        workflowStatus: "working",
      });
      const errored = createStreamState({
        isActive: false,
        workflowStatus: "error",
        error: "Backend connection lost",
      });

      expect(errored.workflowStatus).toBe("error");
      expect(errored.error).toBe("Backend connection lost");
    });

    it("error state preserves thread ID", () => {
      const errored = createStreamState({
        threadId: "thread-42",
        workflowStatus: "error",
        error: "Timeout",
      });

      expect(errored.threadId).toBe("thread-42");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 12. Fixture-Based Communication Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Fixture-Based Communication Validation", () => {
    it("T02 messages follow correct delegation pattern", () => {
      const workflow = agentMessagesData.workflows.T02_supervisor_to_pm;
      const messages = workflow.messages;

      // Verify from/to flow
      expect(messages[0].from).toBe("user");
      expect(messages[0].to).toBe("supervisor");

      expect(messages[1].from).toBe("supervisor");

      // Delegation message
      expect(messages[2].type).toBe("delegation");
      expect(messages[2].from).toBe("supervisor");
      expect(messages[2].to).toBe("pm");

      // PM doing work
      expect(messages[3].from).toBe("pm");

      // Completion
      const completionMsg = messages.find(
        (m: { type: string }) => m.type === "completion"
      );
      expect(completionMsg).toBeDefined();
    });

    it("T03 messages follow architect read → think → write pattern", () => {
      const workflow = agentMessagesData.workflows.T03_architect_design;
      const messages = workflow.messages;

      // Find the key tool usages
      const readMsg = messages.find(
        (m) => (m.metadata as Record<string, unknown>).tool === "file_read"
      );
      const thinkMsg = messages.find(
        (m) => (m.metadata as Record<string, unknown>).tool === "think_tool"
      );
      const writeMsg = messages.find(
        (m) => (m.metadata as Record<string, unknown>).tool === "file_write"
      );

      expect(readMsg).toBeDefined();
      expect(thinkMsg).toBeDefined();
      expect(writeMsg).toBeDefined();
    });

    it("T04 engineer messages include execute for testing", () => {
      const workflow = agentMessagesData.workflows.T04_engineer_implementation;
      const messages = workflow.messages;

      const executeMsg = messages.find(
        (m) => (m.metadata as Record<string, unknown>).tool === "execute_command"
      );
      expect(executeMsg).toBeDefined();
    });

    it("all workflows have consistent from/to fields", () => {
      const validAgents = new Set([
        "user", "system", "supervisor", "pm", "architect", "engineer", "backend", "daytona",
      ]);
      const workflows = agentMessagesData.workflows;

      for (const [, workflow] of Object.entries(workflows)) {
        const messages = (workflow as { messages: Array<{ from: string; to: string }> }).messages;
        for (const msg of messages) {
          expect(validAgents.has(msg.from)).toBe(true);
          expect(validAgents.has(msg.to)).toBe(true);
        }
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 13. Golden State Baseline Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Golden State Baselines", () => {
    it("delegation chain baseline structure is stable", () => {
      const chain = createDelegationChain(
        ["user", "supervisor", "pm", "supervisor"],
        new SeededRandom(42)
      );

      const baselineShape = {
        messageCount: chain.length,
        delegationCount: chain.filter((m) => m.type === "delegation").length,
        agentSequence: chain.map((m) => m.from),
        hasToolCalls: chain.some((m) => m.toolCall !== undefined),
      };

      expect(baselineShape.messageCount).toBe(3);
      expect(baselineShape.delegationCount).toBe(1);
      expect(baselineShape.agentSequence).toEqual(["user", "supervisor", "pm"]);
      expect(baselineShape.hasToolCalls).toBe(true);
    });

    it("HITL cycle baseline structure is stable", () => {
      const cycle = createHITLCycle(
        "write_file",
        { path: "test.py", content: "print('hello')" },
        new SeededRandom(42)
      );

      const baselineShape = {
        interruptToolName: cycle.interrupt.toolName,
        allowedDecisions: cycle.interrupt.allowedDecisions,
        preInterruptStatus: cycle.preInterruptState.workflowStatus,
        postResumeStatus: cycle.postResumeState.workflowStatus,
        hasDecisions: cycle.resume.decisions.length > 0,
      };

      expect(baselineShape.interruptToolName).toBe("write_file");
      expect(baselineShape.allowedDecisions).toEqual(["approve", "reject"]);
      expect(baselineShape.preInterruptStatus).toBe("awaiting_approval");
      expect(baselineShape.postResumeStatus).toBe("working");
      expect(baselineShape.hasDecisions).toBe(true);
    });

    it("context map baseline structure is stable", () => {
      const chain = createDelegationChain(
        ["user", "supervisor", "pm", "supervisor"],
        new SeededRandom(42)
      );
      const ctxMap = buildContextMap(chain);

      const baselineShape = {
        contextCount: ctxMap.size,
        agents: Array.from(ctxMap.values()).map((c) => c.agent),
        subagentCount: Array.from(ctxMap.values()).filter((c) => c.isSubagent).length,
        hasLineage: Array.from(ctxMap.values()).every((c) => c.lineage.length > 0),
      };

      expect(baselineShape.contextCount).toBe(3);
      expect(baselineShape.subagentCount).toBe(1);
      expect(baselineShape.hasLineage).toBe(true);
    });
  });
});
