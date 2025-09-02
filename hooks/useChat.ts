import { useCallback, useMemo, useState } from "react";
import { useStream } from "@langchain/langgraph-sdk/react";
import { type Message } from "@langchain/langgraph-sdk";
import { getConfig } from "@/lib/langgraph/config";
import { v4 as uuidv4 } from "uuid";
import type { TodoItem } from "../lib/types/agent-state";
import { createClient } from "@/lib/langgraph/client";
import { useAuthContext } from "@/providers/langgraph-auth";
import { get } from "http";

type StateType = {
  messages: Message[];
  todos: TodoItem[];
  files: Record<string, string>;
};

export function useChat(
  threadId: string | null,
  setThreadId: (
    value: string | ((old: string | null) => string | null) | null,
  ) => void,
  onTodosUpdate: (todos: TodoItem[]) => void,
  onFilesUpdate: (files: Record<string, string>) => void,
) {
  const deployment = useMemo(() => getConfig(), []);
  const { session } = useAuthContext();
  const accessToken = session?.accessToken;

  // Add chat error state
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);

  const agentId = useMemo(() => {
    if (!deployment?.agentId) {
      throw new Error(`No agent ID configured in environment`);
    }
    return deployment.agentId;
  }, [deployment]);

  const handleUpdateEvent = useCallback(
    (data: { [node: string]: Partial<StateType> }) => {
      Object.entries(data).forEach(([_, nodeData]) => {
        if (nodeData?.todos) {
          onTodosUpdate(nodeData.todos);
        }
        if (nodeData?.files) {
          onFilesUpdate(nodeData.files);
        }
      });
    },
    [onTodosUpdate, onFilesUpdate],
  );

  const stream = useStream<StateType>({
    assistantId: agentId,
    client: createClient(accessToken || ""),
    reconnectOnMount: true,
    threadId: threadId ?? null,
    onUpdateEvent: handleUpdateEvent,
    onThreadId: setThreadId,
    defaultHeaders: {
      "x-auth-scheme": "langsmith",
    },
    onError: (error: any) => {
      console.error("Stream error:", error);
      
      // Enhanced error handling with more specific messages
      let errorMessage = "An error occurred while chatting";
      
      if (error?.message?.includes('401') || error?.message?.includes('authentication')) {
        errorMessage = "Authentication failed. Please check your API keys.";
      } else if (error?.message?.includes('404') || error?.message?.includes('not found')) {
        errorMessage = "LangGraph deployment not found. Please check your deployment URL.";
      } else if (error?.message?.includes('network') || error?.message?.includes('fetch')) {
        errorMessage = "Network error. Please check your connection and deployment URL.";
      } else if (error?.message) {
        errorMessage = error.message;
      }
      
      setChatError(errorMessage);
    },
  });

  const sendMessage = useCallback(
    (message: string) => {
      // Clear error when sending new message and store last message
      setChatError(null);
      setLastMessage(message);

      const humanMessage: Message = {
        id: uuidv4(),
        type: "human",
        content: message,
      };
      
      try {
        stream.submit(
          { messages: [humanMessage] },
          {
            optimisticValues(prev) {
              const prevMessages = prev.messages ?? [];
              const newMessages = [...prevMessages, humanMessage];
              return { ...prev, messages: newMessages };
            },
            config: {
              recursion_limit: 100,
            },
          },
        );
      } catch (error: any) {
        console.error("Failed to send message:", error);
        setChatError(error.message || "Failed to send message");
      }
    },
    [stream],
  );

  const stopStream = useCallback(() => {
    stream.stop();
  }, [stream]);

  return {
    messages: stream.messages,
    isLoading: stream.isLoading,
    sendMessage,
    stopStream,
    chatError,
    lastMessage,
  };
}
