/**
 * Tests for lib/stores/app-store.ts (Zustand stores)
 *
 * This module exports three Zustand stores used globally:
 *
 * 1. useUserStore – user profile and preferences
 * 2. useProjectStore – active project, threads, chat state, and
 *    initial-message dispatch idempotency
 * 3. useUIStore – sidebar, tabs, dark mode (persisted to localStorage)
 * 4. useAgentStore – workflow step and processing flag
 *
 * Testing intent:
 * - State transitions behave correctly (add/update/delete)
 * - claimInitialDispatch is **idempotent** (concurrent renders only claim once)
 * - clearPendingInitialMessage also cleans related dispatch state
 * - UI store tab switching is consistent
 */
import { describe, expect, it, beforeEach } from "vitest";
import {
    useUserStore,
    useProjectStore,
    useUIStore,
    useAgentStore,
} from "@/lib/stores/app-store";

// ---------------------------------------------------------------------------
// useUserStore
// ---------------------------------------------------------------------------
describe("useUserStore", () => {
    beforeEach(() => {
        useUserStore.setState({ profile: null, preferences: { theme: "light", sidebarCollapsed: true } });
    });

    it("sets and retrieves user profile", () => {
        useUserStore.getState().setProfile({ id: 1, name: "Alice", email: "a@b.com" });
        expect(useUserStore.getState().profile?.name).toBe("Alice");
    });

    it("merges preferences without overwriting unrelated fields", () => {
        useUserStore.getState().setPreferences({ theme: "dark" });
        const prefs = useUserStore.getState().preferences;
        expect(prefs.theme).toBe("dark");
        expect(prefs.sidebarCollapsed).toBe(true); // preserved
    });
});

// ---------------------------------------------------------------------------
// useProjectStore
// ---------------------------------------------------------------------------
describe("useProjectStore", () => {
    beforeEach(() => {
        useProjectStore.setState({
            projects: [],
            activeProject: null,
            currentProjectId: null,
            projectThreads: [],
            activeThreadId: null,
            chatHistory: [],
            fileContents: {},
            pendingInitialMessages: {},
            initialDispatchStateByKey: {},
        });
    });

    // Project management
    it("setProjects replaces the project list", () => {
        useProjectStore.getState().setProjects([{ id: 1 } as any]);
        expect(useProjectStore.getState().projects).toHaveLength(1);
    });

    it("addProject appends to the list", () => {
        useProjectStore.getState().setProjects([{ id: 1 } as any]);
        useProjectStore.getState().addProject({ id: 2 } as any);
        expect(useProjectStore.getState().projects).toHaveLength(2);
    });

    it("setActiveProject updates currentProjectId", () => {
        const project = { id: 42 } as any;
        useProjectStore.getState().setActiveProject(project);
        expect(useProjectStore.getState().activeProject).toEqual(project);
        expect(useProjectStore.getState().currentProjectId).toBe(42);
    });

    it("setActiveProject(null) clears currentProjectId", () => {
        useProjectStore.getState().setActiveProject({ id: 1 } as any);
        useProjectStore.getState().setActiveProject(null);
        expect(useProjectStore.getState().currentProjectId).toBeNull();
    });

    it("updateProject updates matching project in list and activeProject", () => {
        useProjectStore.getState().setProjects([{ id: 1, name: "Old" } as any]);
        useProjectStore.getState().setActiveProject({ id: 1, name: "Old" } as any);
        useProjectStore.getState().updateProject(1, { name: "New" } as any);

        expect(useProjectStore.getState().projects[0].name).toBe("New");
        expect(useProjectStore.getState().activeProject?.name).toBe("New");
    });

    // Thread management
    it("addThread prepends to projectThreads", () => {
        useProjectStore.getState().addThread({ id: 1 } as any);
        useProjectStore.getState().addThread({ id: 2 } as any);
        expect(useProjectStore.getState().projectThreads[0]).toMatchObject({ id: 2 });
    });

    it("setActiveThread sets the active thread ID", () => {
        useProjectStore.getState().setActiveThread("thread-99");
        expect(useProjectStore.getState().activeThreadId).toBe("thread-99");
    });

    // Chat / file content
    it("setFileContent stores file content by filename", () => {
        useProjectStore.getState().setFileContent("app.ts", "const x = 1;");
        expect(useProjectStore.getState().fileContents["app.ts"]).toBe("const x = 1;");
    });

    // --- Initial dispatch idempotency (critical) ---
    it("claimInitialDispatch returns true on first claim, false on subsequent", () => {
        const key = "thread-1:hash-abc";
        const first = useProjectStore.getState().claimInitialDispatch(key);
        expect(first).toBe(true);
        expect(useProjectStore.getState().initialDispatchStateByKey[key]).toBe("dispatching");

        const second = useProjectStore.getState().claimInitialDispatch(key);
        expect(second).toBe(false); // already claimed
    });

    it("claimInitialDispatch rejects if state is 'sent'", () => {
        const key = "thread-2:hash-xyz";
        useProjectStore.getState().claimInitialDispatch(key);
        useProjectStore.getState().setInitialDispatchState(key, "sent");

        const retry = useProjectStore.getState().claimInitialDispatch(key);
        expect(retry).toBe(false);
    });

    it("claimInitialDispatch allows re-claim after 'failed' state", () => {
        const key = "thread-3:hash-fail";
        useProjectStore.getState().claimInitialDispatch(key);
        useProjectStore.getState().setInitialDispatchState(key, "failed");

        const retry = useProjectStore.getState().claimInitialDispatch(key);
        expect(retry).toBe(true);
    });

    it("clearPendingInitialMessage also removes related dispatch keys", () => {
        const threadId = "thread-clean";
        const key1 = `${threadId}:hash1`;
        const key2 = `${threadId}:hash2`;
        const unrelatedKey = "other-thread:hash3";

        useProjectStore.getState().setPendingInitialMessage({
            projectId: 1,
            threadId,
            message: "hi",
            messageHash: "h",
            createdAt: Date.now(),
        });
        useProjectStore.getState().claimInitialDispatch(key1);
        useProjectStore.getState().claimInitialDispatch(key2);
        useProjectStore.getState().claimInitialDispatch(unrelatedKey);

        useProjectStore.getState().clearPendingInitialMessage(threadId);

        const state = useProjectStore.getState();
        expect(state.pendingInitialMessages[threadId]).toBeUndefined();
        expect(state.initialDispatchStateByKey[key1]).toBeUndefined();
        expect(state.initialDispatchStateByKey[key2]).toBeUndefined();
        expect(state.initialDispatchStateByKey[unrelatedKey]).toBe("dispatching"); // preserved
    });

    // Project context
    it("setProjectContext sets currentProjectId", () => {
        useProjectStore.getState().setProjectContext(7);
        expect(useProjectStore.getState().currentProjectId).toBe(7);
    });
});

// ---------------------------------------------------------------------------
// useUIStore
// ---------------------------------------------------------------------------
describe("useUIStore", () => {
    beforeEach(() => {
        useUIStore.setState({
            sidebarCollapsed: true,
            activeModal: null,
            activeTab: "files",
            isChatPanelCollapsed: false,
            darkMode: true,
        });
    });

    it("setActiveTab updates the active tab", () => {
        useUIStore.getState().setActiveTab("arch");
        expect(useUIStore.getState().activeTab).toBe("arch");
    });

    it("setSidebarCollapsed toggles sidebar", () => {
        useUIStore.getState().setSidebarCollapsed(false);
        expect(useUIStore.getState().sidebarCollapsed).toBe(false);
    });

    it("setActiveModal opens and closes modals", () => {
        useUIStore.getState().setActiveModal("create-project");
        expect(useUIStore.getState().activeModal).toBe("create-project");
        useUIStore.getState().setActiveModal(null);
        expect(useUIStore.getState().activeModal).toBeNull();
    });

    it("setDarkMode changes theme", () => {
        useUIStore.getState().setDarkMode(false);
        expect(useUIStore.getState().darkMode).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// useAgentStore
// ---------------------------------------------------------------------------
describe("useAgentStore", () => {
    beforeEach(() => {
        useAgentStore.setState({
            workflowStep: "idle",
            isProcessing: false,
        });
    });

    it("setWorkflowStep updates the step", () => {
        useAgentStore.getState().setWorkflowStep("working");
        expect(useAgentStore.getState().workflowStep).toBe("working");
    });

    it("setIsProcessing toggles processing flag", () => {
        useAgentStore.getState().setIsProcessing(true);
        expect(useAgentStore.getState().isProcessing).toBe(true);
    });
});
