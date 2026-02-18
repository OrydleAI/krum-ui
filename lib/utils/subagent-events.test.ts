import { describe, expect, it } from "vitest";
import type { Message } from "@langchain/langgraph-sdk";
import type { ProcessedMessage } from "./tool-calls";
import { buildMessageExecutionContextMap, toSubAgent } from "./subagent-events";

describe("subagent-events context mapping", () => {
  it("maps subagent messages to their parent task by node lineage", () => {
    const processedMessages: ProcessedMessage[] = [
      {
        message: {
          id: "ai-supervisor",
          type: "ai",
          content: "",
        } as unknown as Message,
        toolCalls: [
          {
            id: "task-1",
            name: "task",
            args: { subagent_type: "engineer", description: "implement feature" },
            status: "pending",
          },
        ],
      },
      {
        message: {
          id: "ai-engineer",
          type: "ai",
          content: "",
        } as unknown as Message,
        toolCalls: [
          {
            id: "tool-1",
            name: "write_file",
            args: { file_path: "/src/app.tsx", content: "hello" },
            status: "completed",
          },
        ],
      },
    ];

    const contextMap = buildMessageExecutionContextMap(processedMessages, (message) => {
      if (message.id === "ai-supervisor") {
        return { streamMetadata: { langgraph_node: "supervisor" } };
      }
      return { streamMetadata: { langgraph_node: "engineer" } };
    });

    const engineerContext = contextMap.get("ai-engineer");
    expect(engineerContext?.sourceNode).toBe("engineer");
    expect(engineerContext?.parentTaskId).toBe("task-1");
    expect(engineerContext?.parentSubagentType).toBe("engineer");
  });

  it("converts task tool calls into subagent entities", () => {
    const subagent = toSubAgent({
      id: "task-2",
      name: "task",
      args: {
        subagent_type: "architect",
        instructions: "design module",
      },
      status: "completed",
      result: "done",
    });

    expect(subagent.subAgentName).toBe("architect");
    expect(subagent.input).toBe("design module");
    expect(subagent.output).toBe("done");
    expect(subagent.status).toBe("completed");
  });

  it("falls back to the only active task when metadata is missing", () => {
    const processedMessages: ProcessedMessage[] = [
      {
        message: { id: "ai-supervisor-1", type: "ai", content: "" } as unknown as Message,
        toolCalls: [
          {
            id: "task-only",
            name: "task",
            args: { subagent_type: "engineer", description: "implement feature" },
            status: "pending",
          },
        ],
      },
      {
        message: { id: "ai-child-1", type: "ai", content: "" } as unknown as Message,
        toolCalls: [
          {
            id: "tool-child-1",
            name: "write_file",
            args: { file_path: "/src/app.tsx", content: "hello" },
            status: "pending",
          },
        ],
      },
    ];

    const contextMap = buildMessageExecutionContextMap(processedMessages);
    const childContext = contextMap.get("ai-child-1");
    expect(childContext?.parentTaskId).toBe("task-only");
    expect(childContext?.parentSubagentType).toBe("engineer");
  });

  it("stops attributing messages after a task is completed", () => {
    const processedMessages: ProcessedMessage[] = [
      {
        message: { id: "ai-supervisor-open", type: "ai", content: "" } as unknown as Message,
        toolCalls: [
          {
            id: "task-to-close",
            name: "task",
            args: { subagent_type: "architect", description: "design module" },
            status: "pending",
          },
        ],
      },
      {
        message: { id: "ai-supervisor-close", type: "ai", content: "" } as unknown as Message,
        toolCalls: [
          {
            id: "task-to-close",
            name: "task",
            args: { subagent_type: "architect", description: "design module" },
            status: "completed",
          },
        ],
      },
      {
        message: { id: "ai-after-close", type: "ai", content: "" } as unknown as Message,
        toolCalls: [
          {
            id: "tool-after-close",
            name: "edit_file",
            args: { file_path: "/src/a.ts", old_string: "x", new_string: "y" },
            status: "pending",
          },
        ],
      },
    ];

    const contextMap = buildMessageExecutionContextMap(processedMessages);
    const afterCloseContext = contextMap.get("ai-after-close");
    expect(afterCloseContext?.parentTaskId).toBeUndefined();
  });
});
