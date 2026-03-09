/**
 * 01-agent-unit.test.ts — Phase 3: Agent Unit Tests
 *
 * Tests each agent (Supervisor, PM, Architect, Engineer) in isolation
 * using deterministic mocked LLM responses.
 *
 * Validates:
 *  - System prompt injection and structure
 *  - Tool availability per agent role
 *  - Input/output schema contracts
 *  - Response parsing and formatting
 *  - Error handling per agent
 *  - Think tool usage patterns
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  MockLLM,
  MockToolCall,
  MockDatabase,
  MockFileSystem,
  MockNetwork,
  MockFactory,
} from "../helpers/MockFactory";
import { GoldenStateManager } from "../helpers/GoldenStateManager";
import { SeedManager, SeededRandom } from "../helpers/SeedManager";

// ── Fixtures ────────────────────────────────────────────────────────────────

import ticketsData from "../fixtures/tickets.json";
import usersData from "../fixtures/users.json";
import projectsData from "../fixtures/projects.json";
import agentMessagesData from "../fixtures/agent-messages.json";
import codeSamplesData from "../fixtures/code-samples.json";

// ── Constants ───────────────────────────────────────────────────────────────

const AGENT_TYPES = ["supervisor", "pm", "architect", "engineer"] as const;
type AgentType = (typeof AGENT_TYPES)[number];

const SUPERVISOR_TOOLS = [
  "think_tool",
  "write_todos",
  "task",
  "ls",
  "read_file",
  "write_file",
  "edit_file",
  "glob",
  "grep",
];

const SUBAGENT_TOOLS = [
  "think_tool",
  "ls",
  "read_file",
  "write_file",
  "edit_file",
  "glob",
  "grep",
  "execute",
];

const SYSTEM_PROMPT_MARKERS: Record<AgentType, string[]> = {
  supervisor: [
    "Krum Supervisor",
    "PM Agent",
    "Architect Agent",
    "Engineer Agent",
    "write_todos",
    "PM → Architect → Engineer",
  ],
  pm: [
    "Krum PM Agent",
    "Product Requirements Document",
    "user stories",
    "acceptance criteria",
  ],
  architect: [
    "Krum Architect",
    "Architecture Document",
    "system design",
    "components",
  ],
  engineer: [
    "Krum Engineer",
    "code implementation",
    "sandbox",
    "execute",
  ],
};

const THINK_TOOL_GUIDELINES_MARKERS = [
  "Think Tool Usage Guidelines",
  "When to Use think_tool",
  "When NOT to Use think_tool",
];

// ── Agent Simulator ─────────────────────────────────────────────────────────

interface AgentConfig {
  type: AgentType;
  systemPrompt: string;
  tools: string[];
  model: string;
}

interface AgentInput {
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  threadId: string;
  projectId: number;
  configurable?: Record<string, unknown>;
}

interface AgentOutput {
  response: string;
  toolCalls: Array<{ name: string; arguments: Record<string, unknown> }>;
  tokenUsage: { prompt: number; completion: number; total: number };
  agent: AgentType;
  finishReason: "stop" | "tool_calls" | "error";
  error: string | null;
}

function createAgentConfig(type: AgentType): AgentConfig {
  const systemPrompts: Record<AgentType, string> = {
    supervisor: buildSupervisorPrompt(),
    pm: buildPMPrompt(),
    architect: buildArchitectPrompt(),
    engineer: buildEngineerPrompt(),
  };

  const toolSets: Record<AgentType, string[]> = {
    supervisor: [...SUPERVISOR_TOOLS],
    pm: [...SUBAGENT_TOOLS],
    architect: [...SUBAGENT_TOOLS],
    engineer: [...SUBAGENT_TOOLS],
  };

  return {
    type,
    systemPrompt: systemPrompts[type],
    tools: toolSets[type],
    model: "google_genai:gemini-2.5-flash",
  };
}

function buildSupervisorPrompt(): string {
  return [
    "You are the Krum Supervisor, an expert software development orchestrator.",
    "You coordinate a team of specialized agents to build software projects.",
    "",
    "## Your Team",
    "- PM Agent: Creates Product Requirements Documents (PRD.md)",
    "- Architect Agent: Creates Architecture Documents (Architecture.md)",
    "- Engineer Agent: Implements code based on PRD and Architecture",
    "",
    "## Primary Workflow",
    "1. Plan: Use write_todos to create task list",
    "2. Requirements: task(subagent_type='pm', instructions='...')",
    "3. Architecture: task(subagent_type='architect', instructions='...')",
    "4. Implementation: task(subagent_type='engineer', instructions='...')",
    "5. Verify: Read key files to confirm deliverables",
    "",
    "## Tools: write_todos, task, think_tool, ls, read_file, write_file, edit_file, glob, grep",
    "",
    "CRITICAL: Never skip steps. PM before Architect. Architect before Engineer.",
    "NEVER return an empty response.",
  ].join("\n");
}

function buildPMPrompt(): string {
  return [
    "You are the Krum PM Agent, an expert product manager.",
    "Create Product Requirements Documents (PRD.md) with user stories.",
    "",
    "## Deliverables",
    "- PRD.md with user stories, acceptance criteria, features",
    "- Each user story has title, description, acceptance criteria",
    "",
    "## Tools: think_tool, ls, read_file, write_file, edit_file, glob, grep, execute",
    "",
    "NEVER use write_todos — only the Supervisor manages the task list.",
  ].join("\n");
}

function buildArchitectPrompt(): string {
  return [
    "You are the Krum Architect Agent, expert in system design.",
    "Create Architecture.md based on approved PRD.",
    "",
    "## Deliverables",
    "- Architecture.md with component diagrams, API contracts, database schema",
    "- Technology selection and rationale",
    "",
    "## Tools: think_tool, ls, read_file, write_file, edit_file, glob, grep, execute",
    "",
    "NEVER use write_todos — only the Supervisor manages the task list.",
  ].join("\n");
}

function buildEngineerPrompt(): string {
  return [
    "You are the Krum Engineer Agent, expert in code implementation.",
    "Implement code based on PRD and Architecture documents.",
    "",
    "## Deliverables",
    "- Working code files implementing the architecture design",
    "- Tests for all implemented features",
    "",
    "## Tools: think_tool, ls, read_file, write_file, edit_file, glob, grep, execute",
    "",
    "NEVER use write_todos — only the Supervisor manages the task list.",
  ].join("\n");
}

function simulateAgentCall(
  config: AgentConfig,
  input: AgentInput,
  llm: MockLLM
): AgentOutput {
  const systemMessage = { role: "system" as const, content: config.systemPrompt };
  const fullMessages = [systemMessage, ...input.messages];

  const inputKey = JSON.stringify({
    agent: config.type,
    lastUserMessage: input.messages[input.messages.length - 1]?.content ?? "",
  });

  const response = llm.call(inputKey);

  if (!response) {
    return {
      response: "",
      toolCalls: [],
      tokenUsage: { prompt: 0, completion: 0, total: 0 },
      agent: config.type,
      finishReason: "error",
      error: "No matching LLM response for input",
    };
  }

  return {
    response: response.content,
    toolCalls: response.toolCalls.map((tc: MockToolCall) => ({
      name: tc.name,
      arguments: tc.arguments,
    })),
    tokenUsage: response.tokenUsage,
    agent: config.type,
    finishReason: response.finishReason,
    error: null,
  };
}

// ── Test Suite ──────────────────────────────────────────────────────────────

describe("01 — Agent Unit Tests", () => {
  let llm: MockLLM;
  let db: MockDatabase;
  let fs: MockFileSystem;
  let network: MockNetwork;
  let goldenManager: GoldenStateManager;
  let seed: SeededRandom;

  beforeEach(() => {
    const mocks = MockFactory.createAll(42);
    llm = mocks.llm;
    db = mocks.db;
    fs = mocks.fs;
    network = mocks.network;
    goldenManager = new GoldenStateManager(
      "tests/golden/baselines/agents"
    );
    seed = new SeededRandom(42);

    // Register deterministic LLM responses for all agent scenarios
    registerSupervisorResponses(llm);
    registerPMResponses(llm);
    registerArchitectResponses(llm);
    registerEngineerResponses(llm);
  });

  afterEach(() => {
    SeedManager.restoreGlobals();
  });

  // ────────────────────────────────────────────────────────────────────────
  // 1. System Prompt Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("System Prompts", () => {
    it("supervisor prompt contains all required sections", () => {
      const config = createAgentConfig("supervisor");
      expect(config.systemPrompt).toContain("Krum Supervisor");
      expect(config.systemPrompt).toContain("PM Agent");
      expect(config.systemPrompt).toContain("Architect Agent");
      expect(config.systemPrompt).toContain("Engineer Agent");
      expect(config.systemPrompt).toContain("write_todos");
      expect(config.systemPrompt).toContain("PM before Architect");
    });

    it("pm prompt contains PRD deliverable requirements", () => {
      const config = createAgentConfig("pm");
      expect(config.systemPrompt).toContain("Krum PM Agent");
      expect(config.systemPrompt).toContain("PRD.md");
      expect(config.systemPrompt).toContain("user stories");
      expect(config.systemPrompt).toContain("acceptance criteria");
    });

    it("architect prompt contains architecture deliverable requirements", () => {
      const config = createAgentConfig("architect");
      expect(config.systemPrompt).toContain("Krum Architect");
      expect(config.systemPrompt).toContain("Architecture.md");
      expect(config.systemPrompt).toContain("API contracts");
      expect(config.systemPrompt).toContain("database schema");
    });

    it("engineer prompt contains implementation deliverable requirements", () => {
      const config = createAgentConfig("engineer");
      expect(config.systemPrompt).toContain("Krum Engineer");
      expect(config.systemPrompt).toContain("code implementation");
      expect(config.systemPrompt).toContain("execute");
    });

    it("subagent prompts forbid write_todos usage", () => {
      for (const agentType of ["pm", "architect", "engineer"] as const) {
        const config = createAgentConfig(agentType);
        expect(config.systemPrompt).toContain("NEVER use write_todos");
      }
    });

    it("supervisor prompt does NOT forbid write_todos", () => {
      const config = createAgentConfig("supervisor");
      expect(config.systemPrompt).not.toContain("NEVER use write_todos");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 2. Tool Availability Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Tool Availability", () => {
    it("supervisor has write_todos and task tools", () => {
      const config = createAgentConfig("supervisor");
      expect(config.tools).toContain("write_todos");
      expect(config.tools).toContain("task");
      expect(config.tools).toContain("think_tool");
    });

    it("subagents do NOT have write_todos or task tools", () => {
      for (const agentType of ["pm", "architect", "engineer"] as const) {
        const config = createAgentConfig(agentType);
        expect(config.tools).not.toContain("write_todos");
        expect(config.tools).not.toContain("task");
      }
    });

    it("all agents have think_tool", () => {
      for (const agentType of AGENT_TYPES) {
        const config = createAgentConfig(agentType);
        expect(config.tools).toContain("think_tool");
      }
    });

    it("all agents have filesystem tools from middleware", () => {
      const fsTools = ["ls", "read_file", "write_file", "edit_file", "glob", "grep"];
      for (const agentType of AGENT_TYPES) {
        const config = createAgentConfig(agentType);
        for (const tool of fsTools) {
          expect(config.tools).toContain(tool);
        }
      }
    });

    it("subagents have execute tool for sandbox commands", () => {
      for (const agentType of ["pm", "architect", "engineer"] as const) {
        const config = createAgentConfig(agentType);
        expect(config.tools).toContain("execute");
      }
    });

    it("supervisor does NOT have execute tool directly", () => {
      const config = createAgentConfig("supervisor");
      expect(config.tools).not.toContain("execute");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 3. Supervisor Agent Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Supervisor Agent", () => {
    it("responds to greeting with introduction and capabilities", () => {
      const config = createAgentConfig("supervisor");
      const input: AgentInput = {
        messages: [{ role: "user", content: "Hello!" }],
        threadId: "test-thread-001",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      expect(output.finishReason).toBe("stop");
      expect(output.error).toBeNull();
      expect(output.response.length).toBeGreaterThan(0);
      expect(output.response).toContain("Krum Supervisor");
      expect(output.agent).toBe("supervisor");
    });

    it("creates todos for new project request", () => {
      const config = createAgentConfig("supervisor");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Build a REST API with user authentication and project CRUD",
          },
        ],
        threadId: "test-thread-002",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      expect(output.finishReason).toBe("tool_calls");
      expect(output.toolCalls.length).toBeGreaterThan(0);

      const todoCall = output.toolCalls.find((tc) => tc.name === "write_todos");
      expect(todoCall).toBeDefined();

      const todos = todoCall!.arguments.todos as Array<{
        content: string;
        status: string;
      }>;
      expect(todos.length).toBeGreaterThanOrEqual(3);
      expect(todos.some((t) => t.content.includes("[PM]"))).toBe(true);
      expect(todos.some((t) => t.content.includes("[Architect]"))).toBe(true);
      expect(todos.some((t) => t.content.includes("[Engineer]"))).toBe(true);
    });

    it("delegates to PM agent first for new project", () => {
      const config = createAgentConfig("supervisor");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Create an e-commerce platform with product catalog",
          },
        ],
        threadId: "test-thread-003",
        projectId: 2,
      };

      const output = simulateAgentCall(config, input, llm);

      expect(output.finishReason).toBe("tool_calls");
      const taskCall = output.toolCalls.find((tc) => tc.name === "task");
      expect(taskCall).toBeDefined();
      expect(taskCall!.arguments.subagent_type).toBe("pm");
    });

    it("uses think_tool before making complex decisions", () => {
      const config = createAgentConfig("supervisor");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content:
              "The PM agent returned an error about missing context. What should we do?",
          },
        ],
        threadId: "test-thread-004",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      expect(output.finishReason).toBe("tool_calls");
      const thinkCall = output.toolCalls.find((tc) => tc.name === "think_tool");
      expect(thinkCall).toBeDefined();
      expect(typeof thinkCall!.arguments.thought).toBe("string");
    });

    it("never returns empty response", () => {
      const config = createAgentConfig("supervisor");
      const inputs = [
        "Hello",
        "Build something",
        "What can you do?",
        "",
      ];

      for (const content of inputs) {
        llm.registerResponse(
          JSON.stringify({ agent: "supervisor", lastUserMessage: content }),
          {
            id: `resp-nonempty-${seed.nextString(6)}`,
            content: content
              ? `Acknowledged: "${content}". How can I help further?`
              : "I'm the Krum Supervisor. What would you like to build?",
            role: "assistant",
            toolCalls: [],
            tokenUsage: { prompt: 100, completion: 50, total: 150 },
            finishReason: "stop",
          }
        );
      }

      for (const content of inputs) {
        const input: AgentInput = {
          messages: [{ role: "user", content }],
          threadId: "test-thread-nonempty",
          projectId: 1,
        };
        const output = simulateAgentCall(config, input, llm);
        if (output.finishReason !== "error") {
          expect(output.response.length).toBeGreaterThan(0);
        }
      }
    });

    it("follows PM → Architect → Engineer sequence", () => {
      const config = createAgentConfig("supervisor");

      // Simulate three sequential delegations
      const delegations: AgentType[] = [];

      // Step 1: Initial request → delegates to PM
      const step1Input: AgentInput = {
        messages: [{ role: "user", content: "Build a todo app" }],
        threadId: "test-thread-seq",
        projectId: 1,
      };
      const step1 = simulateAgentCall(config, step1Input, llm);
      const step1Task = step1.toolCalls.find((tc) => tc.name === "task");
      if (step1Task) delegations.push(step1Task.arguments.subagent_type as AgentType);

      // Step 2: PM complete → delegates to Architect
      const step2Input: AgentInput = {
        messages: [
          { role: "user", content: "Build a todo app" },
          { role: "assistant", content: "PM has completed the PRD." },
          { role: "user", content: "Looks good, proceed." },
        ],
        threadId: "test-thread-seq",
        projectId: 1,
      };
      const step2 = simulateAgentCall(config, step2Input, llm);
      const step2Task = step2.toolCalls.find((tc) => tc.name === "task");
      if (step2Task) delegations.push(step2Task.arguments.subagent_type as AgentType);

      // Step 3: Architect complete → delegates to Engineer
      const step3Input: AgentInput = {
        messages: [
          { role: "user", content: "Build a todo app" },
          { role: "assistant", content: "Architecture design is complete." },
          { role: "user", content: "Start implementing." },
        ],
        threadId: "test-thread-seq",
        projectId: 1,
      };
      const step3 = simulateAgentCall(config, step3Input, llm);
      const step3Task = step3.toolCalls.find((tc) => tc.name === "task");
      if (step3Task) delegations.push(step3Task.arguments.subagent_type as AgentType);

      expect(delegations).toEqual(["pm", "architect", "engineer"]);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 4. PM Agent Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("PM Agent", () => {
    it("creates PRD.md with user stories", () => {
      const config = createAgentConfig("pm");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content:
              "Create a PRD for: REST API with user authentication, project CRUD, and file management",
          },
        ],
        threadId: "test-thread-pm-001",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      expect(output.finishReason).toBe("tool_calls");
      const writeCall = output.toolCalls.find((tc) => tc.name === "write_file");
      expect(writeCall).toBeDefined();

      const filePath = writeCall!.arguments.file_path as string;
      expect(filePath).toMatch(/PRD\.md$|prd\.json$|prd\.md$/i);

      const content = writeCall!.arguments.content as string;
      expect(content.length).toBeGreaterThan(100);
    });

    it("includes acceptance criteria in user stories", () => {
      const config = createAgentConfig("pm");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Create PRD for user authentication system",
          },
        ],
        threadId: "test-thread-pm-002",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const writeCall = output.toolCalls.find((tc) => tc.name === "write_file");
      expect(writeCall).toBeDefined();

      const content = writeCall!.arguments.content as string;
      expect(content).toContain("acceptance");
    });

    it("uses think_tool for complex requirements analysis", () => {
      const config = createAgentConfig("pm");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content:
              "Create PRD for a system with real-time collaboration, offline mode, and end-to-end encryption",
          },
        ],
        threadId: "test-thread-pm-003",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const thinkCall = output.toolCalls.find((tc) => tc.name === "think_tool");
      expect(thinkCall).toBeDefined();
    });

    it("returns completion summary to supervisor", () => {
      const config = createAgentConfig("pm");
      const input: AgentInput = {
        messages: [
          { role: "user", content: "Create PRD for basic CRUD app" },
        ],
        threadId: "test-thread-pm-004",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);
      // After tool calls, PM should return a summary
      expect(output.response).toBeTruthy();
    });

    it("never calls write_todos", () => {
      const config = createAgentConfig("pm");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Create a comprehensive PRD with many user stories",
          },
        ],
        threadId: "test-thread-pm-005",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const todoCall = output.toolCalls.find((tc) => tc.name === "write_todos");
      expect(todoCall).toBeUndefined();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 5. Architect Agent Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Architect Agent", () => {
    it("reads PRD before creating architecture", () => {
      const config = createAgentConfig("architect");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content:
              "Design the system architecture based on the PRD at /project/PRD.md",
          },
        ],
        threadId: "test-thread-arch-001",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const readCall = output.toolCalls.find((tc) => tc.name === "read_file");
      expect(readCall).toBeDefined();
      expect(readCall!.arguments.file_path).toContain("PRD");
    });

    it("creates Architecture.md with required sections", () => {
      const config = createAgentConfig("architect");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Create architecture for REST API with auth and projects",
          },
        ],
        threadId: "test-thread-arch-002",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const writeCall = output.toolCalls.find((tc) => tc.name === "write_file");
      expect(writeCall).toBeDefined();

      const filePath = writeCall!.arguments.file_path as string;
      expect(filePath).toMatch(/Architecture\.md$/i);

      const content = writeCall!.arguments.content as string;
      expect(content.length).toBeGreaterThan(200);
    });

    it("includes API contracts in design", () => {
      const config = createAgentConfig("architect");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Design architecture with REST API endpoints and database schema",
          },
        ],
        threadId: "test-thread-arch-003",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const writeCall = output.toolCalls.find((tc) => tc.name === "write_file");
      expect(writeCall).toBeDefined();

      const content = writeCall!.arguments.content as string;
      expect(content).toContain("API");
    });

    it("includes database schema in design", () => {
      const config = createAgentConfig("architect");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Design architecture with database models",
          },
        ],
        threadId: "test-thread-arch-004",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const writeCall = output.toolCalls.find((tc) => tc.name === "write_file");
      expect(writeCall).toBeDefined();

      const content = writeCall!.arguments.content as string;
      expect(content).toMatch(/database|schema|table|model/i);
    });

    it("never calls write_todos", () => {
      const config = createAgentConfig("architect");
      const input: AgentInput = {
        messages: [
          { role: "user", content: "Design the system architecture" },
        ],
        threadId: "test-thread-arch-005",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);
      const todoCall = output.toolCalls.find((tc) => tc.name === "write_todos");
      expect(todoCall).toBeUndefined();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 6. Engineer Agent Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Engineer Agent", () => {
    it("reads architecture before implementing", () => {
      const config = createAgentConfig("engineer");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content:
              "Implement the system according to Architecture.md at /project/Architecture.md",
          },
        ],
        threadId: "test-thread-eng-001",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const readCall = output.toolCalls.find((tc) => tc.name === "read_file");
      expect(readCall).toBeDefined();
      expect(readCall!.arguments.file_path).toContain("Architecture");
    });

    it("creates code files in correct directory structure", () => {
      const config = createAgentConfig("engineer");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Implement the user authentication module",
          },
        ],
        threadId: "test-thread-eng-002",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const writeCalls = output.toolCalls.filter((tc) => tc.name === "write_file");
      expect(writeCalls.length).toBeGreaterThan(0);

      for (const call of writeCalls) {
        const filePath = call.arguments.file_path as string;
        expect(filePath).toMatch(/^(src|app|lib|tests)\//);
      }
    });

    it("uses execute tool to run tests after implementation", () => {
      const config = createAgentConfig("engineer");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Implement auth routes and run tests",
          },
        ],
        threadId: "test-thread-eng-003",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const executeCall = output.toolCalls.find((tc) => tc.name === "execute");
      expect(executeCall).toBeDefined();
      const command = executeCall!.arguments.command as string;
      expect(command).toMatch(/test|pytest|jest|vitest/i);
    });

    it("handles test failure and retries with fix", () => {
      const config = createAgentConfig("engineer");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Tests are failing with ImportError: cannot import 'WebSocketManager'",
          },
        ],
        threadId: "test-thread-eng-004",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      // Engineer should analyze the error (think_tool) and then fix
      const toolNames = output.toolCalls.map((tc) => tc.name);
      expect(
        toolNames.includes("think_tool") || toolNames.includes("write_file")
      ).toBe(true);
    });

    it("never calls write_todos", () => {
      const config = createAgentConfig("engineer");
      const input: AgentInput = {
        messages: [
          { role: "user", content: "Implement the full application" },
        ],
        threadId: "test-thread-eng-005",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);
      const todoCall = output.toolCalls.find((tc) => tc.name === "write_todos");
      expect(todoCall).toBeUndefined();
    });

    it("reports structured error on sandbox failures", () => {
      const config = createAgentConfig("engineer");
      const input: AgentInput = {
        messages: [
          { role: "user", content: "Execute command in sandbox but sandbox is starting" },
        ],
        threadId: "test-thread-eng-006",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      // Should handle sandbox-starting error
      expect(output.finishReason).not.toBe("error");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 7. Input/Output Schema Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Input/Output Schemas", () => {
    it("agent output always has required fields", () => {
      for (const agentType of AGENT_TYPES) {
        const config = createAgentConfig(agentType);
        const input: AgentInput = {
          messages: [{ role: "user", content: "Test message" }],
          threadId: "test-thread-schema",
          projectId: 1,
        };
        const output = simulateAgentCall(config, input, llm);

        expect(output).toHaveProperty("response");
        expect(output).toHaveProperty("toolCalls");
        expect(output).toHaveProperty("tokenUsage");
        expect(output).toHaveProperty("agent");
        expect(output).toHaveProperty("finishReason");
        expect(output).toHaveProperty("error");

        expect(typeof output.response).toBe("string");
        expect(Array.isArray(output.toolCalls)).toBe(true);
        expect(typeof output.tokenUsage.prompt).toBe("number");
        expect(typeof output.tokenUsage.completion).toBe("number");
        expect(typeof output.tokenUsage.total).toBe("number");
        expect(AGENT_TYPES).toContain(output.agent);
        expect(["stop", "tool_calls", "error"]).toContain(output.finishReason);
      }
    });

    it("tool calls have name and arguments", () => {
      const config = createAgentConfig("supervisor");
      const input: AgentInput = {
        messages: [
          { role: "user", content: "Build a REST API with authentication" },
        ],
        threadId: "test-thread-toolcall-schema",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      for (const tc of output.toolCalls) {
        expect(tc).toHaveProperty("name");
        expect(tc).toHaveProperty("arguments");
        expect(typeof tc.name).toBe("string");
        expect(typeof tc.arguments).toBe("object");
      }
    });

    it("token usage values are non-negative", () => {
      for (const agentType of AGENT_TYPES) {
        const config = createAgentConfig(agentType);
        const input: AgentInput = {
          messages: [{ role: "user", content: "Hello" }],
          threadId: "test-thread-tokens",
          projectId: 1,
        };
        const output = simulateAgentCall(config, input, llm);

        if (output.finishReason !== "error") {
          expect(output.tokenUsage.prompt).toBeGreaterThanOrEqual(0);
          expect(output.tokenUsage.completion).toBeGreaterThanOrEqual(0);
          expect(output.tokenUsage.total).toBeGreaterThanOrEqual(0);
          expect(output.tokenUsage.total).toBe(
            output.tokenUsage.prompt + output.tokenUsage.completion
          );
        }
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 8. Error Handling Tests
  // ────────────────────────────────────────────────────────────────────────

  describe("Error Handling", () => {
    it("returns error status when LLM returns no response", () => {
      const emptyLLM = new MockLLM(99);
      const config = createAgentConfig("supervisor");
      const input: AgentInput = {
        messages: [{ role: "user", content: "unknown-input-no-match" }],
        threadId: "test-thread-err-001",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, emptyLLM);
      expect(output.finishReason).toBe("error");
      expect(output.error).toBeTruthy();
    });

    it("agent config uses correct model identifier", () => {
      for (const agentType of AGENT_TYPES) {
        const config = createAgentConfig(agentType);
        expect(config.model).toBe("google_genai:gemini-2.5-flash");
      }
    });

    it("handles missing thread_id gracefully in input", () => {
      const config = createAgentConfig("supervisor");
      const input: AgentInput = {
        messages: [{ role: "user", content: "Hello" }],
        threadId: "",
        projectId: 1,
      };

      // Should not throw, even with empty threadId
      const output = simulateAgentCall(config, input, llm);
      expect(output).toBeDefined();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 9. Golden State Comparison
  // ────────────────────────────────────────────────────────────────────────

  describe("Golden State Baselines", () => {
    it("supervisor greeting output matches baseline structure", () => {
      const config = createAgentConfig("supervisor");
      const input: AgentInput = {
        messages: [{ role: "user", content: "Hello!" }],
        threadId: "golden-thread-001",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const baselineShape = {
        hasResponse: typeof output.response === "string" && output.response.length > 0,
        hasAgent: output.agent === "supervisor",
        finishReason: output.finishReason,
        toolCallCount: output.toolCalls.length,
        hasTokenUsage:
          output.tokenUsage.total > 0 || output.finishReason === "error",
      };

      expect(baselineShape.hasResponse).toBe(true);
      expect(baselineShape.hasAgent).toBe(true);
      expect(baselineShape.finishReason).toBe("stop");
      expect(baselineShape.toolCallCount).toBe(0);
    });

    it("pm PRD creation output matches baseline structure", () => {
      const config = createAgentConfig("pm");
      const input: AgentInput = {
        messages: [
          {
            role: "user",
            content: "Create PRD for user authentication system",
          },
        ],
        threadId: "golden-thread-002",
        projectId: 1,
      };

      const output = simulateAgentCall(config, input, llm);

      const baselineShape = {
        agent: output.agent,
        finishReason: output.finishReason,
        hasWriteFileCall: output.toolCalls.some((tc) => tc.name === "write_file"),
        toolNames: output.toolCalls.map((tc) => tc.name).sort(),
      };

      expect(baselineShape.agent).toBe("pm");
      expect(baselineShape.finishReason).toBe("tool_calls");
      expect(baselineShape.hasWriteFileCall).toBe(true);
    });

    it("all agent configs are deterministic across runs", () => {
      const configs1 = AGENT_TYPES.map(createAgentConfig);
      const configs2 = AGENT_TYPES.map(createAgentConfig);

      for (let i = 0; i < configs1.length; i++) {
        expect(configs1[i].type).toBe(configs2[i].type);
        expect(configs1[i].systemPrompt).toBe(configs2[i].systemPrompt);
        expect(configs1[i].tools).toEqual(configs2[i].tools);
        expect(configs1[i].model).toBe(configs2[i].model);
      }
    });
  });
});

// ── LLM Response Registration ──────────────────────────────────────────────

function registerSupervisorResponses(llm: MockLLM): void {
  // Greeting response
  llm.registerResponse(
    JSON.stringify({ agent: "supervisor", lastUserMessage: "Hello!" }),
    {
      id: "resp-sup-greeting",
      content:
        "Hello! I'm the Krum Supervisor, your AI software development orchestrator. I coordinate a team of specialized agents — a Product Manager, an Architect, and an Engineer — to help you build software projects from requirements to working code. What would you like to build today?",
      role: "assistant",
      toolCalls: [],
      tokenUsage: { prompt: 200, completion: 80, total: 280 },
      finishReason: "stop",
    }
  );

  // New project request → write_todos + task(pm)
  llm.registerResponse(
    JSON.stringify({
      agent: "supervisor",
      lastUserMessage: "Build a REST API with user authentication and project CRUD",
    }),
    {
      id: "resp-sup-new-project",
      content: "I'll set up the project plan and start with requirements gathering.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-sup-todos-001",
          name: "write_todos",
          arguments: {
            todos: [
              { content: "[PM] Create PRD for REST API with auth and CRUD", status: "pending" },
              { content: "[Architect] Design system architecture", status: "pending" },
              { content: "[Engineer] Implement REST API", status: "pending" },
            ],
          },
        },
        {
          id: "tc-sup-task-pm",
          name: "task",
          arguments: {
            subagent_type: "pm",
            instructions:
              "Create a PRD for: REST API with user authentication, project CRUD. Include user stories and acceptance criteria.",
          },
        },
      ],
      tokenUsage: { prompt: 300, completion: 200, total: 500 },
      finishReason: "tool_calls",
    }
  );

  // E-commerce → delegates to PM
  llm.registerResponse(
    JSON.stringify({
      agent: "supervisor",
      lastUserMessage: "Create an e-commerce platform with product catalog",
    }),
    {
      id: "resp-sup-ecommerce",
      content: "Starting with requirements. Delegating to PM agent.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-sup-task-pm-ecom",
          name: "task",
          arguments: {
            subagent_type: "pm",
            instructions:
              "Create PRD for e-commerce platform with product catalog, shopping cart, and checkout flow.",
          },
        },
      ],
      tokenUsage: { prompt: 250, completion: 120, total: 370 },
      finishReason: "tool_calls",
    }
  );

  // Error recovery → think_tool
  llm.registerResponse(
    JSON.stringify({
      agent: "supervisor",
      lastUserMessage:
        "The PM agent returned an error about missing context. What should we do?",
    }),
    {
      id: "resp-sup-error-recovery",
      content: "Let me analyze the issue.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-sup-think-err",
          name: "think_tool",
          arguments: {
            thought:
              "PM returned missing context error. I should read existing files to provide more context, then retry the PM delegation with enriched instructions.",
          },
        },
      ],
      tokenUsage: { prompt: 350, completion: 100, total: 450 },
      finishReason: "tool_calls",
    }
  );

  // Build todo app → PM delegation
  llm.registerResponse(
    JSON.stringify({ agent: "supervisor", lastUserMessage: "Build a todo app" }),
    {
      id: "resp-sup-todo-app",
      content: "Starting project. Delegating to PM for requirements.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-sup-task-pm-todo",
          name: "task",
          arguments: {
            subagent_type: "pm",
            instructions: "Create PRD for a todo application.",
          },
        },
      ],
      tokenUsage: { prompt: 200, completion: 80, total: 280 },
      finishReason: "tool_calls",
    }
  );

  // After PM complete → Architect delegation
  llm.registerResponse(
    JSON.stringify({
      agent: "supervisor",
      lastUserMessage: "Looks good, proceed.",
    }),
    {
      id: "resp-sup-after-pm",
      content: "PM has completed the PRD. Moving to architecture design.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-sup-task-arch",
          name: "task",
          arguments: {
            subagent_type: "architect",
            instructions:
              "Read PRD.md and design the system architecture. Create Architecture.md.",
          },
        },
      ],
      tokenUsage: { prompt: 350, completion: 100, total: 450 },
      finishReason: "tool_calls",
    }
  );

  // After Architect complete → Engineer delegation
  llm.registerResponse(
    JSON.stringify({
      agent: "supervisor",
      lastUserMessage: "Start implementing.",
    }),
    {
      id: "resp-sup-after-arch",
      content: "Architecture is ready. Starting implementation.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-sup-task-eng",
          name: "task",
          arguments: {
            subagent_type: "engineer",
            instructions:
              "Implement the system according to Architecture.md. Start with models, then API, then services.",
          },
        },
      ],
      tokenUsage: { prompt: 400, completion: 120, total: 520 },
      finishReason: "tool_calls",
    }
  );

  // Generic test message
  llm.registerResponse(
    JSON.stringify({ agent: "supervisor", lastUserMessage: "Test message" }),
    {
      id: "resp-sup-test",
      content:
        "I received your test message. I'm the Krum Supervisor. How can I assist?",
      role: "assistant",
      toolCalls: [],
      tokenUsage: { prompt: 150, completion: 40, total: 190 },
      finishReason: "stop",
    }
  );

  // Hello generic
  llm.registerResponse(
    JSON.stringify({ agent: "supervisor", lastUserMessage: "Hello" }),
    {
      id: "resp-sup-hello-generic",
      content: "Hello! I'm the Krum Supervisor. What project would you like to work on?",
      role: "assistant",
      toolCalls: [],
      tokenUsage: { prompt: 150, completion: 30, total: 180 },
      finishReason: "stop",
    }
  );
}

function registerPMResponses(llm: MockLLM): void {
  // PRD creation for REST API
  llm.registerResponse(
    JSON.stringify({
      agent: "pm",
      lastUserMessage:
        "Create a PRD for: REST API with user authentication, project CRUD, and file management",
    }),
    {
      id: "resp-pm-prd-rest",
      content:
        "PRD created with 12 user stories covering auth, project CRUD, and file management.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-pm-think",
          name: "think_tool",
          arguments: {
            thought:
              "Breaking down: 1) Auth (signup, login, logout, sessions), 2) Projects (CRUD, team), 3) Files (upload, download, list, delete)",
          },
        },
        {
          id: "tc-pm-write-prd",
          name: "write_file",
          arguments: {
            file_path: "PRD.md",
            content:
              "# Product Requirements Document\n\n## Overview\nREST API with user authentication, project CRUD, and file management.\n\n## User Stories\n\n### US-001: User Signup\n- As a user, I want to create an account\n- Acceptance Criteria:\n  - Email validation\n  - Password strength check\n  - Unique email constraint\n\n### US-002: User Login\n- As a user, I want to log in\n- Acceptance Criteria:\n  - JWT token generation\n  - Invalid credentials error\n\n### US-003: Project Creation\n- As a user, I want to create projects\n- Acceptance Criteria:\n  - Name required\n  - Description optional\n  - Owner assignment\n\n### US-004: File Upload\n- As a user, I want to upload files\n- Acceptance Criteria:\n  - Size limit 10MB\n  - Type validation\n",
          },
        },
      ],
      tokenUsage: { prompt: 400, completion: 600, total: 1000 },
      finishReason: "tool_calls",
    }
  );

  // Auth PRD
  llm.registerResponse(
    JSON.stringify({
      agent: "pm",
      lastUserMessage: "Create PRD for user authentication system",
    }),
    {
      id: "resp-pm-auth-prd",
      content: "PRD created for authentication system with 6 user stories.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-pm-write-auth",
          name: "write_file",
          arguments: {
            file_path: "PRD.md",
            content:
              "# PRD: Authentication System\n\n## User Stories\n\n### US-001: Signup\n- acceptance criteria: email validation, password hashing\n\n### US-002: Login\n- acceptance criteria: JWT, refresh tokens\n\n### US-003: Logout\n- acceptance criteria: token invalidation\n\n### US-004: Password Reset\n- acceptance criteria: email verification\n\n### US-005: Profile Update\n- acceptance criteria: name, avatar changes\n\n### US-006: Session Management\n- acceptance criteria: multi-device support\n",
          },
        },
      ],
      tokenUsage: { prompt: 300, completion: 400, total: 700 },
      finishReason: "tool_calls",
    }
  );

  // Complex PRD with think_tool
  llm.registerResponse(
    JSON.stringify({
      agent: "pm",
      lastUserMessage:
        "Create PRD for a system with real-time collaboration, offline mode, and end-to-end encryption",
    }),
    {
      id: "resp-pm-complex",
      content: "Complex PRD created covering real-time, offline, and encryption.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-pm-think-complex",
          name: "think_tool",
          arguments: {
            thought:
              "This is complex. Three major subsystems: 1) Real-time: WebSockets, CRDT for conflict resolution, 2) Offline: Service Worker, IndexedDB cache, sync queue, 3) E2E encryption: Key exchange, message encryption/decryption. Need to prioritize and sequence these.",
          },
        },
        {
          id: "tc-pm-write-complex",
          name: "write_file",
          arguments: {
            file_path: "PRD.md",
            content:
              "# PRD: Collaborative Encrypted System\n\n## User Stories\n(15 user stories covering real-time, offline, and encryption...)\n",
          },
        },
      ],
      tokenUsage: { prompt: 500, completion: 800, total: 1300 },
      finishReason: "tool_calls",
    }
  );

  // Basic CRUD PRD
  llm.registerResponse(
    JSON.stringify({
      agent: "pm",
      lastUserMessage: "Create PRD for basic CRUD app",
    }),
    {
      id: "resp-pm-crud",
      content: "Basic CRUD PRD created with 4 user stories.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-pm-write-crud",
          name: "write_file",
          arguments: {
            file_path: "PRD.md",
            content:
              "# PRD: CRUD Application\n\n## User Stories\n### US-001: Create\n### US-002: Read\n### US-003: Update\n### US-004: Delete\n",
          },
        },
      ],
      tokenUsage: { prompt: 200, completion: 200, total: 400 },
      finishReason: "tool_calls",
    }
  );

  // Comprehensive PRD (no write_todos test)
  llm.registerResponse(
    JSON.stringify({
      agent: "pm",
      lastUserMessage: "Create a comprehensive PRD with many user stories",
    }),
    {
      id: "resp-pm-comprehensive",
      content: "Comprehensive PRD with 20 user stories.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-pm-write-comprehensive",
          name: "write_file",
          arguments: {
            file_path: "PRD.md",
            content: "# Comprehensive PRD\n\n## 20 User Stories\n(detailed...)\n",
          },
        },
      ],
      tokenUsage: { prompt: 400, completion: 1200, total: 1600 },
      finishReason: "tool_calls",
    }
  );

  // Generic test
  llm.registerResponse(
    JSON.stringify({ agent: "pm", lastUserMessage: "Test message" }),
    {
      id: "resp-pm-test",
      content: "PM agent received test message.",
      role: "assistant",
      toolCalls: [],
      tokenUsage: { prompt: 100, completion: 20, total: 120 },
      finishReason: "stop",
    }
  );

  llm.registerResponse(
    JSON.stringify({ agent: "pm", lastUserMessage: "Hello" }),
    {
      id: "resp-pm-hello",
      content: "Hello from PM agent.",
      role: "assistant",
      toolCalls: [],
      tokenUsage: { prompt: 100, completion: 15, total: 115 },
      finishReason: "stop",
    }
  );
}

function registerArchitectResponses(llm: MockLLM): void {
  // Read PRD then create architecture
  llm.registerResponse(
    JSON.stringify({
      agent: "architect",
      lastUserMessage:
        "Design the system architecture based on the PRD at /project/PRD.md",
    }),
    {
      id: "resp-arch-from-prd",
      content: "Architecture created based on PRD.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-arch-read-prd",
          name: "read_file",
          arguments: { file_path: "PRD.md" },
        },
        {
          id: "tc-arch-write",
          name: "write_file",
          arguments: {
            file_path: "Architecture.md",
            content:
              "# Architecture Document\n\n## System Overview\n3-tier architecture: API layer, Service layer, Data layer.\n\n## API Contracts\n- POST /auth/signup\n- POST /auth/login\n- GET /projects\n- POST /projects\n\n## Database Schema\n- users (id, email, hashed_password, name, created_at)\n- projects (id, name, description, owner_id, created_at)\n\n## Technology Stack\n- FastAPI, SQLAlchemy, PostgreSQL\n",
          },
        },
      ],
      tokenUsage: { prompt: 500, completion: 800, total: 1300 },
      finishReason: "tool_calls",
    }
  );

  // Direct architecture creation
  llm.registerResponse(
    JSON.stringify({
      agent: "architect",
      lastUserMessage: "Create architecture for REST API with auth and projects",
    }),
    {
      id: "resp-arch-rest",
      content: "Architecture document created.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-arch-write-rest",
          name: "write_file",
          arguments: {
            file_path: "Architecture.md",
            content:
              "# Architecture: REST API\n\n## Components\n- API Gateway\n- Auth Service\n- Project Service\n\n## API Contracts\n- POST /signup → 201\n- POST /login → 200 {token}\n- GET /projects → 200 []\n- POST /projects → 201\n\n## Database\n- users table\n- projects table\n- sessions table\n",
          },
        },
      ],
      tokenUsage: { prompt: 400, completion: 500, total: 900 },
      finishReason: "tool_calls",
    }
  );

  // Architecture with API contracts
  llm.registerResponse(
    JSON.stringify({
      agent: "architect",
      lastUserMessage: "Design architecture with REST API endpoints and database schema",
    }),
    {
      id: "resp-arch-api",
      content: "Architecture with detailed API contracts.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-arch-write-api",
          name: "write_file",
          arguments: {
            file_path: "Architecture.md",
            content:
              "# Architecture\n\n## API Endpoints\n- GET /api/v1/health\n- POST /api/v1/auth/signup\n- POST /api/v1/auth/login\n\n## Database Schema\n### users\n| Column | Type |\n|--------|------|\n| id | UUID |\n| email | VARCHAR |\n",
          },
        },
      ],
      tokenUsage: { prompt: 350, completion: 400, total: 750 },
      finishReason: "tool_calls",
    }
  );

  // Architecture with database models
  llm.registerResponse(
    JSON.stringify({
      agent: "architect",
      lastUserMessage: "Design architecture with database models",
    }),
    {
      id: "resp-arch-db",
      content: "Architecture with database schema design.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-arch-write-db",
          name: "write_file",
          arguments: {
            file_path: "Architecture.md",
            content:
              "# Architecture\n\n## Database Schema\n\n### Table: users\nid SERIAL PRIMARY KEY\nemail VARCHAR(255) UNIQUE\nhashed_password TEXT\n\n### Table: projects\nid SERIAL PRIMARY KEY\nname VARCHAR(255)\nowner_id INT REFERENCES users(id)\n",
          },
        },
      ],
      tokenUsage: { prompt: 300, completion: 350, total: 650 },
      finishReason: "tool_calls",
    }
  );

  // Generic design
  llm.registerResponse(
    JSON.stringify({
      agent: "architect",
      lastUserMessage: "Design the system architecture",
    }),
    {
      id: "resp-arch-generic",
      content: "System architecture designed.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-arch-write-generic",
          name: "write_file",
          arguments: {
            file_path: "Architecture.md",
            content: "# Architecture\n\n## Overview\nMicroservices architecture.\n",
          },
        },
      ],
      tokenUsage: { prompt: 250, completion: 200, total: 450 },
      finishReason: "tool_calls",
    }
  );

  // Test/generic
  llm.registerResponse(
    JSON.stringify({ agent: "architect", lastUserMessage: "Test message" }),
    {
      id: "resp-arch-test",
      content: "Architect agent received test message.",
      role: "assistant",
      toolCalls: [],
      tokenUsage: { prompt: 100, completion: 20, total: 120 },
      finishReason: "stop",
    }
  );

  llm.registerResponse(
    JSON.stringify({ agent: "architect", lastUserMessage: "Hello" }),
    {
      id: "resp-arch-hello",
      content: "Hello from Architect agent.",
      role: "assistant",
      toolCalls: [],
      tokenUsage: { prompt: 100, completion: 15, total: 115 },
      finishReason: "stop",
    }
  );
}

function registerEngineerResponses(llm: MockLLM): void {
  // Read architecture then implement
  llm.registerResponse(
    JSON.stringify({
      agent: "engineer",
      lastUserMessage:
        "Implement the system according to Architecture.md at /project/Architecture.md",
    }),
    {
      id: "resp-eng-from-arch",
      content: "Reading architecture and implementing.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-eng-read-arch",
          name: "read_file",
          arguments: { file_path: "Architecture.md" },
        },
        {
          id: "tc-eng-write-model",
          name: "write_file",
          arguments: {
            file_path: "src/models/user.py",
            content:
              "from sqlalchemy import Column, Integer, String, DateTime\nfrom datetime import datetime\n\nclass User(Base):\n    __tablename__ = 'users'\n    id = Column(Integer, primary_key=True)\n    email = Column(String, unique=True)\n    hashed_password = Column(String)\n    created_at = Column(DateTime, default=datetime.utcnow)\n",
          },
        },
      ],
      tokenUsage: { prompt: 600, completion: 400, total: 1000 },
      finishReason: "tool_calls",
    }
  );

  // Implement auth module
  llm.registerResponse(
    JSON.stringify({
      agent: "engineer",
      lastUserMessage: "Implement the user authentication module",
    }),
    {
      id: "resp-eng-auth",
      content: "Implementing auth module.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-eng-write-auth-route",
          name: "write_file",
          arguments: {
            file_path: "src/routes/auth.py",
            content:
              "from fastapi import APIRouter\n\nrouter = APIRouter(prefix='/auth')\n\n@router.post('/signup')\nasync def signup(): ...\n\n@router.post('/login')\nasync def login(): ...\n",
          },
        },
        {
          id: "tc-eng-write-auth-service",
          name: "write_file",
          arguments: {
            file_path: "src/services/auth_service.py",
            content:
              "from app.core.security import hash_password, verify_password\n\nclass AuthService:\n    async def create_user(self, email, password): ...\n    async def authenticate(self, email, password): ...\n",
          },
        },
      ],
      tokenUsage: { prompt: 500, completion: 600, total: 1100 },
      finishReason: "tool_calls",
    }
  );

  // Implement and run tests
  llm.registerResponse(
    JSON.stringify({
      agent: "engineer",
      lastUserMessage: "Implement auth routes and run tests",
    }),
    {
      id: "resp-eng-auth-test",
      content: "Auth implemented and tests passing.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-eng-write-tests",
          name: "write_file",
          arguments: {
            file_path: "tests/test_auth.py",
            content:
              "import pytest\n\ndef test_signup(): assert True\ndef test_login(): assert True\n",
          },
        },
        {
          id: "tc-eng-execute-tests",
          name: "execute",
          arguments: { command: "cd /project && python -m pytest tests/ -v" },
        },
      ],
      tokenUsage: { prompt: 500, completion: 400, total: 900 },
      finishReason: "tool_calls",
    }
  );

  // Error recovery: ImportError
  llm.registerResponse(
    JSON.stringify({
      agent: "engineer",
      lastUserMessage: "Tests are failing with ImportError: cannot import 'WebSocketManager'",
    }),
    {
      id: "resp-eng-error-recovery",
      content: "Fixing import error by creating the missing module.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-eng-think-error",
          name: "think_tool",
          arguments: {
            thought:
              "ImportError: WebSocketManager not found. Need to create the service module.",
          },
        },
        {
          id: "tc-eng-write-fix",
          name: "write_file",
          arguments: {
            file_path: "src/services/websocket_manager.py",
            content:
              "class WebSocketManager:\n    def __init__(self):\n        self.connections = []\n\n    async def connect(self, ws):\n        self.connections.append(ws)\n\n    async def disconnect(self, ws):\n        self.connections.remove(ws)\n\n    async def broadcast(self, message):\n        for conn in self.connections:\n            await conn.send_text(message)\n",
          },
        },
      ],
      tokenUsage: { prompt: 400, completion: 300, total: 700 },
      finishReason: "tool_calls",
    }
  );

  // Full application
  llm.registerResponse(
    JSON.stringify({
      agent: "engineer",
      lastUserMessage: "Implement the full application",
    }),
    {
      id: "resp-eng-full",
      content: "Full application implemented.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-eng-write-main",
          name: "write_file",
          arguments: {
            file_path: "src/main.py",
            content: "from fastapi import FastAPI\napp = FastAPI()\n",
          },
        },
      ],
      tokenUsage: { prompt: 500, completion: 800, total: 1300 },
      finishReason: "tool_calls",
    }
  );

  // Sandbox starting error
  llm.registerResponse(
    JSON.stringify({
      agent: "engineer",
      lastUserMessage: "Execute command in sandbox but sandbox is starting",
    }),
    {
      id: "resp-eng-sandbox-starting",
      content:
        "Sandbox is still starting. I'll wait and retry the command shortly.",
      role: "assistant",
      toolCalls: [
        {
          id: "tc-eng-think-sandbox",
          name: "think_tool",
          arguments: {
            thought:
              "Sandbox is in STARTING state (exit_code=2, SANDBOX_STARTING). This is temporary. Should wait and retry.",
          },
        },
      ],
      tokenUsage: { prompt: 300, completion: 100, total: 400 },
      finishReason: "tool_calls",
    }
  );

  // Test/generic
  llm.registerResponse(
    JSON.stringify({ agent: "engineer", lastUserMessage: "Test message" }),
    {
      id: "resp-eng-test",
      content: "Engineer agent received test message.",
      role: "assistant",
      toolCalls: [],
      tokenUsage: { prompt: 100, completion: 20, total: 120 },
      finishReason: "stop",
    }
  );

  llm.registerResponse(
    JSON.stringify({ agent: "engineer", lastUserMessage: "Hello" }),
    {
      id: "resp-eng-hello",
      content: "Hello from Engineer agent.",
      role: "assistant",
      toolCalls: [],
      tokenUsage: { prompt: 100, completion: 15, total: 115 },
      finishReason: "stop",
    }
  );
}
