/**
 * Tests for lib/stores/scrum-store.ts
 *
 * The scrum store manages a Kanban board with stories that can be
 * added, moved between columns, filtered, and deleted.
 */
import { describe, expect, it, beforeEach } from "vitest";
import { useScrumStore } from "@/lib/stores/scrum-store";

describe("useScrumStore", () => {
    beforeEach(() => {
        // Reset to initial state with only the built-in seed stories
        useScrumStore.setState({
            stories: [
                {
                    id: "1",
                    title: "User Authentication System",
                    description: "",
                    priority: "high",
                    points: 8,
                    assignee: "John Doe",
                    tags: ["auth", "backend"],
                    status: "backlog",
                    createdAt: new Date("2024-01-15"),
                    updatedAt: new Date("2024-01-15"),
                },
            ],
            draggedStory: null,
            filters: { assignee: null, priority: null, tags: [] },
        });
    });

    // --- addStory ---
    it("addStory appends a story with auto-generated id and dates", () => {
        useScrumStore.getState().addStory({
            title: "New Feature",
            description: "desc",
            priority: "medium",
            points: 3,
            tags: ["ui"],
            status: "todo",
        });

        const stories = useScrumStore.getState().stories;
        expect(stories).toHaveLength(2);
        const added = stories[1];
        expect(added.title).toBe("New Feature");
        expect(added.id).toBeDefined();
        expect(added.createdAt).toBeInstanceOf(Date);
    });

    // --- updateStory ---
    it("updateStory patches matching story and updates updatedAt", () => {
        const before = useScrumStore.getState().stories[0].updatedAt;
        useScrumStore.getState().updateStory("1", { title: "Updated Auth" });

        const updated = useScrumStore.getState().stories[0];
        expect(updated.title).toBe("Updated Auth");
        expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(before.getTime());
    });

    // --- deleteStory ---
    it("deleteStory removes the story by id", () => {
        useScrumStore.getState().deleteStory("1");
        expect(useScrumStore.getState().stories).toHaveLength(0);
    });

    // --- moveStory ---
    it("moveStory changes status (Kanban column move)", () => {
        useScrumStore.getState().moveStory("1", "in-progress");
        expect(useScrumStore.getState().stories[0].status).toBe("in-progress");
    });

    // --- Drag state ---
    it("setDraggedStory sets and clears dragged story", () => {
        const story = useScrumStore.getState().stories[0];
        useScrumStore.getState().setDraggedStory(story);
        expect(useScrumStore.getState().draggedStory).toEqual(story);

        useScrumStore.getState().setDraggedStory(null);
        expect(useScrumStore.getState().draggedStory).toBeNull();
    });

    // --- Filters ---
    it("getStoriesByStatus returns only stories in that column", () => {
        useScrumStore.getState().addStory({
            title: "Todo Story",
            description: "",
            priority: "low",
            points: 1,
            tags: [],
            status: "todo",
        });

        const backlog = useScrumStore.getState().getStoriesByStatus("backlog");
        const todo = useScrumStore.getState().getStoriesByStatus("todo");
        expect(backlog).toHaveLength(1);
        expect(todo).toHaveLength(1);
    });

    it("getStoriesByStatus applies assignee filter", () => {
        useScrumStore.getState().setFilters({ assignee: "Nobody" });
        const backlog = useScrumStore.getState().getStoriesByStatus("backlog");
        expect(backlog).toHaveLength(0);
    });

    it("getStoriesByStatus applies priority filter", () => {
        useScrumStore.getState().setFilters({ priority: "low" });
        const backlog = useScrumStore.getState().getStoriesByStatus("backlog");
        expect(backlog).toHaveLength(0); // seed story is "high"
    });

    it("getFilteredStories applies tag filter", () => {
        useScrumStore.getState().setFilters({ tags: ["nonexistent"] });
        const filtered = useScrumStore.getState().getFilteredStories();
        expect(filtered).toHaveLength(0);
    });

    it("getFilteredStories returns all when no filters set", () => {
        const filtered = useScrumStore.getState().getFilteredStories();
        expect(filtered).toHaveLength(1);
    });
});
