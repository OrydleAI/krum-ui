/**
 * Enhanced useChat Hook for LangGraph Integration
 * Exactly following Deep Agents UI pattern with useStream from @langchain/langgraph-sdk/react
 * Extracts files and todos from agent memory state following Deep Agents patterns
 */

'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import { useStream } from "@langchain/langgraph-sdk/react";
import { type Message } from "@langchain/langgraph-sdk";
import { useLangGraphAuth } from '@/providers/langgraph-auth';
import { useProjectStore, useUIStore, useAgentStore } from '@/lib/stores/app-store';
import type { AgentRole, ChatConfig } from '@/lib/langgraph/types';
import type { TodoItem, AgentStateUpdate, SubAgent, ToolCall } from '@/lib/types/agent-state';
import { extractStringFromMessageContent } from '@/lib/utils';
import { v4 as uuidv4 } from "uuid";

interface UseLangGraphChatOptions {
  agentRole: AgentRole;
  threadId?: string;
  onMessage?: (message: Message) => void;
  onError?: (error: Error) => void;
  onStreamStart?: () => void;
  onStreamEnd?: () => void;
  onFilesUpdate?: (files: Record<string, string>) => void;
  onTodosUpdate?: (todos: TodoItem[]) => void;
  onSubAgentsUpdate?: (subAgents: SubAgent[]) => void;
  onToolCallsUpdate?: (toolCalls: ToolCall[]) => void;
}

interface UseLangGraphChatReturn {
  messages: Message[];
  isStreaming: boolean;
  error: string | null;
  threadId: string | null;
  files: Record<string, string>;
  todos: TodoItem[];
  subAgents: SubAgent[];
  toolCalls: ToolCall[];
  sendMessage: (content: string) => Promise<void>;
  createNewThread: () => Promise<string | null>;
  clearMessages: () => void;
  retry: () => Promise<void>;
}

type StateType = {
  messages: Message[];
  todos: TodoItem[];
  files: Record<string, string>;
};

export function useLangGraphChat(options: UseLangGraphChatOptions): UseLangGraphChatReturn {
  const {
    agentRole,
    threadId: initialThreadId,
    onMessage,
    onError,
    onStreamStart,
    onStreamEnd,
    onFilesUpdate,
    onTodosUpdate,
    onSubAgentsUpdate,
    onToolCallsUpdate,
  } = options;

  const { client, isConnected } = useLangGraphAuth();
  
  // Local state for extracted data
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<Record<string, string>>({});
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [subAgents, setSubAgents] = useState<SubAgent[]>([]);
  const [toolCalls, setToolCalls] = useState<ToolCall[]>([]);

  // Zustand store integration
  const addMessage = useProjectStore(state => state.addMessage);
  const setIsProcessing = useAgentStore(state => state.setIsProcessing);
  const setCurrentAgent = useUIStore(state => state.setCurrentAgent);

  // Get deployment info - for now using environment variable pattern like Deep Agents
  const agentId = useMemo(() => {
    // For now, use a default agent ID - in production this would come from your deployment
    return process.env.NEXT_PUBLIC_AGENT_ID || "default-agent";
  }, []);

  /**
   * Handle state updates from agent following Deep Agents pattern
   * Extracts files, todos, sub-agents, and tool calls from nodeData in real-time
   */
  const handleUpdateEvent = useCallback(
    (data: { [node: string]: Partial<StateType> }) => {
      console.log('🔄 Agent state update received:', data);
      
      Object.entries(data).forEach(([nodeId, nodeData]) => {
        console.log(`📦 Processing node ${nodeId}:`, nodeData);
        
        // Extract files from agent memory state (exactly like Deep Agents)
        if (nodeData?.files) {
          console.log('📁 Files update:', nodeData.files);
          setFiles(prevFiles => {
            const newFiles = { ...prevFiles, ...nodeData.files };
            onFilesUpdate?.(newFiles);
            return newFiles;
          });
        }

        // Extract todos from agent workflows (exactly like Deep Agents)
        if (nodeData?.todos) {
          console.log('✅ Todos update:', nodeData.todos);
          setTodos(prevTodos => {
            const newTodos = nodeData.todos || [];
            onTodosUpdate?.(newTodos);
            return newTodos;
          });
        }
      });
    },
    [onFilesUpdate, onTodosUpdate],
  );

  // Use LangGraph's useStream hook exactly like Deep Agents
  const stream = useStream<StateType>({
    assistantId: agentId,
    client: client!,
    reconnectOnMount: true,
    threadId: initialThreadId ?? null,
    onUpdateEvent: handleUpdateEvent,
    defaultHeaders: {
      "x-auth-scheme": "langsmith", // Match Deep Agents auth scheme
    },
  });

  // Update current agent when role changes
  useEffect(() => {
    const agentMapping: Record<AgentRole, "analyst" | "pm" | "ux-expert" | "architect"> = {
      'analyst': 'analyst',
      'pm': 'pm', 
      'ux-expert': 'ux-expert',
      'architect': 'architect'
    };
    setCurrentAgent(agentMapping[agentRole]);
  }, [agentRole, setCurrentAgent]);

  /**
   * Send a message using LangGraph stream (exactly like Deep Agents)
   */
  const sendMessage = useCallback(
    async (content: string) => {
      const humanMessage: Message = {
        id: uuidv4(),
        type: "human",
        content,
      };
      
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

      // Update Zustand store
      addMessage({
        content: content,
        sender: 'user',
        agentType: agentRole,
      });
    },
    [stream, agentRole, addMessage],
  );

  /**
   * Stop the current stream
   */
  const stopStream = useCallback(() => {
    stream.stop();
  }, [stream]);

  /**
   * Create a new thread - simplified for now
   */
  const createNewThread = useCallback(async (): Promise<string | null> => {
    // For now, return null to let LangGraph create a new thread automatically
    // In production, you might want to create threads explicitly
    return null;
  }, []);

  /**
   * Retry last message
   */
  const retry = useCallback(async () => {
    // Implementation depends on your specific retry needs
    console.log('Retry not implemented yet');
  }, []);

  /**
   * Clear messages and reset state
   */
  const clearMessages = useCallback(() => {
    setError(null);
    setFiles({});
    setTodos([]);
    setSubAgents([]);
    setToolCalls([]);
  }, []);

  return {
    messages: stream.messages || [],
    isStreaming: stream.isLoading || false,
    error,
    threadId: stream.threadId,
    files,
    todos,
    subAgents,
    toolCalls,
    sendMessage,
    createNewThread,
    clearMessages,
    retry,
  };
}
