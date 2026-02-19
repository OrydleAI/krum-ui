import { describe, expect, it } from "vitest";
import type { Message } from "@langchain/langgraph-sdk";
import {
  extractToolCallsFromMessage,
  processMessagesWithToolCalls,
} from "./tool-calls";

describe("tool-calls parsing", () => {
  it("extracts tool calls from multiple sources and deduplicates by id", () => {
    const message = {
      id: "ai-1",
      type: "ai",
      content: [
        {
          type: "tool_use",
          id: "tool-3",
          name: "write_file",
          input: { file_path: "/tmp/a.txt", content: "a" },
        },
      ],
      additional_kwargs: {
        tool_calls: [
          {
            id: "tool-1",
            function: {
              name: "task",
              arguments: JSON.stringify({
                subagent_type: "engineer",
                description: "implement feature",
              }),
            },
          },
        ],
      },
      tool_calls: [
        {
          id: "tool-1",
          name: "task",
          args: { subagent_type: "engineer" },
        },
        {
          id: "tool-2",
          name: "think_tool",
          args: { reflection: "checking approach" },
        },
      ],
    } as unknown as Message;

    const calls = extractToolCallsFromMessage(message);
    expect(calls).toHaveLength(3);
    expect(calls.map((call) => call.id).sort()).toEqual(["tool-1", "tool-2", "tool-3"]);
  });

  it("matches tool results and marks interrupted pending calls", () => {
    const messages = [
      {
        id: "h-1",
        type: "human",
        content: "do it",
      },
      {
        id: "ai-1",
        type: "ai",
        content: "",
        tool_calls: [
          { id: "tool-complete", name: "write_file", args: { file_path: "/a" } },
          { id: "tool-pending", name: "think_tool", args: { reflection: "working" } },
        ],
      },
      {
        id: "tool-msg-1",
        type: "tool",
        tool_call_id: "tool-complete",
        status: "success",
        content: "ok",
      },
    ] as unknown as Message[];

    const processed = processMessagesWithToolCalls(messages, { interrupted: true });
    const aiMessage = processed.find((message) => message.message.type === "ai");
    expect(aiMessage).toBeDefined();
    const complete = aiMessage!.toolCalls.find((call) => call.id === "tool-complete");
    const pending = aiMessage!.toolCalls.find((call) => call.id === "tool-pending");
    expect(complete?.status).toBe("completed");
    expect(complete?.result).toBe("ok");
    expect(pending?.status).toBe("interrupted");
  });

  it("merges duplicate call ids and keeps richer args", () => {
    const message = {
      id: "ai-merge",
      type: "ai",
      content: "",
      additional_kwargs: {
        tool_calls: [
          {
            id: "same-id",
            function: {
              name: "think_tool",
              arguments: "{}",
            },
          },
        ],
      },
      tool_calls: [
        {
          id: "same-id",
          name: "think_tool",
          args: { reflection: "richer reflection" },
        },
      ],
    } as unknown as Message;

    const calls = extractToolCallsFromMessage(message);
    expect(calls).toHaveLength(1);
    expect(calls[0].id).toBe("same-id");
    expect(calls[0].args).toMatchObject({ reflection: "richer reflection" });
  });

  it("ignores invalid_tool_calls that are not in any extraction source", () => {
    const message = {
      id: "ai-invalid",
      type: "ai",
      content: "",
      invalid_tool_calls: [
        {
          name: "think_tool",
          args: '{"reflection": "partial',
          error: "Malformed JSON",
        },
      ],
    } as unknown as Message;

    // invalid_tool_calls is not one of the three extraction sources
    // (tool_calls, additional_kwargs.tool_calls, content[].tool_use)
    // so malformed entries are safely ignored
    const calls = extractToolCallsFromMessage(message);
    expect(calls).toHaveLength(0);
  });

  it("does not create phantom tool call entries from unnamed tool_call chunks", () => {
    const message = {
      id: "ai-chunk",
      type: "ai",
      content: [
        {
          type: "tool_call",
          id: "chunk-1",
          // intentionally missing name/function.name
          input: { partial: true },
        },
      ],
    } as unknown as Message;

    const calls = extractToolCallsFromMessage(message);
    expect(calls).toHaveLength(0);
  });
});
