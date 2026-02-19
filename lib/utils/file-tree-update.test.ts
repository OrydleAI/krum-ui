/**
 * Tests for file-tree-update.ts
 *
 * This module provides immutable helpers for updating file tree nodes.
 * It is used by the file-system store to patch cached trees when files are
 * modified in the sandbox.
 */
import { describe, expect, it } from "vitest";
import type { FileNode } from "@/lib/types/sandbox";
import {
    getParentPath,
    updateNodeChildren,
    findNodeByPath,
    nodeExists,
} from "./file-tree-update";

describe("getParentPath", () => {
    it("returns parent directory for a file path", () => {
        expect(getParentPath("/workspace/src/app.ts")).toBe("/workspace/src");
    });

    it("returns empty string for root-level path (no slash)", () => {
        expect(getParentPath("file.ts")).toBe("");
    });

    it("strips trailing slashes before computing parent", () => {
        expect(getParentPath("/workspace/src/")).toBe("/workspace");
    });

    it("handles single-segment paths", () => {
        expect(getParentPath("/workspace")).toBe("");
    });
});

describe("updateNodeChildren", () => {
    const tree: FileNode = {
        name: "root",
        path: "/root",
        type: "folder",
        children: [
            {
                name: "src",
                path: "/root/src",
                type: "folder",
                children: [
                    { name: "old.ts", path: "/root/src/old.ts", type: "file" },
                ],
            },
        ],
    };

    it("replaces children at the target path", () => {
        const newChildren: FileNode[] = [
            { name: "new.ts", path: "/root/src/new.ts", type: "file" },
        ];
        const result = updateNodeChildren(tree, "/root/src", newChildren);
        expect(result.children![0].children).toHaveLength(1);
        expect(result.children![0].children![0].name).toBe("new.ts");
    });

    it("returns unchanged tree when target path is not found", () => {
        const result = updateNodeChildren(tree, "/nonexistent", []);
        expect(result).toEqual(tree);
    });

    it("produces a new reference (immutable)", () => {
        const result = updateNodeChildren(tree, "/root/src", []);
        expect(result).not.toBe(tree);
    });
});

describe("findNodeByPath (file-tree-update)", () => {
    const tree: FileNode = {
        name: "root",
        path: "/root",
        type: "folder",
        children: [
            {
                name: "deep",
                path: "/root/deep",
                type: "folder",
                children: [
                    { name: "file.ts", path: "/root/deep/file.ts", type: "file" },
                ],
            },
        ],
    };

    it("finds deeply nested nodes", () => {
        const node = findNodeByPath(tree, "/root/deep/file.ts");
        expect(node).not.toBeNull();
        expect(node!.name).toBe("file.ts");
    });

    it("returns null for non-existent path", () => {
        expect(findNodeByPath(tree, "/root/nope")).toBeNull();
    });
});

describe("nodeExists", () => {
    const tree: FileNode = {
        name: "root",
        path: "/root",
        type: "folder",
        children: [
            { name: "a.ts", path: "/root/a.ts", type: "file" },
        ],
    };

    it("returns true when node is in tree", () => {
        expect(nodeExists(tree, "/root/a.ts")).toBe(true);
    });

    it("returns false when node is not in tree", () => {
        expect(nodeExists(tree, "/root/z.ts")).toBe(false);
    });
});
