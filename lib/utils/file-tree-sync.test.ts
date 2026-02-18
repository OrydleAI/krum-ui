import { describe, expect, it } from "vitest";
import { isFileOperationTool, parseFileOperation } from "./file-tree-sync";

describe("file-tree-sync tool inference", () => {
  it("supports canonical DeepAgents mutation tools", () => {
    expect(isFileOperationTool("write_file")).toBe(true);
    expect(isFileOperationTool("edit_file")).toBe(true);
  });

  it("supports legacy and extended mutation aliases", () => {
    expect(isFileOperationTool("file_write")).toBe(true);
    expect(isFileOperationTool("file_edit")).toBe(true);
    expect(isFileOperationTool("str_replace_editor")).toBe(true);
  });

  it("parses write/edit/delete operations with path extraction", () => {
    const write = parseFileOperation("write_file", { file_path: "/src/a.ts", content: "x" });
    const edit = parseFileOperation("edit_file", { path: "/src/a.ts", old_string: "x", new_string: "y" });
    const del = parseFileOperation("delete_file", { path: "/src/a.ts" });

    expect(write).toMatchObject({ type: "add", path: "/src/a.ts", nodeType: "file" });
    expect(edit).toMatchObject({ type: "add", path: "/src/a.ts", nodeType: "file" });
    expect(del).toMatchObject({ type: "delete", path: "/src/a.ts", nodeType: "file" });
  });

  it("extracts path from file array for replace tool", () => {
    const replace = parseFileOperation("file_replace_content", {
      files: ["/src/a.ts", "/src/b.ts"],
      pattern: "foo",
      new_value: "bar",
    });
    expect(replace).toMatchObject({ type: "add", path: "/src/a.ts", nodeType: "file" });
  });

  it("extracts path from alternate arg keys", () => {
    const replaceInFile = parseFileOperation("replace_in_file", {
      target_file: "/src/c.ts",
      pattern: "a",
      new_value: "b",
    });
    const createTextFile = parseFileOperation("create_text_file", {
      filename: "/docs/README.md",
      content: "hello",
    });

    expect(replaceInFile).toMatchObject({ type: "add", path: "/src/c.ts", nodeType: "file" });
    expect(createTextFile).toMatchObject({ type: "add", path: "/docs/README.md", nodeType: "file" });
  });

  it("ignores non-mutation tools", () => {
    expect(isFileOperationTool("read_file")).toBe(false);
    expect(parseFileOperation("read_file", { path: "/src/a.ts" })).toBeNull();
  });
});
