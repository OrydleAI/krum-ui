/**
 * Tests for lib/stores/file-system-store.ts (Zustand + Immer)
 *
 * This store manages the full sandbox file-system state:
 * - File tree CRUD and silent updates (optimistic)
 * - File operation queueing for optimistic UI
 * - Folder expansion / collapse
 * - File content open/close/select
 * - Search state
 * - Cleanup actions
 */
import { describe, expect, it, beforeEach } from "vitest";
import { useFileSystemStore } from "@/lib/stores/file-system-store";
import type { FileNode, FileContent } from "@/lib/types/sandbox";

const makeTree = (): FileNode => ({
    name: "workspace",
    path: "/workspace",
    type: "folder",
    children: [
        { name: "app.ts", path: "/workspace/app.ts", type: "file" },
    ],
});

describe("useFileSystemStore", () => {
    beforeEach(() => {
        useFileSystemStore.getState().clearAll();
    });

    // --- File tree ---
    describe("file tree", () => {
        it("setFileTree stores a tree by sandboxId", () => {
            const tree = makeTree();
            useFileSystemStore.getState().setFileTree("sb-1", tree);
            expect(useFileSystemStore.getState().fileTrees.get("sb-1")).toEqual(tree);
        });

        it("setFileTreeSilently also stores without changing loading state", () => {
            useFileSystemStore.getState().setLoadingTree(true);
            useFileSystemStore.getState().setFileTreeSilently("sb-2", makeTree());

            const state = useFileSystemStore.getState();
            expect(state.fileTrees.get("sb-2")).toBeDefined();
        });

        it("updateNodeChildren replaces children at a given path", () => {
            const tree = makeTree();
            useFileSystemStore.getState().setFileTree("sb-3", tree);

            const newChildren: FileNode[] = [
                { name: "new.ts", path: "/workspace/new.ts", type: "file" },
            ];
            useFileSystemStore.getState().updateNodeChildren("sb-3", "/workspace", newChildren);

            const updated = useFileSystemStore.getState().fileTrees.get("sb-3");
            expect(updated?.children).toHaveLength(1);
            expect(updated?.children![0].name).toBe("new.ts");
        });
    });

    // --- Loading and errors ---
    describe("loading state", () => {
        it("setLoadingTree toggles loading flag", () => {
            useFileSystemStore.getState().setLoadingTree(true);
            expect(useFileSystemStore.getState().isLoadingTree).toBe(true);
        });

        it("setTreeError sets error message", () => {
            useFileSystemStore.getState().setTreeError("Network error");
            expect(useFileSystemStore.getState().treeError).toBe("Network error");
        });
    });

    // --- In-flight tracking ---
    describe("in-flight tracking", () => {
        it("setInFlight tracks and clears folder fetch state", () => {
            useFileSystemStore.getState().setInFlight("/workspace/src", true);
            expect(useFileSystemStore.getState().inFlightByPath.has("/workspace/src")).toBe(true);

            useFileSystemStore.getState().setInFlight("/workspace/src", false);
            expect(useFileSystemStore.getState().inFlightByPath.has("/workspace/src")).toBe(false);
        });

        it("setFileInFlight tracks file content prefetch state", () => {
            useFileSystemStore.getState().setFileInFlight("/workspace/app.ts", true);
            expect(useFileSystemStore.getState().inFlightFilesByPath.has("/workspace/app.ts")).toBe(true);
        });
    });

    // --- File operation queue ---
    describe("file operation queue", () => {
        it("queueFileOperation adds with auto-timestamp", () => {
            useFileSystemStore.getState().queueFileOperation({
                type: "add",
                path: "/workspace/new.ts",
                nodeType: "file",
                sandboxId: "sb-1",
            });

            const ops = useFileSystemStore.getState().pendingFileOperations;
            expect(ops).toHaveLength(1);
            expect(ops[0].timestamp).toBeDefined();
            expect(ops[0].path).toBe("/workspace/new.ts");
        });

        it("clearFileOperations by sandboxId", () => {
            useFileSystemStore.getState().queueFileOperation({
                type: "add", path: "/a", nodeType: "file", sandboxId: "sb-1",
            });
            useFileSystemStore.getState().queueFileOperation({
                type: "add", path: "/b", nodeType: "file", sandboxId: "sb-2",
            });

            useFileSystemStore.getState().clearFileOperations("sb-1");
            expect(useFileSystemStore.getState().pendingFileOperations).toHaveLength(1);
            expect(useFileSystemStore.getState().pendingFileOperations[0].sandboxId).toBe("sb-2");
        });

        it("clearFileOperations without sandboxId clears all", () => {
            useFileSystemStore.getState().queueFileOperation({
                type: "add", path: "/a", nodeType: "file", sandboxId: "sb-1",
            });
            useFileSystemStore.getState().clearFileOperations();
            expect(useFileSystemStore.getState().pendingFileOperations).toHaveLength(0);
        });
    });

    // --- File content ---
    describe("file content", () => {
        it("setFileContent and selectFile", () => {
            const content: FileContent = {
                path: "/workspace/app.ts",
                content: "const x = 1;",
                fileType: "code",
                language: "typescript",
                size: 12,
            };
            useFileSystemStore.getState().setFileContent("/workspace/app.ts", content);
            useFileSystemStore.getState().selectFile("/workspace/app.ts");

            expect(useFileSystemStore.getState().selectedFilePath).toBe("/workspace/app.ts");
            expect(useFileSystemStore.getState().openFiles.get("/workspace/app.ts")).toEqual(content);
        });

        it("closeFile removes from open and deselects if active", () => {
            useFileSystemStore.getState().setFileContent("/workspace/app.ts", {} as any);
            useFileSystemStore.getState().selectFile("/workspace/app.ts");
            useFileSystemStore.getState().closeFile("/workspace/app.ts");

            expect(useFileSystemStore.getState().openFiles.has("/workspace/app.ts")).toBe(false);
            expect(useFileSystemStore.getState().selectedFilePath).toBeNull();
        });

        it("closeAllFiles clears all open files", () => {
            useFileSystemStore.getState().setFileContent("/a", {} as any);
            useFileSystemStore.getState().setFileContent("/b", {} as any);
            useFileSystemStore.getState().closeAllFiles();

            expect(useFileSystemStore.getState().openFiles.size).toBe(0);
        });
    });

    // --- Folder expansion ---
    describe("folder expansion", () => {
        it("toggleFolder adds/removes from expanded set", () => {
            useFileSystemStore.getState().toggleFolder("/workspace/src");
            expect(useFileSystemStore.getState().expandedFolders.has("/workspace/src")).toBe(true);

            useFileSystemStore.getState().toggleFolder("/workspace/src");
            expect(useFileSystemStore.getState().expandedFolders.has("/workspace/src")).toBe(false);
        });

        it("expandFolder / collapseFolder explicit operations", () => {
            useFileSystemStore.getState().expandFolder("/workspace/src");
            expect(useFileSystemStore.getState().expandedFolders.has("/workspace/src")).toBe(true);

            useFileSystemStore.getState().collapseFolder("/workspace/src");
            expect(useFileSystemStore.getState().expandedFolders.has("/workspace/src")).toBe(false);
        });

        it("collapseAll clears all expanded folders", () => {
            useFileSystemStore.getState().expandFolder("/a");
            useFileSystemStore.getState().expandFolder("/b");
            useFileSystemStore.getState().collapseAll();

            expect(useFileSystemStore.getState().expandedFolders.size).toBe(0);
        });

        it("markFolderAsEmpty records empty-dir status", () => {
            useFileSystemStore.getState().markFolderAsEmpty("/workspace/empty");
            expect(useFileSystemStore.getState().emptyFolders.has("/workspace/empty")).toBe(true);
        });
    });

    // --- Search ---
    describe("search", () => {
        it("setSearchQuery and clearSearch", () => {
            useFileSystemStore.getState().setSearchQuery("app.ts");
            expect(useFileSystemStore.getState().searchQuery).toBe("app.ts");

            useFileSystemStore.getState().clearSearch();
            expect(useFileSystemStore.getState().searchQuery).toBe("");
        });
    });

    // --- Cleanup ---
    describe("cleanup", () => {
        it("clearSandbox removes tree for specific sandbox", () => {
            useFileSystemStore.getState().setFileTree("sb-1", makeTree());
            useFileSystemStore.getState().setFileTree("sb-2", makeTree());
            useFileSystemStore.getState().clearSandbox("sb-1");

            expect(useFileSystemStore.getState().fileTrees.has("sb-1")).toBe(false);
            expect(useFileSystemStore.getState().fileTrees.has("sb-2")).toBe(true);
        });

        it("clearAll resets entire store", () => {
            useFileSystemStore.getState().setFileTree("sb-1", makeTree());
            useFileSystemStore.getState().expandFolder("/a");
            useFileSystemStore.getState().setSearchQuery("test");
            useFileSystemStore.getState().clearAll();

            const state = useFileSystemStore.getState();
            expect(state.fileTrees.size).toBe(0);
            expect(state.expandedFolders.size).toBe(0);
            expect(state.searchQuery).toBe("");
        });
    });
});
