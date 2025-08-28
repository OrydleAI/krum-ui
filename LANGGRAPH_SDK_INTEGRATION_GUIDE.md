# LangGraph SDK Integration Guide

A complete guide for integrating LangGraph SDK into React applications, providing seamless streaming, state management, and multi-agent orchestration capabilities.

## 📋 Table of Contents

- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Core Concepts](#core-concepts)
- [Basic Integration](#basic-integration)
- [Advanced Features](#advanced-features)
- [API Reference](#api-reference)
- [TypeScript Support](#typescript-support)
- [Best Practices](#best-practices)
- [Troubleshooting](#troubleshooting)

## 🚀 Prerequisites

Before integrating LangGraph SDK, ensure you have:

- **LangGraph Platform** - Set up and configured
- **LangGraph Server** - Running and accessible
- **React 18+** - For React hooks support
- **TypeScript** (optional but recommended) - For type safety

## 📦 Installation

Install the required packages:

```bash
npm install @langchain/langgraph-sdk @langchain/core
```

For additional functionality:
```bash
npm install uuid nuqs react-markdown react-syntax-highlighter
```

## 🎯 Core Concepts

### useStream Hook

The `useStream()` React hook is the cornerstone of LangGraph SDK integration, providing:

- **Messages streaming**: Handle real-time message chunks
- **Automatic state management**: Messages, interrupts, loading states, and errors
- **Conversation branching**: Create alternate conversation paths
- **UI-agnostic design**: Bring your own components and styling

### Key Features

1. **Real-time Streaming**: Stream message chunks to form complete messages
2. **Thread Management**: Persistent conversation handling
3. **Interrupt Support**: Handle agent interrupts and user confirmations
4. **Optimistic Updates**: Immediate UI feedback before server confirmation
5. **Branching**: Create alternate conversation paths from any point
6. **State Recovery**: Resume conversations after page refresh

## 🔧 Basic Integration

### Simple Chat Implementation

```typescript
"use client";

import { useStream } from "@langchain/langgraph-sdk/react";
import type { Message } from "@langchain/langgraph-sdk";

export default function ChatApp() {
  const thread = useStream<{ messages: Message[] }>({
    apiUrl: "http://localhost:2024",
    assistantId: "agent",
    messagesKey: "messages",
  });

  return (
    <div>
      <div>
        {thread.messages.map((message) => (
          <div key={message.id}>{message.content as string}</div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();

          const form = e.target as HTMLFormElement;
          const message = new FormData(form).get("message") as string;

          form.reset();
          thread.submit({ messages: [{ type: "human", content: message }] });
        }}
      >
        <input type="text" name="message" />

        {thread.isLoading ? (
          <button key="stop" type="button" onClick={() => thread.stop()}>
            Stop
          </button>
        ) : (
          <button key="submit" type="submit">
            Send
          </button>
        )}
      </form>
    </div>
  );
}
```

### Client Configuration

For more complex setups, configure the LangGraph client separately:

```typescript
// lib/client.ts
import { Client } from "@langchain/langgraph-sdk";

export function createClient(accessToken: string) {
  return new Client({
    apiUrl: process.env.NEXT_PUBLIC_LANGGRAPH_API_URL || "http://localhost:2024",
    apiKey: accessToken,
    defaultHeaders: {
      "x-auth-scheme": "langsmith",
    },
  });
}

// Usage in components
import { useStream } from "@langchain/langgraph-sdk/react";
import { createClient } from "./lib/client";

const thread = useStream({
  client: createClient(accessToken),
  assistantId: "agent",
  messagesKey: "messages",
});
```

## 🎛️ Advanced Features

### 1. Loading States and Control

```typescript
export default function ChatWithControls() {
  const { isLoading, stop, messages } = useStream<{ messages: Message[] }>({
    apiUrl: "http://localhost:2024",
    assistantId: "agent",
    messagesKey: "messages",
  });

  return (
    <div>
      {isLoading && (
        <div className="loading-indicator">
          <span>Agent is thinking...</span>
          <button type="button" onClick={stop}>
            Stop Generation
          </button>
        </div>
      )}
      
      <div className="messages">
        {messages.map((message) => (
          <div key={message.id} className={`message ${message.type}`}>
            {message.content as string}
          </div>
        ))}
      </div>
    </div>
  );
}
```

### 2. Thread Management and Persistence

```typescript
import { useState, useCallback } from "react";
import { useStream } from "@langchain/langgraph-sdk/react";

export default function ThreadManager() {
  const [threadId, setThreadId] = useState<string | null>(null);

  const thread = useStream({
    apiUrl: "http://localhost:2024",
    assistantId: "agent",
    threadId: threadId,
    onThreadId: setThreadId,
    reconnectOnMount: true, // Resume after page refresh
    messagesKey: "messages",
  });

  const createNewThread = useCallback(() => {
    setThreadId(null);
  }, []);

  return (
    <div>
      <header>
        <h1>Chat Thread: {threadId ? threadId.slice(0, 8) : 'New'}</h1>
        <button onClick={createNewThread}>New Thread</button>
      </header>
      
      {/* Chat interface */}
      <div>
        {thread.messages.map((message) => (
          <div key={message.id}>{message.content as string}</div>
        ))}
      </div>
    </div>
  );
}
```

### 3. Stream Recovery After Page Refresh

```typescript
import { useCallback, useState, useEffect, useRef } from "react";

function useSearchParam(key: string) {
  const [value, setValue] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get(key) ?? null;
  });

  const update = useCallback(
    (value: string | null) => {
      setValue(value);
      const url = new URL(window.location.href);
      if (value == null) {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, value);
      }
      window.history.pushState({}, "", url.toString());
    },
    [key]
  );

  return [value, update] as const;
}

export default function ResumableChat() {
  const [threadId, onThreadId] = useSearchParam("threadId");
  
  const thread = useStream({
    apiUrl: "http://localhost:2024",
    assistantId: "agent",
    threadId,
    onThreadId,
    onCreated: (run) => {
      window.sessionStorage.setItem(`resume:${run.thread_id}`, run.run_id);
    },
    onFinish: (_, run) => {
      window.sessionStorage.removeItem(`resume:${run?.thread_id}`);
    },
    messagesKey: "messages",
  });

  // Resume stream after page refresh
  const joinedThreadId = useRef<string | null>(null);
  useEffect(() => {
    if (!threadId) return;

    const resume = window.sessionStorage.getItem(`resume:${threadId}`);
    if (resume && joinedThreadId.current !== threadId) {
      thread.joinStream(resume);
      joinedThreadId.current = threadId;
    }
  }, [threadId, thread]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.target as HTMLFormElement;
        const message = new FormData(form).get("message") as string;
        thread.submit(
          { messages: [{ type: "human", content: message }] },
          { streamResumable: true }
        );
      }}
    >
      {/* Chat interface */}
    </form>
  );
}
```

### 4. Handling Interrupts

```typescript
export default function InterruptHandling() {
  const thread = useStream<
    { messages: Message[] },
    { InterruptType: string }
  >({
    apiUrl: "http://localhost:2024",
    assistantId: "agent",
    messagesKey: "messages",
  });

  if (thread.interrupt) {
    return (
      <div className="interrupt-dialog">
        <h3>Agent Requires Confirmation</h3>
        <p>Interrupted: {thread.interrupt.value}</p>
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              thread.submit(undefined, { command: { resume: true } });
            }}
          >
            Continue
          </button>
          <button
            type="button"
            onClick={() => {
              thread.submit(undefined, { command: { cancel: true } });
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {thread.messages.map((message) => (
        <div key={message.id}>{message.content as string}</div>
      ))}
    </div>
  );
}
```

### 5. Conversation Branching

```typescript
"use client";

import type { Message } from "@langchain/langgraph-sdk";
import { useStream } from "@langchain/langgraph-sdk/react";
import { useState } from "react";

function BranchSwitcher({
  branch,
  branchOptions,
  onSelect,
}: {
  branch: string | undefined;
  branchOptions: string[] | undefined;
  onSelect: (branch: string) => void;
}) {
  if (!branchOptions || !branch) return null;
  const index = branchOptions.indexOf(branch);

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => {
          const prevBranch = branchOptions[index - 1];
          if (!prevBranch) return;
          onSelect(prevBranch);
        }}
        disabled={index === 0}
      >
        ← Previous
      </button>
      <span>
        {index + 1} / {branchOptions.length}
      </span>
      <button
        type="button"
        onClick={() => {
          const nextBranch = branchOptions[index + 1];
          if (!nextBranch) return;
          onSelect(nextBranch);
        }}
        disabled={index === branchOptions.length - 1}
      >
        Next →
      </button>
    </div>
  );
}

function EditMessage({
  message,
  onEdit,
}: {
  message: Message;
  onEdit: (message: Message) => void;
}) {
  const [editing, setEditing] = useState(false);

  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)}>
        Edit
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.target as HTMLFormElement;
        const content = new FormData(form).get("content") as string;

        form.reset();
        onEdit({ type: "human", content });
        setEditing(false);
      }}
    >
      <input name="content" defaultValue={message.content as string} />
      <button type="submit">Save</button>
      <button type="button" onClick={() => setEditing(false)}>Cancel</button>
    </form>
  );
}

export default function BranchingChat() {
  const thread = useStream({
    apiUrl: "http://localhost:2024",
    assistantId: "agent",
    messagesKey: "messages",
  });

  return (
    <div>
      <div className="messages">
        {thread.messages.map((message) => {
          const meta = thread.getMessagesMetadata(message);
          const parentCheckpoint = meta?.firstSeenState?.parent_checkpoint;

          return (
            <div key={message.id} className="message-container">
              <div className={`message ${message.type}`}>
                {message.content as string}
              </div>

              <div className="message-actions">
                {message.type === "human" && (
                  <EditMessage
                    message={message}
                    onEdit={(message) =>
                      thread.submit(
                        { messages: [message] },
                        { checkpoint: parentCheckpoint }
                      )
                    }
                  />
                )}

                {message.type === "ai" && (
                  <button
                    type="button"
                    onClick={() =>
                      thread.submit(undefined, { checkpoint: parentCheckpoint })
                    }
                  >
                    🔄 Regenerate
                  </button>
                )}

                <BranchSwitcher
                  branch={meta?.branch}
                  branchOptions={meta?.branchOptions}
                  onSelect={(branch) => thread.setBranch(branch)}
                />
              </div>
            </div>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.target as HTMLFormElement;
          const message = new FormData(form).get("message") as string;
          form.reset();
          thread.submit({ messages: [{ type: "human", content: message }] });
        }}
      >
        <input type="text" name="message" placeholder="Type your message..." />
        {thread.isLoading ? (
          <button key="stop" type="button" onClick={() => thread.stop()}>
            Stop
          </button>
        ) : (
          <button key="submit" type="submit">
            Send
          </button>
        )}
      </form>
    </div>
  );
}
```

### 6. Optimistic Updates

```typescript
export default function OptimisticChat() {
  const stream = useStream({
    apiUrl: "http://localhost:2024",
    assistantId: "agent",
    messagesKey: "messages",
  });

  const handleSubmit = (text: string) => {
    const newMessage = { 
      id: crypto.randomUUID(),
      type: "human" as const, 
      content: text 
    };

    stream.submit(
      { messages: [newMessage] },
      {
        optimisticValues(prev) {
          const prevMessages = prev.messages ?? [];
          const newMessages = [...prevMessages, newMessage];
          return { ...prev, messages: newMessages };
        },
      }
    );
  };

  return (
    <div>
      {stream.messages.map((message) => (
        <div key={message.id} className={`message ${message.type}`}>
          {message.content as string}
        </div>
      ))}
    </div>
  );
}
```

### 7. Cached Thread Display

```typescript
import { useStream } from "@langchain/langgraph-sdk/react";

interface CachedThreadProps {
  threadId: string;
  cachedThreadData: {
    values: {
      messages: Message[];
      [key: string]: unknown;
    };
  } | null;
}

const CachedThreadExample = ({ threadId, cachedThreadData }: CachedThreadProps) => {
  const stream = useStream({
    apiUrl: "http://localhost:2024",
    assistantId: "agent",
    threadId,
    // Show cached data immediately while history loads
    initialValues: cachedThreadData?.values,
    messagesKey: "messages",
  });

  return (
    <div>
      {stream.messages.length === 0 && !stream.isLoading && (
        <div className="empty-state">No messages yet</div>
      )}
      
      {stream.messages.map((message) => (
        <div key={message.id} className={`message ${message.type}`}>
          {message.content as string}
        </div>
      ))}
      
      {stream.isLoading && (
        <div className="loading">Loading messages...</div>
      )}
    </div>
  );
};
```

### 8. Optimistic Thread Creation

```typescript
import { useState } from "react";
import { useStream } from "@langchain/langgraph-sdk/react";

const OptimisticThreadExample = () => {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [optimisticThreadId] = useState(() => crypto.randomUUID());

  const stream = useStream({
    apiUrl: "http://localhost:2024",
    assistantId: "agent",
    threadId,
    onThreadId: setThreadId, // Updated after thread creation
    messagesKey: "messages",
  });

  const handleSubmit = (text: string) => {
    // Soft navigation without waiting for thread creation
    window.history.pushState({}, "", `/threads/${optimisticThreadId}`);

    // Submit message to create thread with predetermined ID
    stream.submit(
      { messages: [{ type: "human", content: text }] },
      { threadId: optimisticThreadId }
    );
  };

  return (
    <div>
      <p>Thread ID: {threadId ?? optimisticThreadId}</p>
      {/* Rest of component */}
    </div>
  );
};
```

## 🔗 API Reference

### Core Classes and Interfaces

Based on the [official LangGraph SDK reference](https://langchain-ai.github.io/langgraphjs/reference/modules/sdk.html):

#### Client

```typescript
import { Client } from "@langchain/langgraph-sdk";

const client = new Client({
  apiUrl: string;
  apiKey?: string;
  defaultHeaders?: Record<string, string>;
});
```

#### Key Interfaces

- **Assistant**: Agent configuration and metadata
- **Thread**: Conversation thread information
- **Run**: Execution run details
- **Message**: Chat message structure
- **Checkpoint**: State checkpoint for branching
- **Interrupt**: Interrupt information for user interaction

#### Message Types

```typescript
type Message = 
  | AIMessage      // AI-generated messages
  | HumanMessage   // User messages
  | SystemMessage  // System instructions
  | ToolMessage    // Tool execution results
  | FunctionMessage; // Function call messages
```

#### Stream Events

```typescript
type StreamEvent = 
  | MessagesStreamEvent     // Message chunks
  | UpdatesStreamEvent      // State updates
  | ValuesStreamEvent       // Complete state values
  | MetadataStreamEvent     // Run metadata
  | ErrorStreamEvent        // Error information
  | CustomStreamEvent;      // Custom events
```

### useStream Hook API

```typescript
const stream = useStream<State, Options>({
  // Required
  apiUrl: string;
  assistantId: string;

  // Optional
  client?: Client;
  threadId?: string | null;
  messagesKey?: string;
  
  // State Management
  initialValues?: Partial<State>;
  reconnectOnMount?: boolean | (() => Storage);
  
  // Event Handlers
  onThreadId?: (threadId: string | null) => void;
  onCreated?: (run: Run) => void;
  onFinish?: (state: State, run?: Run) => void;
  onError?: (error: Error) => void;
  onUpdateEvent?: (data: Partial<State>) => void;
  onCustomEvent?: (event: CustomEvent) => void;
  onMetadataEvent?: (metadata: Metadata) => void;
});
```

### Stream Object Properties

```typescript
interface StreamObject<State> {
  // State
  messages: Message[];
  isLoading: boolean;
  interrupt?: Interrupt;
  experimental_branchTree?: BranchTree;

  // Methods
  submit: (input: Partial<State>, options?: SubmitOptions) => void;
  stop: () => void;
  joinStream: (runId: string) => void;
  setBranch: (branchId: string) => void;
  getMessagesMetadata: (message: Message) => MessageMetadata | undefined;
}
```

## 📝 TypeScript Support

### Type Definitions

```typescript
// Define your application state
type ChatState = {
  messages: Message[];
  context?: Record<string, unknown>;
  files?: Record<string, string>;
  todos?: TodoItem[];
};

// Define type parameters for advanced usage
type StreamOptions = {
  UpdateType: {
    messages: Message[] | Message;
    context?: Record<string, unknown>;
  };
  InterruptType: string;
  CustomEventType: {
    type: "progress" | "debug" | "file_created";
    payload: unknown;
  };
  ConfigurableType: {
    model: string;
    temperature: number;
  };
};

// Use with the hook
const thread = useStream<ChatState, StreamOptions>({
  apiUrl: "http://localhost:2024",
  assistantId: "agent",
  messagesKey: "messages",
});
```

### LangGraph.js Integration

If using LangGraph.js, reuse annotation types:

```typescript
import {
  Annotation,
  MessagesAnnotation,
  type StateType,
  type UpdateType,
} from "@langchain/langgraph/web";

const AgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  context: Annotation<string>(),
  files: Annotation<Record<string, string>>(),
});

const thread = useStream<
  StateType<typeof AgentState.spec>,
  { UpdateType: UpdateType<typeof AgentState.spec> }
>({
  apiUrl: "http://localhost:2024",
  assistantId: "agent",
  messagesKey: "messages",
});
```

## 🏆 Best Practices

### 1. Error Handling

```typescript
const stream = useStream({
  apiUrl: "http://localhost:2024",
  assistantId: "agent",
  messagesKey: "messages",
  onError: (error) => {
    console.error("Stream error:", error);
    // Show user-friendly error message
    toast.error("Failed to connect to agent");
  },
});
```

### 2. Performance Optimization

```typescript
// Memoize expensive operations
const processedMessages = useMemo(() => {
  return stream.messages.map(message => ({
    ...message,
    formattedContent: formatMessage(message.content)
  }));
}, [stream.messages]);

// Debounce user input
const debouncedSubmit = useMemo(
  () => debounce((text: string) => {
    stream.submit({ messages: [{ type: "human", content: text }] });
  }, 300),
  [stream]
);
```

### 3. State Persistence

```typescript
// Save important state to localStorage
useEffect(() => {
  if (threadId && stream.messages.length > 0) {
    localStorage.setItem(`thread_${threadId}`, JSON.stringify({
      messages: stream.messages,
      timestamp: Date.now()
    }));
  }
}, [threadId, stream.messages]);
```

### 4. Cleanup

```typescript
useEffect(() => {
  return () => {
    // Clean up active streams on unmount
    stream.stop();
  };
}, [stream]);
```

## 🐛 Troubleshooting

### Common Issues

1. **Stream Not Connecting**
   ```typescript
   // Check API URL and credentials
   const stream = useStream({
     apiUrl: process.env.NEXT_PUBLIC_LANGGRAPH_API_URL,
     assistantId: "agent",
     onError: (error) => console.error("Connection error:", error),
   });
   ```

2. **Messages Not Updating**
   ```typescript
   // Ensure messagesKey matches your state structure
   const stream = useStream<{ chat_messages: Message[] }>({
     messagesKey: "chat_messages", // Must match state key
   });
   ```

3. **Thread Not Resuming**
   ```typescript
   // Check session storage and reconnection settings
   const stream = useStream({
     reconnectOnMount: true,
     onCreated: (run) => {
       console.log("Run created:", run.run_id);
       sessionStorage.setItem(`resume:${run.thread_id}`, run.run_id);
     },
   });
   ```

### Debugging

```typescript
const stream = useStream({
  apiUrl: "http://localhost:2024",
  assistantId: "agent",
  messagesKey: "messages",
  
  // Add comprehensive logging
  onCreated: (run) => console.log("🚀 Run created:", run),
  onFinish: (state, run) => console.log("✅ Run finished:", { state, run }),
  onError: (error) => console.error("❌ Stream error:", error),
  onUpdateEvent: (data) => console.log("📡 Update:", data),
  onCustomEvent: (event) => console.log("🎯 Custom event:", event),
  onMetadataEvent: (metadata) => console.log("📋 Metadata:", metadata),
});
```

## 📚 Additional Resources

- **Official Documentation**: [LangGraph SDK Reference](https://langchain-ai.github.io/langgraphjs/reference/modules/sdk.html)
- **React Integration**: [LangGraph React Guide](https://langchain-ai.github.io/langgraphjs/reference/modules/sdk_react.html)
- **Core Concepts**: [LangChain Core](https://langchain-ai.github.io/langgraphjs/reference/modules/langgraph.html)
- **Authentication**: [SDK Auth Module](https://langchain-ai.github.io/langgraphjs/reference/modules/sdk_auth.html)
- **Checkpoints**: [Checkpoint Management](https://langchain-ai.github.io/langgraphjs/reference/modules/checkpoint.html)

## 🎯 Next Steps

1. **Start Simple**: Begin with basic chat implementation
2. **Add Thread Management**: Implement conversation persistence
3. **Handle Interrupts**: Add user confirmation flows
4. **Implement Branching**: Enable conversation editing and regeneration
5. **Optimize Performance**: Add memoization and proper cleanup
6. **Add Error Handling**: Implement comprehensive error management
7. **Scale Up**: Integrate with your existing state management solution

This guide provides everything needed to successfully integrate LangGraph SDK into your React applications, from basic setup to advanced features like branching and optimistic updates.
