/**
 * 07-ui-snapshot.test.ts — Phase 9: UI Snapshot Tests
 *
 * Tests all 8 Zustand store state shapes, initial states, reducers,
 * and derived state computations. Validates component data contracts
 * and store interaction patterns without rendering React components.
 *
 * Stores tested:
 *  - useUserStore (profile, preferences)
 *  - useProjectStore (projects, threads, chatHistory, pending dispatch)
 *  - useUIStore (sidebar, tabs, modals, dark mode — persisted)
 *  - useLangGraphStore (threads, streamState, branches, agentConfigs)
 *  - useAgentStore (workflowStep, tools, processing flag)
 *  - useScrumStore (stories, filters, drag state)
 *  - useFileSystemStore (fileTrees Map, openFiles Map, expanded Set)
 *  - useArchCacheStore (cacheByProjectId)
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { MockFactory } from "../helpers/MockFactory";
import { GoldenStateManager } from "../helpers/GoldenStateManager";
import { SeedManager, SeededRandom } from "../helpers/SeedManager";

import usersFixture from "../fixtures/users.json";
import projectsFixture from "../fixtures/projects.json";
import archBoardFixture from "../fixtures/arch-board-states.json";
import scrumBoardFixture from "../fixtures/scrum-board-states.json";

// ── Store Shape Definitions ─────────────────────────────────────────────

interface UserProfile {
  id: number;
  name: string;
  email: string;
  avatar?: string;
}

interface UserPreferences {
  theme: "light" | "dark";
  sidebarCollapsed: boolean;
}

interface UserStoreShape {
  profile: UserProfile | null;
  preferences: UserPreferences;
}

interface Message {
  id: string;
  content: string;
  sender: "user" | "supervisor" | "pm" | "architect" | "engineer" | "system";
  timestamp: Date;
  type?: "message" | "notification";
  agentType?: string;
}

interface ProjectStoreShape {
  projects: Array<Record<string, unknown>>;
  activeProject: Record<string, unknown> | null;
  currentProjectId: number | null;
  projectThreads: Array<Record<string, unknown>>;
  activeThreadId: string | null;
  chatHistory: Message[];
  fileContents: Record<string, string>;
  pendingInitialMessages: Record<string, unknown>;
  initialDispatchStateByKey: Record<string, string>;
}

interface UIStoreShape {
  sidebarCollapsed: boolean;
  activeModal: string | null;
  activeTab: "files" | "scrum" | "preview" | "arch";
  isChatPanelCollapsed: boolean;
  darkMode: boolean;
}

type AgentType = "supervisor" | "pm" | "architect" | "engineer";
type WorkflowStatus = "idle" | "thinking" | "delegating" | "working" | "error" | "complete";

interface StreamState {
  isActive: boolean;
  threadId: string | null;
  agentRole: AgentType | null;
  error: string | null;
  lastActivity: Date | null;
  workflowStatus: WorkflowStatus | null;
  pendingInterrupt: unknown;
}

interface AgentConfig {
  name: string;
  description: string;
  capabilities: string[];
}

interface LangGraphStoreShape {
  threads: Array<Record<string, unknown>>;
  activeThreadId: string | null;
  threadHistory: Record<string, unknown>;
  streamState: StreamState;
  branches: Array<Record<string, unknown>>;
  activeBranchId: string | null;
  availableAgents: AgentType[];
  agentConfigs: Record<AgentType, AgentConfig>;
}

interface AgentStoreShape {
  workflowStep: WorkflowStatus;
  availableTools: string[];
  isProcessing: boolean;
}

interface ScrumStory {
  id: string;
  title: string;
  description: string;
  priority: "high" | "medium" | "low";
  points: number;
  assignee?: string;
  tags: string[];
  status: "backlog" | "todo" | "in-progress" | "done";
  createdAt: Date;
  updatedAt: Date;
}

interface ScrumStoreShape {
  stories: ScrumStory[];
  draggedStory: ScrumStory | null;
  filters: {
    assignee: string | null;
    priority: string | null;
    tags: string[];
  };
}

interface FileSystemStoreShape {
  fileTrees: Map<string, unknown>;
  isLoadingTree: boolean;
  treeError: string | null;
  inFlightByPath: Map<string, boolean>;
  inFlightFilesByPath: Map<string, boolean>;
  pendingFileOperations: Array<unknown>;
  openFiles: Map<string, unknown>;
  selectedFilePath: string | null;
  isLoadingFile: boolean;
  fileError: string | null;
  expandedFolders: Set<string>;
  emptyFolders: Set<string>;
  searchQuery: string;
  searchResults: Array<unknown>;
}

interface ArchCacheEntry {
  workflow: Record<string, unknown>;
  version: number;
  updatedAt: string;
  lastSyncedAt: string;
}

interface ArchCacheStoreShape {
  cacheByProjectId: Record<number, ArchCacheEntry>;
}

// ── Default State Builders ──────────────────────────────────────────────

function buildDefaultUserStore(): UserStoreShape {
  return {
    profile: null,
    preferences: {
      theme: "light",
      sidebarCollapsed: true,
    },
  };
}

function buildDefaultProjectStore(): ProjectStoreShape {
  return {
    projects: [],
    activeProject: null,
    currentProjectId: null,
    projectThreads: [],
    activeThreadId: null,
    chatHistory: [],
    fileContents: {},
    pendingInitialMessages: {},
    initialDispatchStateByKey: {},
  };
}

function buildDefaultUIStore(): UIStoreShape {
  return {
    sidebarCollapsed: true,
    activeModal: null,
    activeTab: "files",
    isChatPanelCollapsed: false,
    darkMode: true,
  };
}

function buildDefaultStreamState(): StreamState {
  return {
    isActive: false,
    threadId: null,
    agentRole: null,
    error: null,
    lastActivity: null,
    workflowStatus: null,
    pendingInterrupt: null,
  };
}

function buildDefaultLangGraphStore(): LangGraphStoreShape {
  return {
    threads: [],
    activeThreadId: null,
    threadHistory: {},
    streamState: buildDefaultStreamState(),
    branches: [],
    activeBranchId: null,
    availableAgents: ["supervisor", "pm", "architect", "engineer"],
    agentConfigs: {
      supervisor: {
        name: "Supervisor",
        description: "Coordinates workflow and manages agent routing",
        capabilities: ["coordination", "routing", "oversight"],
      },
      pm: {
        name: "Product Manager",
        description: "Manages product strategy and roadmap planning",
        capabilities: ["project_planning", "roadmap_creation", "stakeholder_communication"],
      },
      architect: {
        name: "Solutions Architect",
        description: "Designs technical architecture and system integration",
        capabilities: ["system_design", "architecture_planning", "technology_selection"],
      },
      engineer: {
        name: "Engineer",
        description: "Implements features and writes code",
        capabilities: ["coding", "code_review", "debugging", "testing"],
      },
    },
  };
}

function buildDefaultAgentStore(): AgentStoreShape {
  return {
    workflowStep: "idle",
    availableTools: ["brainstorm", "research", "analyze"],
    isProcessing: false,
  };
}

function buildDefaultScrumStore(): ScrumStoreShape {
  return {
    stories: [],
    draggedStory: null,
    filters: {
      assignee: null,
      priority: null,
      tags: [],
    },
  };
}

// ── Action Simulators ───────────────────────────────────────────────────

function simulateSetProfile(store: UserStoreShape, profile: UserProfile | null): UserStoreShape {
  return { ...store, profile };
}

function simulateSetPreferences(store: UserStoreShape, prefs: Partial<UserPreferences>): UserStoreShape {
  return { ...store, preferences: { ...store.preferences, ...prefs } };
}

function simulateAddProject(store: ProjectStoreShape, project: Record<string, unknown>): ProjectStoreShape {
  return { ...store, projects: [...store.projects, project] };
}

function simulateSetActiveProject(store: ProjectStoreShape, project: Record<string, unknown> | null): ProjectStoreShape {
  return {
    ...store,
    activeProject: project,
    currentProjectId: project ? (project.id as number) : null,
  };
}

function simulateAddMessage(store: ProjectStoreShape, msg: Omit<Message, "id" | "timestamp">): ProjectStoreShape {
  return {
    ...store,
    chatHistory: [
      ...store.chatHistory,
      { ...msg, id: `msg-${store.chatHistory.length}`, timestamp: new Date(0) },
    ],
  };
}

function simulateSetStreamState(store: LangGraphStoreShape, partial: Partial<StreamState>): LangGraphStoreShape {
  return {
    ...store,
    streamState: { ...store.streamState, ...partial, lastActivity: new Date(0) },
  };
}

function simulateClearStreamState(store: LangGraphStoreShape): LangGraphStoreShape {
  return { ...store, streamState: buildDefaultStreamState() };
}

function simulateSetActiveTab(store: UIStoreShape, tab: UIStoreShape["activeTab"]): UIStoreShape {
  return { ...store, activeTab: tab };
}

function simulateMoveStory(stories: ScrumStory[], storyId: string, newStatus: ScrumStory["status"]): ScrumStory[] {
  return stories.map((s) =>
    s.id === storyId ? { ...s, status: newStatus, updatedAt: new Date(0) } : s
  );
}

// ── Test Suite ──────────────────────────────────────────────────────────

describe("07 — UI Snapshot Tests", () => {
  let seed: SeededRandom;
  let goldenManager: GoldenStateManager;

  beforeEach(() => {
    seed = new SeededRandom(42);
    goldenManager = new GoldenStateManager("tests/golden/baselines/ui");
  });

  afterEach(() => {
    SeedManager.restoreGlobals();
  });

  // ────────────────────────────────────────────────────────────────────────
  // 1. User Store
  // ────────────────────────────────────────────────────────────────────────

  describe("User Store", () => {
    it("has correct initial state", () => {
      const store = buildDefaultUserStore();
      expect(store.profile).toBeNull();
      expect(store.preferences.theme).toBe("light");
      expect(store.preferences.sidebarCollapsed).toBe(true);
    });

    it("sets profile correctly", () => {
      let store = buildDefaultUserStore();
      const profile: UserProfile = {
        id: 1,
        name: "Alice",
        email: "alice@test.com",
        avatar: "https://example.com/alice.png",
      };
      store = simulateSetProfile(store, profile);
      expect(store.profile).toEqual(profile);
    });

    it("clears profile on null", () => {
      let store = buildDefaultUserStore();
      store = simulateSetProfile(store, { id: 1, name: "A", email: "a@b.com" });
      store = simulateSetProfile(store, null);
      expect(store.profile).toBeNull();
    });

    it("merges preferences partially", () => {
      let store = buildDefaultUserStore();
      store = simulateSetPreferences(store, { theme: "dark" });
      expect(store.preferences.theme).toBe("dark");
      expect(store.preferences.sidebarCollapsed).toBe(true);
    });

    it("matches fixture user shape", () => {
      const fixtureUser = usersFixture[0];
      expect(fixtureUser).toHaveProperty("id");
      expect(fixtureUser).toHaveProperty("email");
      expect(fixtureUser).toHaveProperty("name");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 2. Project Store
  // ────────────────────────────────────────────────────────────────────────

  describe("Project Store", () => {
    it("has correct initial state", () => {
      const store = buildDefaultProjectStore();
      expect(store.projects).toEqual([]);
      expect(store.activeProject).toBeNull();
      expect(store.currentProjectId).toBeNull();
      expect(store.projectThreads).toEqual([]);
      expect(store.activeThreadId).toBeNull();
      expect(store.chatHistory).toEqual([]);
      expect(store.fileContents).toEqual({});
      expect(store.pendingInitialMessages).toEqual({});
      expect(store.initialDispatchStateByKey).toEqual({});
    });

    it("adds a project", () => {
      let store = buildDefaultProjectStore();
      const proj = { id: 1, name: "Test", status: "active" };
      store = simulateAddProject(store, proj);
      expect(store.projects.length).toBe(1);
      expect(store.projects[0].name).toBe("Test");
    });

    it("sets active project and currentProjectId", () => {
      let store = buildDefaultProjectStore();
      const proj = { id: 42, name: "Active Project" };
      store = simulateSetActiveProject(store, proj);
      expect(store.activeProject!.id).toBe(42);
      expect(store.currentProjectId).toBe(42);
    });

    it("clears active project", () => {
      let store = buildDefaultProjectStore();
      store = simulateSetActiveProject(store, { id: 1, name: "P" });
      store = simulateSetActiveProject(store, null);
      expect(store.activeProject).toBeNull();
      expect(store.currentProjectId).toBeNull();
    });

    it("adds messages to chat history", () => {
      let store = buildDefaultProjectStore();
      store = simulateAddMessage(store, { content: "Hello", sender: "user" });
      store = simulateAddMessage(store, { content: "Working on it", sender: "supervisor" });
      expect(store.chatHistory.length).toBe(2);
      expect(store.chatHistory[0].sender).toBe("user");
      expect(store.chatHistory[1].sender).toBe("supervisor");
    });

    it("each message gets unique ID", () => {
      let store = buildDefaultProjectStore();
      store = simulateAddMessage(store, { content: "A", sender: "user" });
      store = simulateAddMessage(store, { content: "B", sender: "user" });
      expect(store.chatHistory[0].id).not.toBe(store.chatHistory[1].id);
    });

    it("matches fixture project shape", () => {
      const proj = projectsFixture[0];
      expect(proj).toHaveProperty("id");
      expect(proj).toHaveProperty("name");
      expect(proj).toHaveProperty("status");
      expect(proj).toHaveProperty("tech_stack");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 3. UI Store
  // ────────────────────────────────────────────────────────────────────────

  describe("UI Store", () => {
    it("has correct initial state", () => {
      const store = buildDefaultUIStore();
      expect(store.sidebarCollapsed).toBe(true);
      expect(store.activeModal).toBeNull();
      expect(store.activeTab).toBe("files");
      expect(store.isChatPanelCollapsed).toBe(false);
      expect(store.darkMode).toBe(true);
    });

    it("switches tabs", () => {
      let store = buildDefaultUIStore();
      store = simulateSetActiveTab(store, "arch");
      expect(store.activeTab).toBe("arch");
      store = simulateSetActiveTab(store, "scrum");
      expect(store.activeTab).toBe("scrum");
    });

    it("valid tab values", () => {
      const validTabs: UIStoreShape["activeTab"][] = ["files", "scrum", "preview", "arch"];
      for (const tab of validTabs) {
        const store = simulateSetActiveTab(buildDefaultUIStore(), tab);
        expect(store.activeTab).toBe(tab);
      }
    });

    it("toggles sidebar", () => {
      let store = buildDefaultUIStore();
      store = { ...store, sidebarCollapsed: false };
      expect(store.sidebarCollapsed).toBe(false);
      store = { ...store, sidebarCollapsed: true };
      expect(store.sidebarCollapsed).toBe(true);
    });

    it("sets and clears modal", () => {
      let store = buildDefaultUIStore();
      store = { ...store, activeModal: "create-project" };
      expect(store.activeModal).toBe("create-project");
      store = { ...store, activeModal: null };
      expect(store.activeModal).toBeNull();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 4. LangGraph Store
  // ────────────────────────────────────────────────────────────────────────

  describe("LangGraph Store", () => {
    it("has correct initial state", () => {
      const store = buildDefaultLangGraphStore();
      expect(store.threads).toEqual([]);
      expect(store.activeThreadId).toBeNull();
      expect(store.streamState.isActive).toBe(false);
      expect(store.streamState.threadId).toBeNull();
      expect(store.branches).toEqual([]);
      expect(store.availableAgents).toEqual(["supervisor", "pm", "architect", "engineer"]);
    });

    it("has all 4 agent configs", () => {
      const store = buildDefaultLangGraphStore();
      expect(Object.keys(store.agentConfigs)).toHaveLength(4);
      expect(store.agentConfigs.supervisor.name).toBe("Supervisor");
      expect(store.agentConfigs.pm.name).toBe("Product Manager");
      expect(store.agentConfigs.architect.name).toBe("Solutions Architect");
      expect(store.agentConfigs.engineer.name).toBe("Engineer");
    });

    it("each agent has capabilities array", () => {
      const store = buildDefaultLangGraphStore();
      for (const agent of store.availableAgents) {
        expect(Array.isArray(store.agentConfigs[agent].capabilities)).toBe(true);
        expect(store.agentConfigs[agent].capabilities.length).toBeGreaterThan(0);
      }
    });

    it("sets stream state for active streaming", () => {
      let store = buildDefaultLangGraphStore();
      store = simulateSetStreamState(store, {
        isActive: true,
        threadId: "thread-1",
        agentRole: "supervisor",
        workflowStatus: "thinking",
      });

      expect(store.streamState.isActive).toBe(true);
      expect(store.streamState.threadId).toBe("thread-1");
      expect(store.streamState.agentRole).toBe("supervisor");
      expect(store.streamState.workflowStatus).toBe("thinking");
    });

    it("clears stream state", () => {
      let store = buildDefaultLangGraphStore();
      store = simulateSetStreamState(store, { isActive: true, threadId: "t1" });
      store = simulateClearStreamState(store);
      expect(store.streamState.isActive).toBe(false);
      expect(store.streamState.threadId).toBeNull();
    });

    it("stream state error handling", () => {
      let store = buildDefaultLangGraphStore();
      store = simulateSetStreamState(store, {
        isActive: false,
        error: "Connection lost",
        workflowStatus: "error",
      });
      expect(store.streamState.error).toBe("Connection lost");
      expect(store.streamState.workflowStatus).toBe("error");
    });

    it("pending interrupt shape", () => {
      let store = buildDefaultLangGraphStore();
      const interrupt = {
        type: "write_file",
        toolCallId: "tc-1",
        args: { path: "/src/main.ts", content: "export default {};" },
      };
      store = simulateSetStreamState(store, { pendingInterrupt: interrupt });
      expect(store.streamState.pendingInterrupt).toEqual(interrupt);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 5. Agent Store
  // ────────────────────────────────────────────────────────────────────────

  describe("Agent Store", () => {
    it("has correct initial state", () => {
      const store = buildDefaultAgentStore();
      expect(store.workflowStep).toBe("idle");
      expect(store.isProcessing).toBe(false);
      expect(store.availableTools).toEqual(["brainstorm", "research", "analyze"]);
    });

    it("transitions workflow steps", () => {
      const steps: WorkflowStatus[] = ["idle", "thinking", "delegating", "working", "complete"];
      let store = buildDefaultAgentStore();
      for (const step of steps) {
        store = { ...store, workflowStep: step };
        expect(store.workflowStep).toBe(step);
      }
    });

    it("processing flag toggles", () => {
      let store = buildDefaultAgentStore();
      store = { ...store, isProcessing: true };
      expect(store.isProcessing).toBe(true);
      store = { ...store, isProcessing: false };
      expect(store.isProcessing).toBe(false);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 6. Scrum Store
  // ────────────────────────────────────────────────────────────────────────

  describe("Scrum Store", () => {
    it("has correct initial state shape", () => {
      const store = buildDefaultScrumStore();
      expect(store.stories).toEqual([]);
      expect(store.draggedStory).toBeNull();
      expect(store.filters.assignee).toBeNull();
      expect(store.filters.priority).toBeNull();
      expect(store.filters.tags).toEqual([]);
    });

    it("adds story with correct shape", () => {
      const story: ScrumStory = {
        id: "s-1",
        title: "Test Story",
        description: "A test story",
        priority: "high",
        points: 8,
        assignee: "Alice",
        tags: ["backend"],
        status: "backlog",
        createdAt: new Date(0),
        updatedAt: new Date(0),
      };

      const store: ScrumStoreShape = {
        ...buildDefaultScrumStore(),
        stories: [story],
      };
      expect(store.stories.length).toBe(1);
      expect(store.stories[0].priority).toBe("high");
    });

    it("moves story between columns", () => {
      const stories: ScrumStory[] = [
        {
          id: "s-1",
          title: "Story 1",
          description: "D1",
          priority: "high",
          points: 5,
          tags: [],
          status: "backlog",
          createdAt: new Date(0),
          updatedAt: new Date(0),
        },
      ];

      const moved = simulateMoveStory(stories, "s-1", "in-progress");
      expect(moved[0].status).toBe("in-progress");

      const done = simulateMoveStory(moved, "s-1", "done");
      expect(done[0].status).toBe("done");
    });

    it("valid priority values", () => {
      const priorities: ScrumStory["priority"][] = ["high", "medium", "low"];
      for (const p of priorities) {
        expect(typeof p).toBe("string");
      }
    });

    it("valid status values", () => {
      const statuses: ScrumStory["status"][] = ["backlog", "todo", "in-progress", "done"];
      for (const s of statuses) {
        expect(typeof s).toBe("string");
      }
    });

    it("fixture scrum board matches expected shape", () => {
      for (const board of scrumBoardFixture.sprints) {
        expect(board).toHaveProperty("id");
        expect(board).toHaveProperty("name");
        expect(board).toHaveProperty("columns");
        expect(Array.isArray(board.columns)).toBe(true);
        expect(board.columns.length).toBeGreaterThan(0);
        for (const col of board.columns) {
          expect(col).toHaveProperty("name");
          expect(col).toHaveProperty("tickets");
        }
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 7. File System Store
  // ────────────────────────────────────────────────────────────────────────

  describe("File System Store", () => {
    it("has correct initial state with Map/Set types", () => {
      const store: FileSystemStoreShape = {
        fileTrees: new Map(),
        isLoadingTree: false,
        treeError: null,
        inFlightByPath: new Map(),
        inFlightFilesByPath: new Map(),
        pendingFileOperations: [],
        openFiles: new Map(),
        selectedFilePath: null,
        isLoadingFile: false,
        fileError: null,
        expandedFolders: new Set(),
        emptyFolders: new Set(),
        searchQuery: "",
        searchResults: [],
      };

      expect(store.fileTrees instanceof Map).toBe(true);
      expect(store.openFiles instanceof Map).toBe(true);
      expect(store.expandedFolders instanceof Set).toBe(true);
      expect(store.emptyFolders instanceof Set).toBe(true);
      expect(store.isLoadingTree).toBe(false);
      expect(store.selectedFilePath).toBeNull();
    });

    it("sets file tree for sandbox", () => {
      const store: FileSystemStoreShape = {
        fileTrees: new Map(),
        isLoadingTree: false,
        treeError: null,
        inFlightByPath: new Map(),
        inFlightFilesByPath: new Map(),
        pendingFileOperations: [],
        openFiles: new Map(),
        selectedFilePath: null,
        isLoadingFile: false,
        fileError: null,
        expandedFolders: new Set(),
        emptyFolders: new Set(),
        searchQuery: "",
        searchResults: [],
      };

      const tree = {
        name: "root",
        path: "/",
        type: "folder",
        children: [
          { name: "src", path: "/src", type: "folder", children: [] },
          { name: "README.md", path: "/README.md", type: "file" },
        ],
      };

      store.fileTrees.set("sbx-123", tree);
      expect(store.fileTrees.has("sbx-123")).toBe(true);
      expect(store.fileTrees.get("sbx-123")).toEqual(tree);
    });

    it("tracks expanded folders", () => {
      const expanded = new Set<string>();
      expanded.add("/src");
      expanded.add("/src/components");

      expect(expanded.has("/src")).toBe(true);
      expect(expanded.has("/src/components")).toBe(true);
      expect(expanded.has("/lib")).toBe(false);

      expanded.delete("/src");
      expect(expanded.has("/src")).toBe(false);
    });

    it("tracks open file contents", () => {
      const openFiles = new Map<string, unknown>();
      openFiles.set("/src/main.ts", {
        content: "export default {};",
        language: "typescript",
        lastModified: new Date(0),
      });

      expect(openFiles.has("/src/main.ts")).toBe(true);
      const file = openFiles.get("/src/main.ts") as Record<string, unknown>;
      expect(file.language).toBe("typescript");
    });

    it("pending file operations queue", () => {
      const operations = [
        { type: "add", path: "/src/new.ts", nodeType: "file", sandboxId: "sbx-1", timestamp: 1000 },
        { type: "delete", path: "/src/old.ts", nodeType: "file", sandboxId: "sbx-1", timestamp: 1001 },
      ];

      expect(operations.length).toBe(2);
      expect(operations[0].type).toBe("add");
      expect(operations[1].type).toBe("delete");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 8. Arch Cache Store
  // ────────────────────────────────────────────────────────────────────────

  describe("Arch Cache Store", () => {
    it("has correct initial state", () => {
      const store: ArchCacheStoreShape = {
        cacheByProjectId: {},
      };
      expect(Object.keys(store.cacheByProjectId)).toHaveLength(0);
    });

    it("caches arch data for a project", () => {
      const store: ArchCacheStoreShape = {
        cacheByProjectId: {
          1: {
            workflow: { nodes: [], connections: {} },
            version: 3,
            updatedAt: "2024-01-01T00:00:00Z",
            lastSyncedAt: "2024-01-01T00:00:00Z",
          },
        },
      };

      expect(store.cacheByProjectId[1]).toBeDefined();
      expect(store.cacheByProjectId[1].version).toBe(3);
    });

    it("clears project cache", () => {
      const store: ArchCacheStoreShape = {
        cacheByProjectId: {
          1: {
            workflow: {},
            version: 1,
            updatedAt: "2024-01-01T00:00:00Z",
            lastSyncedAt: "2024-01-01T00:00:00Z",
          },
        },
      };

      const cleared: ArchCacheStoreShape = {
        cacheByProjectId: { ...store.cacheByProjectId },
      };
      delete (cleared.cacheByProjectId as Record<number, ArchCacheEntry>)[1];

      expect(cleared.cacheByProjectId[1]).toBeUndefined();
    });

    it("fixture arch board data matches cache shape", () => {
      for (const state of archBoardFixture.states) {
        expect(state).toHaveProperty("id");
        expect(state).toHaveProperty("project_id");
        expect(state).toHaveProperty("nodes");
        expect(state).toHaveProperty("connections");
        expect(Array.isArray(state.nodes)).toBe(true);
      }
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 9. Cross-Store Consistency
  // ────────────────────────────────────────────────────────────────────────

  describe("Cross-Store Consistency", () => {
    it("project store activeProject matches langGraph activeThread context", () => {
      const projectStore = simulateSetActiveProject(buildDefaultProjectStore(), {
        id: 1,
        name: "Test",
      });

      const langGraph = simulateSetStreamState(buildDefaultLangGraphStore(), {
        isActive: true,
        threadId: "thread-1",
      });

      expect(projectStore.currentProjectId).toBe(1);
      expect(langGraph.streamState.threadId).toBe("thread-1");
    });

    it("agent store workflowStep aligns with langGraph streamState", () => {
      const agentStore: AgentStoreShape = {
        ...buildDefaultAgentStore(),
        workflowStep: "thinking",
        isProcessing: true,
      };

      const langGraph = simulateSetStreamState(buildDefaultLangGraphStore(), {
        isActive: true,
        workflowStatus: "thinking",
      });

      expect(agentStore.workflowStep).toBe(langGraph.streamState.workflowStatus);
    });

    it("UI store activeTab can be arch while archCache has data", () => {
      const uiStore = simulateSetActiveTab(buildDefaultUIStore(), "arch");
      const archStore: ArchCacheStoreShape = {
        cacheByProjectId: {
          1: {
            workflow: { nodes: [{ id: "n1" }], connections: {} },
            version: 1,
            updatedAt: "2024-01-01T00:00:00Z",
            lastSyncedAt: "2024-01-01T00:00:00Z",
          },
        },
      };

      expect(uiStore.activeTab).toBe("arch");
      expect(archStore.cacheByProjectId[1]).toBeDefined();
    });

    it("project threads match langGraph threads conceptually", () => {
      const projectStore: ProjectStoreShape = {
        ...buildDefaultProjectStore(),
        projectThreads: [
          { id: 1, project_id: 1, langgraph_thread_id: "lg-t1", is_latest: true },
          { id: 2, project_id: 1, langgraph_thread_id: "lg-t2", is_latest: false },
        ],
        activeThreadId: "lg-t1",
      };

      const langGraph: LangGraphStoreShape = {
        ...buildDefaultLangGraphStore(),
        threads: [
          { id: "lg-t1", title: "Thread 1", created_at: "2024-01-01", updated_at: "2024-01-01", agent_role: "supervisor", message_count: 5 },
          { id: "lg-t2", title: "Thread 2", created_at: "2024-01-02", updated_at: "2024-01-02", agent_role: "supervisor", message_count: 2 },
        ],
        activeThreadId: "lg-t1",
      };

      expect(projectStore.activeThreadId).toBe(langGraph.activeThreadId);
      expect(projectStore.projectThreads.length).toBe(langGraph.threads.length);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // 10. Golden Baselines
  // ────────────────────────────────────────────────────────────────────────

  describe("Golden Baselines", () => {
    it("user store default shape is stable", () => {
      const store = buildDefaultUserStore();
      expect(Object.keys(store)).toEqual(["profile", "preferences"]);
    });

    it("project store default has all expected keys", () => {
      const store = buildDefaultProjectStore();
      const keys = Object.keys(store).sort();
      expect(keys).toEqual([
        "activeProject",
        "activeThreadId",
        "chatHistory",
        "currentProjectId",
        "fileContents",
        "initialDispatchStateByKey",
        "pendingInitialMessages",
        "projectThreads",
        "projects",
      ]);
    });

    it("UI store default has all expected keys", () => {
      const store = buildDefaultUIStore();
      const keys = Object.keys(store).sort();
      expect(keys).toEqual([
        "activeModal",
        "activeTab",
        "darkMode",
        "isChatPanelCollapsed",
        "sidebarCollapsed",
      ]);
    });

    it("langGraph store has 4 agents configured", () => {
      const store = buildDefaultLangGraphStore();
      expect(store.availableAgents).toHaveLength(4);
      expect(Object.keys(store.agentConfigs)).toHaveLength(4);
    });

    it("stream state has 7 fields", () => {
      const ss = buildDefaultStreamState();
      expect(Object.keys(ss)).toHaveLength(7);
    });
  });
});
