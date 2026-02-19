/**
 * Tests for lib/utils.ts
 *
 * This file contains the `cn` utility (tailwind-merge + clsx) used throughout
 * the UI and `extractStringFromMessageContent` which normalises LangGraph
 * message content for rendering.
 */
import { describe, expect, it } from "vitest";
import { cn, extractStringFromMessageContent } from "./utils";
import type { Message } from "@langchain/langgraph-sdk";

// ---------------------------------------------------------------------------
// cn (className merge helper)
// ---------------------------------------------------------------------------
describe("cn", () => {
    it("merges class names with clsx logic", () => {
        expect(cn("p-4", "mt-2")).toContain("p-4");
        expect(cn("p-4", "mt-2")).toContain("mt-2");
    });

    it("handles conditional class names", () => {
        const result = cn("base", false && "hidden", undefined, null, "extra");
        expect(result).toContain("base");
        expect(result).toContain("extra");
        expect(result).not.toContain("hidden");
    });

    it("resolves tailwind conflicts (last wins)", () => {
        // tailwind-merge should resolve p-4 vs p-2 → p-2
        const result = cn("p-4", "p-2");
        expect(result).toBe("p-2");
    });

    it("returns empty string for no inputs", () => {
        expect(cn()).toBe("");
    });
});

// ---------------------------------------------------------------------------
// extractStringFromMessageContent
// ---------------------------------------------------------------------------
describe("extractStringFromMessageContent", () => {
    it("returns string content directly", () => {
        const msg = { content: "hello world" } as Message;
        expect(extractStringFromMessageContent(msg)).toBe("hello world");
    });

    it("extracts text from array content blocks", () => {
        const msg = {
            content: [
                { type: "text", text: "part one" },
                "part two",
                { type: "tool_use", id: "x", name: "foo", input: {} },
                { type: "text", text: "part three" },
            ],
        } as unknown as Message;
        expect(extractStringFromMessageContent(msg)).toBe(
            "part onepart twopart three",
        );
    });

    it("returns empty string for non-string non-array content", () => {
        const msg = { content: 42 } as unknown as Message;
        expect(extractStringFromMessageContent(msg)).toBe("");
    });

    it("handles empty string content", () => {
        const msg = { content: "" } as Message;
        expect(extractStringFromMessageContent(msg)).toBe("");
    });

    it("handles empty array content", () => {
        const msg = { content: [] } as unknown as Message;
        expect(extractStringFromMessageContent(msg)).toBe("");
    });
});
