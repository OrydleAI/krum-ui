import { useCallback, useMemo, useState, useEffect } from "react";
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
  // TODO: Implement proper LangGraph API token management
  // For now, use environment variable or session-based authentication
  const accessToken = process.env.NEXT_PUBLIC_LANGGRAPH_API_KEY || "demo-token";

  // Add chat error state and retry mechanism
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [shouldRetry, setShouldRetry] = useState(false);

  const agentId = useMemo(() => {
    if (!deployment?.agentId) {
      throw new Error(`No agent ID configured in environment`);
    }
    return deployment.agentId;
  }, [deployment]);

  // Add retry effect
  useEffect(() => {
    if (shouldRetry && retryCount < 3) {
      const retryDelay = Math.min(1000 * Math.pow(2, retryCount), 5000); // Exponential backoff, max 5s
      const timer = setTimeout(() => {
        console.log(`Retrying connection attempt ${retryCount + 1}/3`);
        setRetryCount(prev => prev + 1);
        setShouldRetry(false);
        setChatError(null);
      }, retryDelay);

      return () => clearTimeout(timer);
    }
  }, [shouldRetry, retryCount]);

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
      
      // Auto-retry for network/connection errors
      if (retryCount < 3 && (
        error?.message?.includes('network') ||
        error?.message?.includes('fetch') ||
        error?.message?.includes('connection') ||
        error?.code === 'NETWORK_ERROR'
      )) {
        setShouldRetry(true);
      }
    },
  });

  // Force stream re-initialization when retrying
  const streamKey = `${threadId}-${retryCount}`;
  
  // Reset retry count on successful connection (when no error and not loading)
  useEffect(() => {
    if (!chatError && !stream.isLoading && retryCount > 0) {
      setRetryCount(0);
    }
  }, [chatError, stream.isLoading, retryCount]);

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

  const retryConnection = useCallback(() => {
    console.log("Manual retry connection triggered");
    setChatError(null);
    setRetryCount(0);
    setShouldRetry(true);
  }, []);

  return {
    messages: stream.messages,
    isLoading: stream.isLoading,
    sendMessage,
    stopStream,
    chatError,
    lastMessage,
    retryConnection,
    isRetrying: shouldRetry,
  };
}
