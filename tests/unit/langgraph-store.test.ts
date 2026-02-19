/**
 * Tests for lib/stores/langgraph-store.ts
 *
 * The LangGraph store manages streaming state, threads, and branches.
 * These tests verify state machine transitions that the chat UI depends on.
 */
import { describe, expect, it, beforeEach } from "vitest";
import { useLangGraphStore } from "@/lib/stores/langgraph-store";

describe("useLangGraphStore", () => {
    beforeEach(() => {
        useLangGraphStore.getState().clearAll();
    });

    // --- Thread management ---
    describe("thread management", () => {
        it("addThread adds to threads list and history", () => {
            const thread = {
                id: "t-1",
                title: "Chat 1",
                created_at: "2026-01-01",
                updated_at: "2026-01-01",
                agent_role: "supervisor" as const,
                message_count: 0,
            };
            useLangGraphStore.getState().addThread(thread);

            const state = useLangGraphStore.getState();
            expect(state.threads).toHaveLength(1);
            expect(state.threads[0].id).toBe("t-1");
            expect(state.threadHistory["t-1"]).toEqual(thread);
        });

        it("addThread prepends (most recent first)", () => {
            useLangGraphStore.getState().addThread({
                id: "t-1", agent_role: "supervisor" as const, message_count: 0,
                created_at: "", updated_at: "",
            });
            useLangGraphStore.getState().addThread({
                id: "t-2", agent_role: "supervisor" as const, message_count: 0,
                created_at: "", updated_at: "",
            });

            expect(useLangGraphStore.getState().threads[0].id).toBe("t-2");
        });

        it("updateThread patches by threadId", () => {
            useLangGraphStore.getState().addThread({
                id: "t-1", title: "Old", agent_role: "supervisor" as const,
                message_count: 0, created_at: "", updated_at: "",
            });
            useLangGraphStore.getState().updateThread("t-1", { title: "New" });

            expect(useLangGraphStore.getState().threads[0].title).toBe("New");
            expect(useLangGraphStore.getState().threadHistory["t-1"].title).toBe("New");
        });

        it("deleteThread removes from list, history, and resets activeThreadId if matching", () => {
            useLangGraphStore.getState().addThread({
                id: "t-1", agent_role: "supervisor" as const, message_count: 0,
                created_at: "", updated_at: "",
            });
            useLangGraphStore.getState().setActiveThread("t-1");
            useLangGraphStore.getState().deleteThread("t-1");

            const state = useLangGraphStore.getState();
            expect(state.threads).toHaveLength(0);
            expect(state.threadHistory["t-1"]).toBeUndefined();
            expect(state.activeThreadId).toBeNull();
        });

        it("deleteThread preserves activeThreadId if it doesn't match", () => {
            useLangGraphStore.getState().addThread({
                id: "t-1", agent_role: "supervisor" as const, message_count: 0,
                created_at: "", updated_at: "",
            });
            useLangGraphStore.getState().addThread({
                id: "t-2", agent_role: "supervisor" as const, message_count: 0,
                created_at: "", updated_at: "",
            });
            useLangGraphStore.getState().setActiveThread("t-2");
            useLangGraphStore.getState().deleteThread("t-1");

            expect(useLangGraphStore.getState().activeThreadId).toBe("t-2");
        });
    });

    // --- Stream state ---
    describe("stream state", () => {
        it("setStreamState merges partial stream state and sets lastActivity", () => {
            useLangGraphStore.getState().setStreamState({
                isActive: true,
                threadId: "t-1",
                agentRole: "engineer",
            });

            const ss = useLangGraphStore.getState().streamState;
            expect(ss.isActive).toBe(true);
            expect(ss.threadId).toBe("t-1");
            expect(ss.agentRole).toBe("engineer");
            expect(ss.lastActivity).toBeInstanceOf(Date);
        });

        it("clearStreamState resets to defaults", () => {
            useLangGraphStore.getState().setStreamState({
                isActive: true,
                error: "crash",
            });
            useLangGraphStore.getState().clearStreamState();

            const ss = useLangGraphStore.getState().streamState;
            expect(ss.isActive).toBe(false);
            expect(ss.error).toBeNull();
            expect(ss.lastActivity).toBeNull();
        });
    });

    // --- Branching ---
    describe("branching", () => {
        it("addBranch appends to branches list", () => {
            useLangGraphStore.getState().addBranch({
                id: "b-1",
                threadId: "t-1",
                parentMessageId: null,
                created_at: "2026-01-01",
            });

            expect(useLangGraphStore.getState().branches).toHaveLength(1);
        });

        it("setActiveBranch sets the active branch ID", () => {
            useLangGraphStore.getState().setActiveBranch("b-1");
            expect(useLangGraphStore.getState().activeBranchId).toBe("b-1");
        });
    });

    // --- clearAll ---
    it("clearAll resets everything", () => {
        useLangGraphStore.getState().addThread({
            id: "t-1", agent_role: "supervisor" as const, message_count: 5,
            created_at: "", updated_at: "",
        });
        useLangGraphStore.getState().setStreamState({ isActive: true });
        useLangGraphStore.getState().addBranch({
            id: "b-1", threadId: "t-1", parentMessageId: null, created_at: "",
        });

        useLangGraphStore.getState().clearAll();

        const state = useLangGraphStore.getState();
        expect(state.threads).toHaveLength(0);
        expect(state.streamState.isActive).toBe(false);
        expect(state.branches).toHaveLength(0);
    });
});
