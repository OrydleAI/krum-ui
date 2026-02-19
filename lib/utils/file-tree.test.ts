/**
 * Tests for file-tree.ts
 *
 * This module builds the hierarchical file-tree that powers the sidebar file
 * explorer.  Tests cover:
 * - sortFileNodes: folders-first + case-insensitive alphabetic + numeric sort
 * - buildFileTree / buildFileTreeArray: flat→hierarchy construction
 * - flattenFileTree / searchFileTree: tree traversal and search
 * - findNodeByPath, toggleFolderExpansion: UI-facing helpers
 * - getFileIcon, formatFileSize, isEditableFile, getFileType: display helpers
 * - getTreeStats: aggregate metrics
 */
import { describe, expect, it } from "vitest";
import type { FileNode } from "@/lib/types/sandbox";
import {
    sortFileNodes,
    buildFileTree,
    buildFileTreeArray,
    flattenFileTree,
    searchFileTree,
    findNodeByPath,
    toggleFolderExpansion,
    getFileIcon,
    getFolderIcon,
    formatFileSize,
    isEditableFile,
    getFileType,
    getTreeStats,
} from "./file-tree";

// ---------------------------------------------------------------------------
// sortFileNodes
// ---------------------------------------------------------------------------
describe("sortFileNodes", () => {
    it("puts folders before files", () => {
        const input: FileNode[] = [
            { name: "b.ts", path: "/b.ts", type: "file" },
            { name: "src", path: "/src", type: "folder", children: [] },
        ];
        const sorted = sortFileNodes([...input]);
        expect(sorted[0].type).toBe("folder");
        expect(sorted[1].type).toBe("file");
    });

    it("sorts alphabetically within the same type (case-insensitive)", () => {
        const input: FileNode[] = [
            { name: "Zebra.ts", path: "/Zebra.ts", type: "file" },
            { name: "alpha.ts", path: "/alpha.ts", type: "file" },
            { name: "beta.ts", path: "/beta.ts", type: "file" },
        ];
        const sorted = sortFileNodes([...input]);
        expect(sorted.map((n) => n.name)).toEqual(["alpha.ts", "beta.ts", "Zebra.ts"]);
    });

    it("sorts numeric segments naturally (file2 < file10)", () => {
        const input: FileNode[] = [
            { name: "file10.ts", path: "/file10.ts", type: "file" },
            { name: "file2.ts", path: "/file2.ts", type: "file" },
        ];
        const sorted = sortFileNodes([...input]);
        expect(sorted[0].name).toBe("file2.ts");
        expect(sorted[1].name).toBe("file10.ts");
    });
});

// ---------------------------------------------------------------------------
// buildFileTree
// ---------------------------------------------------------------------------
describe("buildFileTree", () => {
    const basePath = "/workspace/project";

    it("creates a root node with the base path name", () => {
        const tree = buildFileTree([], basePath);
        expect(tree.name).toBe("project");
        expect(tree.path).toBe(basePath);
        expect(tree.type).toBe("folder");
        expect(tree.isExpanded).toBe(true); // root auto-expanded
    });

    it("builds nested hierarchy from flat file list", () => {
        const files: FileNode[] = [
            { name: "index.ts", path: `${basePath}/src/index.ts`, type: "file" },
            { name: "utils.ts", path: `${basePath}/src/utils.ts`, type: "file" },
        ];
        const tree = buildFileTree(files, basePath);
        // Should have created intermediate src/ folder
        expect(tree.children).toHaveLength(1);
        expect(tree.children![0].name).toBe("src");
        expect(tree.children![0].type).toBe("folder");
        expect(tree.children![0].children).toHaveLength(2);
    });

    it("creates intermediate directories when path has missing parents", () => {
        const files: FileNode[] = [
            { name: "deep.ts", path: `${basePath}/a/b/c/deep.ts`, type: "file" },
        ];
        const tree = buildFileTree(files, basePath);
        // a -> b -> c -> deep.ts
        const a = tree.children![0];
        expect(a.name).toBe("a");
        expect(a.type).toBe("folder");
        expect(a.children![0].name).toBe("b");
        expect(a.children![0].children![0].name).toBe("c");
        expect(a.children![0].children![0].children![0].name).toBe("deep.ts");
    });

    it("deduplicates nodes at the same path", () => {
        const files: FileNode[] = [
            { name: "a.ts", path: `${basePath}/src/a.ts`, type: "file" },
            { name: "b.ts", path: `${basePath}/src/b.ts`, type: "file" },
            { name: "a.ts", path: `${basePath}/src/a.ts`, type: "file" }, // duplicate
        ];
        const tree = buildFileTree(files, basePath);
        const src = tree.children![0];
        expect(src.children).toHaveLength(2);
    });

    it("handles trailing slashes in basePath", () => {
        const tree = buildFileTree([], "/workspace/project/");
        expect(tree.path).toBe("/workspace/project");
    });
});

// ---------------------------------------------------------------------------
// buildFileTreeArray
// ---------------------------------------------------------------------------
describe("buildFileTreeArray", () => {
    it("returns the children of the root (no wrapper node)", () => {
        const files: FileNode[] = [
            { name: "readme.md", path: "/root/readme.md", type: "file" },
        ];
        const arr = buildFileTreeArray(files, "/root");
        expect(arr).toHaveLength(1);
        expect(arr[0].name).toBe("readme.md");
    });
});

// ---------------------------------------------------------------------------
// flattenFileTree & searchFileTree
// ---------------------------------------------------------------------------
describe("flattenFileTree", () => {
    it("includes the root and all descendants", () => {
        const tree: FileNode = {
            name: "root",
            path: "/root",
            type: "folder",
            children: [
                { name: "a.ts", path: "/root/a.ts", type: "file" },
                {
                    name: "sub",
                    path: "/root/sub",
                    type: "folder",
                    children: [
                        { name: "b.ts", path: "/root/sub/b.ts", type: "file" },
                    ],
                },
            ],
        };
        const flat = flattenFileTree(tree);
        expect(flat).toHaveLength(4);
    });
});

describe("searchFileTree", () => {
    const tree: FileNode = {
        name: "root",
        path: "/root",
        type: "folder",
        children: [
            { name: "README.md", path: "/root/README.md", type: "file" },
            { name: "src", path: "/root/src", type: "folder", children: [] },
        ],
    };

    it("finds nodes by partial name match (case-insensitive)", () => {
        const results = searchFileTree(tree, "readme");
        expect(results).toHaveLength(1);
        expect(results[0].name).toBe("README.md");
    });

    it("returns empty when no match is found", () => {
        expect(searchFileTree(tree, "nonexistent")).toHaveLength(0);
    });
});

// ---------------------------------------------------------------------------
// findNodeByPath
// ---------------------------------------------------------------------------
describe("findNodeByPath", () => {
    const tree: FileNode = {
        name: "root",
        path: "/root",
        type: "folder",
        children: [
            { name: "a.ts", path: "/root/a.ts", type: "file" },
        ],
    };

    it("returns the node when path matches exactly", () => {
        expect(findNodeByPath(tree, "/root/a.ts")?.name).toBe("a.ts");
    });

    it("returns null when path does not exist", () => {
        expect(findNodeByPath(tree, "/root/missing.ts")).toBeNull();
    });

    it("returns root if root path is given", () => {
        expect(findNodeByPath(tree, "/root")?.name).toBe("root");
    });
});

// ---------------------------------------------------------------------------
// toggleFolderExpansion
// ---------------------------------------------------------------------------
describe("toggleFolderExpansion", () => {
    it("toggles the isExpanded flag for the target path", () => {
        const tree: FileNode = {
            name: "root",
            path: "/root",
            type: "folder",
            isExpanded: false,
            children: [],
        };
        const toggled = toggleFolderExpansion(tree, "/root");
        expect(toggled.isExpanded).toBe(true);
        const toggledBack = toggleFolderExpansion(toggled, "/root");
        expect(toggledBack.isExpanded).toBe(false);
    });

    it("returns unchanged tree when path doesn't match", () => {
        const tree: FileNode = {
            name: "root",
            path: "/root",
            type: "folder",
            isExpanded: false,
            children: [],
        };
        const result = toggleFolderExpansion(tree, "/other");
        expect(result.isExpanded).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------
describe("getFileIcon", () => {
    it("returns 'typescript' for .ts files", () => {
        expect(getFileIcon("app.ts")).toBe("typescript");
    });

    it("returns 'react' for .tsx files", () => {
        expect(getFileIcon("component.tsx")).toBe("react");
    });

    it("returns 'file' for unknown extensions", () => {
        expect(getFileIcon("data.xyz")).toBe("file");
    });

    it("returns 'image' for image extensions", () => {
        expect(getFileIcon("logo.png")).toBe("image");
    });
});

describe("getFolderIcon", () => {
    it("returns 'folder-open' when expanded, 'folder' when collapsed", () => {
        expect(getFolderIcon(true)).toBe("folder-open");
        expect(getFolderIcon(false)).toBe("folder");
    });
});

describe("formatFileSize", () => {
    it("formats 0 or undefined as '0 B'", () => {
        expect(formatFileSize(0)).toBe("0 B");
        expect(formatFileSize(undefined)).toBe("0 B");
    });

    it("formats bytes correctly", () => {
        expect(formatFileSize(512)).toBe("512 B");
    });

    it("formats kilobytes with one decimal", () => {
        expect(formatFileSize(1024)).toBe("1.0 KB");
    });

    it("formats megabytes with one decimal", () => {
        expect(formatFileSize(1024 * 1024)).toBe("1.0 MB");
    });
});

describe("isEditableFile", () => {
    it("returns true for code files like .ts, .py", () => {
        expect(isEditableFile("app.ts")).toBe(true);
        expect(isEditableFile("main.py")).toBe(true);
    });

    it("returns true for config files like .json, .yaml", () => {
        expect(isEditableFile("package.json")).toBe(true);
        expect(isEditableFile("config.yaml")).toBe(true);
    });

    it("returns false for binary files", () => {
        expect(isEditableFile("image.png")).toBe(false);
        expect(isEditableFile("app.exe")).toBe(false);
    });
});

describe("getFileType", () => {
    it("returns 'markdown' for .md files", () => {
        expect(getFileType("README.md")).toBe("markdown");
    });

    it("returns 'text' for json and yaml", () => {
        expect(getFileType("data.json")).toBe("text");
        expect(getFileType("config.yml")).toBe("text");
    });

    it("returns 'code' for .ts, .tsx etc", () => {
        expect(getFileType("app.tsx")).toBe("code");
    });

    it("returns 'binary' for unknown extensions", () => {
        expect(getFileType("archive.zip")).toBe("binary");
    });
});

// ---------------------------------------------------------------------------
// getTreeStats
// ---------------------------------------------------------------------------
describe("getTreeStats", () => {
    it("counts files, folders, and total size", () => {
        const tree: FileNode = {
            name: "root",
            path: "/root",
            type: "folder",
            children: [
                { name: "a.ts", path: "/root/a.ts", type: "file", size: 100 },
                {
                    name: "sub",
                    path: "/root/sub",
                    type: "folder",
                    children: [
                        { name: "b.ts", path: "/root/sub/b.ts", type: "file", size: 200 },
                    ],
                },
            ],
        };
        const stats = getTreeStats(tree);
        expect(stats.totalFiles).toBe(2);
        expect(stats.totalFolders).toBe(2); // root + sub
        expect(stats.totalSize).toBe(300);
    });
});
