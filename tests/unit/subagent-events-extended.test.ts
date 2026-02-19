/**
 * Extended tests for subagent-events.ts
 *
 * Beyond the basic context mapping already tested in the co-located file,
 * these test the individual helper functions in isolation:
 * - normalizeNodeName: maps raw LangGraph node names to canonical roles
 * - isThinkToolCall / isTaskToolCall: tool call classification
 * - getSubagentTypeFromTaskCall: extracts agent type from task call args
 * - toSubAgent: converts ToolCall to SubAgent entity
 */
import { describe, expect, it } from "vitest";
import {
    normalizeNodeName,
    isThinkToolCall,
    isTaskToolCall,
    getSubagentTypeFromTaskCall,
    toSubAgent,
    THINK_TOOL_NAMES,
} from "@/lib/utils/subagent-events";
import type { ToolCall } from "@/lib/types/agent-state";

// ---------------------------------------------------------------------------
// normalizeNodeName
// ---------------------------------------------------------------------------
describe("normalizeNodeName", () => {
    it("maps 'assistant' to 'supervisor'", () => {
        expect(normalizeNodeName("assistant")).toBe("supervisor");
    });

    it("maps 'AI' (case-insensitive) to 'supervisor'", () => {
        expect(normalizeNodeName("AI")).toBe("supervisor");
    });

    it("maps names containing 'supervisor' to 'supervisor'", () => {
        expect(normalizeNodeName("main_supervisor")).toBe("supervisor");
    });

    it("maps 'pm' to 'pm'", () => {
        expect(normalizeNodeName("pm")).toBe("pm");
    });

    it("maps names containing 'product_manager' to 'pm'", () => {
        expect(normalizeNodeName("senior_product_manager")).toBe("pm");
    });

    it("maps names containing 'architect' to 'architect'", () => {
        expect(normalizeNodeName("solutions_architect")).toBe("architect");
    });

    it("maps names containing 'engineer' to 'engineer'", () => {
        expect(normalizeNodeName("software_engineer")).toBe("engineer");
    });

    it("returns undefined for undefined/empty input", () => {
        expect(normalizeNodeName(undefined)).toBeUndefined();
        expect(normalizeNodeName("")).toBeUndefined();
    });

    it("passes through unknown names as lowercase", () => {
        expect(normalizeNodeName("CustomAgent")).toBe("customagent");
    });
});

// ---------------------------------------------------------------------------
// isThinkToolCall / isTaskToolCall
// ---------------------------------------------------------------------------
describe("tool call classification", () => {
    it("recognizes all think tool names", () => {
        for (const name of THINK_TOOL_NAMES) {
            expect(isThinkToolCall({ id: "t", name, args: {}, status: "pending" }))
                .toBe(true);
        }
    });

    it("does not classify non-think tools as think", () => {
        expect(
            isThinkToolCall({ id: "t", name: "write_file", args: {}, status: "pending" }),
        ).toBe(false);
    });

    it("classifies 'task' tool calls correctly", () => {
        expect(
            isTaskToolCall({ id: "t", name: "task", args: {}, status: "pending" }),
        ).toBe(true);
        expect(
            isTaskToolCall({ id: "t", name: "write_file", args: {}, status: "pending" }),
        ).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// getSubagentTypeFromTaskCall
// ---------------------------------------------------------------------------
describe("getSubagentTypeFromTaskCall", () => {
    it("extracts from subagent_type arg", () => {
        const tc: ToolCall = {
            id: "tc-1",
            name: "task",
            args: { subagent_type: "Engineer" },
            status: "pending",
        };
        expect(getSubagentTypeFromTaskCall(tc)).toBe("engineer");
    });

    it("falls back to agent arg", () => {
        const tc: ToolCall = {
            id: "tc-2",
            name: "task",
            args: { agent: "PM" },
            status: "pending",
        };
        expect(getSubagentTypeFromTaskCall(tc)).toBe("pm");
    });

    it("falls back to name arg", () => {
        const tc: ToolCall = {
            id: "tc-3",
            name: "task",
            args: { name: "Architect" },
            status: "pending",
        };
        expect(getSubagentTypeFromTaskCall(tc)).toBe("architect");
    });

    it("returns undefined for non-task tool calls", () => {
        const tc: ToolCall = {
            id: "tc-4",
            name: "write_file",
            args: { subagent_type: "engineer" },
            status: "pending",
        };
        expect(getSubagentTypeFromTaskCall(tc)).toBeUndefined();
    });

    it("returns undefined when no identifying arg exists", () => {
        const tc: ToolCall = {
            id: "tc-5",
            name: "task",
            args: { description: "do something" },
            status: "pending",
        };
        expect(getSubagentTypeFromTaskCall(tc)).toBeUndefined();
    });
});

// ---------------------------------------------------------------------------
// toSubAgent
// ---------------------------------------------------------------------------
describe("toSubAgent", () => {
    it("builds SubAgent with the right properties", () => {
        const tc: ToolCall = {
            id: "task-1",
            name: "task",
            args: {
                subagent_type: "engineer",
                description: "build the feature",
            },
            status: "completed",
            result: "feature built",
        };

        const sub = toSubAgent(tc);
        expect(sub.id).toBe("task-1");
        expect(sub.name).toBe("task");
        expect(sub.subAgentName).toBe("engineer");
        expect(sub.input).toBe("build the feature");
        expect(sub.output).toBe("feature built");
        expect(sub.status).toBe("completed");
    });

    it("uses 'instructions' as input when description is missing", () => {
        const tc: ToolCall = {
            id: "task-2",
            name: "task",
            args: { agent: "pm", instructions: "please analyze" },
            status: "pending",
        };
        const sub = toSubAgent(tc);
        expect(sub.input).toBe("please analyze");
    });

    it("defaults name to 'subagent' when no identifying arg exists", () => {
        const tc: ToolCall = {
            id: "task-3",
            name: "task",
            args: {},
            status: "pending",
        };
        const sub = toSubAgent(tc);
        expect(sub.subAgentName).toBe("subagent");
    });

    it("maps 'pending' status to 'active' for SubAgent", () => {
        const tc: ToolCall = {
            id: "task-4",
            name: "task",
            args: { subagent_type: "architect" },
            status: "pending",
        };
        const sub = toSubAgent(tc);
        expect(sub.status).toBe("active");
    });

    it("preserves error and interrupted status", () => {
        expect(
            toSubAgent({
                id: "e", name: "task", args: {}, status: "error",
            }).status,
        ).toBe("error");

        expect(
            toSubAgent({
                id: "i", name: "task", args: {}, status: "interrupted",
            }).status,
        ).toBe("interrupted");
    });
});
