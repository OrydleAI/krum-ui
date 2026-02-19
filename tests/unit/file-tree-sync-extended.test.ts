/**
 * Extended tests for file-tree-sync.ts
 *
 * Beyond the tool inference tests already in the co-located test file,
 * these cover the **tree mutation functions**:
 * - cloneTree: deep independent copy
 * - applyOptimisticAdd: creates files/dirs with intermediate parents
 * - applyOptimisticDelete: removes nodes by path
 * - extractTreePaths / treesMatch / getTreeDiff: comparison utilities
 */
import { describe, expect, it } from "vitest";
import type { FileNode } from "@/lib/types/sandbox";
import {
    cloneTree,
    applyOptimisticAdd,
    applyOptimisticDelete,
    extractTreePaths,
    treesMatch,
    getTreeDiff,
    parseFileOperation,
} from "@/lib/utils/file-tree-sync";

const makeRoot = (): FileNode => ({
    name: "workspace",
    path: "/workspace",
    type: "folder",
    children: [
        {
            name: "src",
            path: "/workspace/src",
            type: "folder",
            children: [
                { name: "app.ts", path: "/workspace/src/app.ts", type: "file" },
            ],
        },
        { name: "README.md", path: "/workspace/README.md", type: "file" },
    ],
});

// ---------------------------------------------------------------------------
// cloneTree
// ---------------------------------------------------------------------------
describe("cloneTree", () => {
    it("produces a deep clone (modifying clone does not affect original)", () => {
        const original = makeRoot();
        const clone = cloneTree(original);

        // Structurally equal
        expect(clone).toEqual(original);

        // Referentially distinct
        expect(clone).not.toBe(original);
        expect(clone.children).not.toBe(original.children);
        expect(clone.children![0]).not.toBe(original.children![0]);
    });
});

// ---------------------------------------------------------------------------
// applyOptimisticAdd
// ---------------------------------------------------------------------------
describe("applyOptimisticAdd", () => {
    it("adds a new file in an existing directory", () => {
        const tree = makeRoot();
        const updated = applyOptimisticAdd(tree, "/workspace/src/new.ts", "file");

        const srcChildren = updated.children!.find(c => c.name === "src")!.children!;
        expect(srcChildren.some(c => c.name === "new.ts")).toBe(true);
    });

    it("creates intermediate directories when they do not exist", () => {
        const tree = makeRoot();
        const updated = applyOptimisticAdd(
            tree,
            "/workspace/lib/utils/helper.ts",
            "file",
        );

        const lib = updated.children!.find(c => c.name === "lib");
        expect(lib).toBeDefined();
        expect(lib!.type).toBe("folder");
        expect(lib!.children![0].name).toBe("utils");
        expect(lib!.children![0].children![0].name).toBe("helper.ts");
    });

    it("adds a folder node when nodeType is folder", () => {
        const tree = makeRoot();
        const updated = applyOptimisticAdd(tree, "/workspace/tests", "folder");

        const tests = updated.children!.find(c => c.name === "tests");
        expect(tests).toBeDefined();
        expect(tests!.type).toBe("folder");
        expect(tests!.children).toEqual([]);
    });

    it("does not duplicate existing nodes", () => {
        const tree = makeRoot();
        const updated = applyOptimisticAdd(tree, "/workspace/src/app.ts", "file");

        const srcChildren = updated.children!.find(c => c.name === "src")!.children!;
        const appFiles = srcChildren.filter(c => c.name === "app.ts");
        expect(appFiles).toHaveLength(1);
    });

    it("does not modify the original tree", () => {
        const tree = makeRoot();
        const originalChildCount = tree.children!.length;
        applyOptimisticAdd(tree, "/workspace/newfile.ts", "file");

        expect(tree.children).toHaveLength(originalChildCount);
    });

    it("handles relative paths (strips root prefix)", () => {
        const tree = makeRoot();
        const updated = applyOptimisticAdd(tree, "/workspace/config.json", "file");

        expect(updated.children!.some(c => c.name === "config.json")).toBe(true);
    });
});

// ---------------------------------------------------------------------------
// applyOptimisticDelete
// ---------------------------------------------------------------------------
describe("applyOptimisticDelete", () => {
    it("removes a file at the given path", () => {
        const tree = makeRoot();
        const updated = applyOptimisticDelete(tree, "/workspace/README.md");

        expect(updated.children!.find(c => c.name === "README.md")).toBeUndefined();
    });

    it("removes a deeply nested file", () => {
        const tree = makeRoot();
        const updated = applyOptimisticDelete(tree, "/workspace/src/app.ts");

        const src = updated.children!.find(c => c.name === "src");
        expect(src!.children).toHaveLength(0);
    });

    it("does not modify the original tree", () => {
        const tree = makeRoot();
        applyOptimisticDelete(tree, "/workspace/README.md");

        expect(tree.children!.find(c => c.name === "README.md")).toBeDefined();
    });

    it("returns identical tree when path is not found", () => {
        const tree = makeRoot();
        const updated = applyOptimisticDelete(tree, "/workspace/nonexistent.ts");

        expect(treesMatch(tree, updated)).toBe(true);
    });
});

// ---------------------------------------------------------------------------
// extractTreePaths / treesMatch / getTreeDiff
// ---------------------------------------------------------------------------
describe("extractTreePaths", () => {
    it("returns a Set of all node paths including root", () => {
        const tree = makeRoot();
        const paths = extractTreePaths(tree);

        expect(paths.has("/workspace")).toBe(true);
        expect(paths.has("/workspace/src")).toBe(true);
        expect(paths.has("/workspace/src/app.ts")).toBe(true);
        expect(paths.has("/workspace/README.md")).toBe(true);
        expect(paths.size).toBe(4);
    });
});

describe("treesMatch", () => {
    it("returns true for identical trees", () => {
        const tree = makeRoot();
        const clone = cloneTree(tree);
        expect(treesMatch(tree, clone)).toBe(true);
    });

    it("returns false when structures differ", () => {
        const tree = makeRoot();
        const modified = applyOptimisticAdd(tree, "/workspace/extra.ts", "file");
        expect(treesMatch(tree, modified)).toBe(false);
    });

    it("returns true for two nulls", () => {
        expect(treesMatch(null, null)).toBe(true);
    });

    it("returns false when one is null", () => {
        expect(treesMatch(makeRoot(), null)).toBe(false);
        expect(treesMatch(null, makeRoot())).toBe(false);
    });
});

describe("getTreeDiff", () => {
    it("reports added paths", () => {
        const oldTree = makeRoot();
        const newTree = applyOptimisticAdd(oldTree, "/workspace/new.ts", "file");

        const diff = getTreeDiff(oldTree, newTree);
        expect(diff.added).toContain("/workspace/new.ts");
        expect(diff.removed).toHaveLength(0);
    });

    it("reports removed paths", () => {
        const oldTree = makeRoot();
        const newTree = applyOptimisticDelete(oldTree, "/workspace/README.md");

        const diff = getTreeDiff(oldTree, newTree);
        expect(diff.removed).toContain("/workspace/README.md");
        expect(diff.added).toHaveLength(0);
    });

    it("handles null trees", () => {
        const diff = getTreeDiff(null, null);
        expect(diff.added).toHaveLength(0);
        expect(diff.removed).toHaveLength(0);
    });
});

// ---------------------------------------------------------------------------
// parseFileOperation – additional edge cases
// ---------------------------------------------------------------------------
describe("parseFileOperation (extended)", () => {
    it("handles JSON string args (OpenAI function.arguments format)", () => {
        const result = parseFileOperation(
            "write_file",
            JSON.stringify({ file_path: "/src/app.ts", content: "x" }),
        );
        expect(result).toMatchObject({
            type: "add",
            path: "/src/app.ts",
            nodeType: "file",
        });
    });

    it("returns null for unparseable string args", () => {
        const result = parseFileOperation("write_file", "not json");
        expect(result).toBeNull();
    });

    it("detects directory operations (mkdir, directory_create)", () => {
        const mkdir = parseFileOperation("mkdir", { path: "/workspace/new-dir" });
        expect(mkdir).toMatchObject({ type: "add", nodeType: "folder" });

        const dirCreate = parseFileOperation("directory_create", {
            directory: "/workspace/new-dir",
        });
        expect(dirCreate).toMatchObject({ type: "add", nodeType: "folder" });
    });

    it("handles paths from 'output_path' arg key", () => {
        const result = parseFileOperation("write_file", {
            output_path: "/dist/bundle.js",
            content: "code",
        });
        expect(result).toMatchObject({ path: "/dist/bundle.js" });
    });

    it("returns null for null/undefined/non-object args", () => {
        expect(parseFileOperation("write_file", null as any)).toBeNull();
        expect(parseFileOperation("write_file", undefined as any)).toBeNull();
    });

    it("handles 'paths' array with object entries", () => {
        const result = parseFileOperation("remove_files", {
            paths: [{ path: "/src/old.ts" }],
        });
        expect(result).toMatchObject({ type: "delete", path: "/src/old.ts" });
    });
});
