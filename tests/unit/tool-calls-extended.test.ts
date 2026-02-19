/**
 * Extended tests for tool-calls.ts
 *
 * Focuses on processMessagesWithToolCalls behaviour:
 * - showAvatar logic (avatar shown when message type changes)
 * - previousProcessedMessages merging
 * - Tool result matching by tool_call_id, by name, and by single-pending
 * - Error status detection from tool messages
 * - getCompletedFileOperations filter
 * - getAllToolCalls flat extraction
 */
import { describe, expect, it } from "vitest";
import type { Message } from "@langchain/langgraph-sdk";
import {
    processMessagesWithToolCalls,
    extractToolCallsFromMessage,
    getAllToolCalls,
    getCompletedFileOperations,
    type ProcessedMessage,
} from "@/lib/utils/tool-calls";

// ---------------------------------------------------------------------------
// processMessagesWithToolCalls
// ---------------------------------------------------------------------------
describe("processMessagesWithToolCalls", () => {
    it("assigns showAvatar=true when message type changes from previous", () => {
        const messages = [
            { id: "h-1", type: "human", content: "hello" },
            { id: "ai-1", type: "ai", content: "hi there", tool_calls: [] },
            { id: "h-2", type: "human", content: "ok" },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages);

        // First human always has avatar
        expect(processed[0].showAvatar).toBe(true);
        // AI after human → avatar
        expect(processed[1].showAvatar).toBe(true);
        // Human after AI → avatar
        expect(processed[2].showAvatar).toBe(true);
    });

    it("assigns showAvatar=false for consecutive same-type messages", () => {
        const messages = [
            { id: "ai-1", type: "ai", content: "part1", tool_calls: [] },
            { id: "ai-2", type: "ai", content: "part2", tool_calls: [] },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages);
        expect(processed[0].showAvatar).toBe(true); // first always
        expect(processed[1].showAvatar).toBe(false); // same type
    });

    it("matches tool result to call via tool_call_id", () => {
        const messages = [
            {
                id: "ai-1",
                type: "ai",
                content: "",
                tool_calls: [
                    { id: "tc-1", name: "write_file", args: { path: "/a" } },
                ],
            },
            {
                id: "tool-1",
                type: "tool",
                tool_call_id: "tc-1",
                content: "created",
            },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages);
        const tc = processed[0].toolCalls[0];
        expect(tc.status).toBe("completed");
        expect(tc.result).toBe("created");
    });

    it("matches tool result by name when tool_call_id is missing", () => {
        const messages = [
            {
                id: "ai-1",
                type: "ai",
                content: "",
                tool_calls: [
                    { id: "tc-x", name: "read_file", args: {} },
                ],
            },
            {
                id: "tool-1",
                type: "tool",
                name: "read_file",
                content: "file contents here",
            },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages);
        expect(processed[0].toolCalls[0].status).toBe("completed");
    });

    it("matches single pending tool call when no other identifiers match", () => {
        const messages = [
            {
                id: "ai-1",
                type: "ai",
                content: "",
                tool_calls: [
                    { id: "only-one", name: "execute_code", args: {} },
                ],
            },
            {
                id: "tool-1",
                type: "tool",
                content: "execution result",
            },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages);
        expect(processed[0].toolCalls[0].status).toBe("completed");
    });

    it("detects error status from tool message", () => {
        const messages = [
            {
                id: "ai-1",
                type: "ai",
                content: "",
                tool_calls: [
                    { id: "tc-err", name: "execute_code", args: {} },
                ],
            },
            {
                id: "tool-err",
                type: "tool",
                tool_call_id: "tc-err",
                status: "error",
                content: "failed",
            },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages);
        expect(processed[0].toolCalls[0].status).toBe("error");
    });

    it("detects error from is_error flag", () => {
        const messages = [
            {
                id: "ai-1",
                type: "ai",
                content: "",
                tool_calls: [
                    { id: "tc-err2", name: "write_file", args: {} },
                ],
            },
            {
                id: "tool-err2",
                type: "tool",
                tool_call_id: "tc-err2",
                is_error: true,
                content: "permission denied",
            },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages);
        expect(processed[0].toolCalls[0].status).toBe("error");
    });

    it("merges previousProcessedMessages to preserve tool call state across re-renders", () => {
        const previousMessages: ProcessedMessage[] = [
            {
                message: { id: "ai-1", type: "ai", content: "" } as unknown as Message,
                toolCalls: [
                    {
                        id: "tc-prev",
                        name: "write_file",
                        args: { path: "/a" },
                        status: "completed",
                        result: "done",
                    },
                ],
            },
        ];

        // New messages only have the AI message (tool calls might be stripped in stream)
        const messages = [
            {
                id: "ai-1",
                type: "ai",
                content: "",
                tool_calls: [], // empty this time
            },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages, {
            previousProcessedMessages: previousMessages,
        });

        // Should have preserved the previous tool call
        expect(processed[0].toolCalls).toHaveLength(1);
        expect(processed[0].toolCalls[0].status).toBe("completed");
    });

    it("extracts content from array-format tool messages", () => {
        const messages = [
            {
                id: "ai-1",
                type: "ai",
                content: "",
                tool_calls: [
                    { id: "tc-arr", name: "write_file", args: {} },
                ],
            },
            {
                id: "tool-arr",
                type: "tool",
                tool_call_id: "tc-arr",
                content: [
                    { type: "text", text: "first part" },
                    "second part",
                ],
            },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages);
        expect(processed[0].toolCalls[0].result).toBe("first partsecond part");
    });

    it("filters out tool-type messages from processed output (only human/ai)", () => {
        const messages = [
            { id: "h-1", type: "human", content: "hi" },
            {
                id: "ai-1",
                type: "ai",
                content: "",
                tool_calls: [{ id: "tc-1", name: "think_tool", args: {} }],
            },
            { id: "tool-1", type: "tool", tool_call_id: "tc-1", content: "thought" },
        ] as unknown as Message[];

        const processed = processMessagesWithToolCalls(messages);
        const types = processed.map(p => p.message.type);
        expect(types).toEqual(["human", "ai"]);
    });
});

// ---------------------------------------------------------------------------
// extractToolCallsFromMessage – format-specific tests
// ---------------------------------------------------------------------------
describe("extractToolCallsFromMessage (format coverage)", () => {
    it("extracts from OpenAI format (additional_kwargs.tool_calls)", () => {
        const msg = {
            id: "ai-oai",
            type: "ai",
            content: "",
            additional_kwargs: {
                tool_calls: [
                    {
                        id: "oai-tc-1",
                        function: {
                            name: "search",
                            arguments: JSON.stringify({ query: "test" }),
                        },
                    },
                ],
            },
        } as unknown as Message;

        const calls = extractToolCallsFromMessage(msg);
        expect(calls).toHaveLength(1);
        expect(calls[0].name).toBe("search");
        expect(calls[0].args).toEqual({ query: "test" });
    });

    it("extracts from Anthropic format (content[].tool_use)", () => {
        const msg = {
            id: "ai-ant",
            type: "ai",
            content: [
                {
                    type: "tool_use",
                    id: "ant-tc-1",
                    name: "execute_code",
                    input: { code: "print(1)" },
                },
            ],
        } as unknown as Message;

        const calls = extractToolCallsFromMessage(msg);
        expect(calls).toHaveLength(1);
        expect(calls[0].name).toBe("execute_code");
        expect(calls[0].args).toEqual({ code: "print(1)" });
    });

    it("still extracts the call when JSON arguments are malformed (raw fallback)", () => {
        const rawArgs = '{"reflection": "checking approach';
        const msg = {
            id: "ai-bad-json",
            type: "ai",
            content: "",
            additional_kwargs: {
                tool_calls: [
                    {
                        id: "bad-1",
                        function: {
                            name: "think_tool",
                            // deliberately malformed JSON
                            arguments: rawArgs,
                        },
                    },
                ],
            },
        } as unknown as Message;

        const calls = extractToolCallsFromMessage(msg);
        // The call should still be extracted even with malformed args
        expect(calls).toHaveLength(1);
        expect(calls[0].name).toBe("think_tool");
        // args will be either the raw string or a partial parse — either way, truthy
        expect(calls[0].args).toBeDefined();
    });

    it("returns empty array for non-ai messages", () => {
        const humanMsg = { id: "h", type: "human", content: "hi" } as unknown as Message;
        expect(extractToolCallsFromMessage(humanMsg)).toHaveLength(0);

        const toolMsg = { id: "t", type: "tool", content: "result" } as unknown as Message;
        expect(extractToolCallsFromMessage(toolMsg)).toHaveLength(0);
    });
});

// ---------------------------------------------------------------------------
// getAllToolCalls
// ---------------------------------------------------------------------------
describe("getAllToolCalls", () => {
    it("flattens all tool calls from processed messages", () => {
        const processed: ProcessedMessage[] = [
            {
                message: {} as Message,
                toolCalls: [
                    { id: "1", name: "a", args: {}, status: "completed" },
                    { id: "2", name: "b", args: {}, status: "pending" },
                ],
            },
            {
                message: {} as Message,
                toolCalls: [
                    { id: "3", name: "c", args: {}, status: "error" },
                ],
            },
        ];

        const all = getAllToolCalls(processed);
        expect(all).toHaveLength(3);
    });
});

// ---------------------------------------------------------------------------
// getCompletedFileOperations
// ---------------------------------------------------------------------------
describe("getCompletedFileOperations", () => {
    it("filters only completed file-operation tool calls", () => {
        const toolCalls = [
            { id: "1", name: "write_file", args: {}, status: "completed" as const },
            { id: "2", name: "edit_file", args: {}, status: "pending" as const },
            { id: "3", name: "think_tool", args: {}, status: "completed" as const },
            { id: "4", name: "delete_file", args: {}, status: "completed" as const },
        ];

        const fileOps = getCompletedFileOperations(toolCalls);
        expect(fileOps).toHaveLength(2);
        expect(fileOps.map(t => t.name)).toEqual(["write_file", "delete_file"]);
    });
});
