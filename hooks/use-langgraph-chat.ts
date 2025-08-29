/**
 * Enhanced useChat Hook for LangGraph Integration
 * Bridges LangGraph streaming with existing Zustand state management
 * Extracts files and todos from agent memory state following Deep Agents patterns
 */

'use client';

import { useState, useCallback, useEffect } from 'react';
import { useLangGraphClient } from '@/providers/langgraph-auth';
import { useProjectStore, useUIStore, useAgentStore } from '@/lib/stores/app-store';
import type { AgentRole, ChatConfig } from '@/lib/langgraph/types';
import type { TodoItem, AgentStateUpdate, SubAgent, ToolCall } from '@/lib/types/agent-state';

interface ChatMessage {
  id: string;
  content: string;
  sender: 'user' | 'assistant';
  timestamp: Date;
  agentType: AgentRole;
}

interface UseLangGraphChatOptions {
  agentRole: AgentRole;
  threadId?: string;
  onMessage?: (message: ChatMessage) => void;
  onError?: (error: Error) => void;
  onStreamStart?: () => void;
  onStreamEnd?: () => void;
  onFilesUpdate?: (files: Record<string, string>) => void;
  onTodosUpdate?: (todos: TodoItem[]) => void;
  onSubAgentsUpdate?: (subAgents: SubAgent[]) => void;
  onToolCallsUpdate?: (toolCalls: ToolCall[]) => void;
}

interface UseLangGraphChatReturn {
  messages: ChatMessage[];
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

export function useLangGraphChat(options: UseLangGraphChatOptions): UseLangGraphChatReturn {
  const client = useLangGraphClient();
  const { agentRole, threadId: initialThreadId, onMessage, onError, onStreamStart, onStreamEnd, onFilesUpdate, onTodosUpdate, onSubAgentsUpdate, onToolCallsUpdate } = options;

  // Local state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(initialThreadId || null);
  const [lastMessage, setLastMessage] = useState<string>('');
  const [files, setFiles] = useState<Record<string, string>>({});
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [subAgents, setSubAgents] = useState<SubAgent[]>([]);
  const [toolCalls, setToolCalls] = useState<ToolCall[]>([]);

  // Zustand store integration
  const addMessage = useProjectStore(state => state.addMessage);
  const setIsProcessing = useAgentStore(state => state.setIsProcessing);
  const setCurrentAgent = useUIStore(state => state.setCurrentAgent);

  /**
   * Handle state updates from agent following Deep Agents pattern
   * Extracts files, todos, sub-agents, and tool calls from nodeData in real-time
   */
  const handleUpdateEvent = useCallback(
    (data: AgentStateUpdate) => {
      Object.entries(data).forEach(([_, nodeData]) => {
        // Extract files from agent memory state
        if (nodeData?.files) {
          setFiles(prevFiles => {
            const newFiles = { ...prevFiles, ...nodeData.files };
            onFilesUpdate?.(newFiles);
            return newFiles;
          });
        }

        // Extract todos from agent workflows
        if (nodeData?.todos) {
          setTodos(prevTodos => {
            const newTodos = nodeData.todos || [];
            onTodosUpdate?.(newTodos);
            return newTodos;
          });
        }

        // Extract sub-agents from agent execution
        if (nodeData?.subAgents) {
          setSubAgents(prevSubAgents => {
            const newSubAgents = nodeData.subAgents || [];
            onSubAgentsUpdate?.(newSubAgents);
            return newSubAgents;
          });
        }

        // Extract tool calls from agent actions
        if (nodeData?.toolCalls) {
          setToolCalls(prevToolCalls => {
            const newToolCalls = nodeData.toolCalls || [];
            onToolCallsUpdate?.(newToolCalls);
            return newToolCalls;
          });
        }
      });
    },
    [onFilesUpdate, onTodosUpdate, onSubAgentsUpdate, onToolCallsUpdate],
  );

  // Update current agent when role changes (map ux-expert to analyst for now)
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
   * Create a new thread
   */
  const createNewThread = useCallback(async (): Promise<string | null> => {
    if (!client) {
      setError('LangGraph client not available');
      return null;
    }

    try {
      const thread = await client.createThread({
        agent_role: agentRole,
        created_from: 'krum-ai-chat',
      });
      
      const newThreadId = thread.thread_id;
      setThreadId(newThreadId);
      setMessages([]);
      setError(null);
      
      return newThreadId;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to create thread';
      setError(errorMessage);
      onError?.(err instanceof Error ? err : new Error(errorMessage));
      return null;
    }
  }, [client, agentRole, onError]);

  /**
   * Send a message and handle streaming response
   */
  const sendMessage = useCallback(async (content: string) => {
    if (!client) {
      setError('LangGraph client not available');
      return;
    }

    let currentThreadId = threadId;
    
    // Create thread if none exists
    if (!currentThreadId) {
      currentThreadId = await createNewThread();
      if (!currentThreadId) return;
    }

    setIsStreaming(true);
    setError(null);
    setLastMessage(content);
    setIsProcessing(true);
    onStreamStart?.();

    // Add user message immediately (optimistic update)
    const userMessage: ChatMessage = {
      content: content,
      sender: 'user',
      id: `user-${Date.now()}`,
      timestamp: new Date(),
      agentType: agentRole,
    };

    setMessages(prev => [...prev, userMessage]);
    addMessage({
      content: content,
      sender: 'user',
      agentType: agentRole,
    });

    try {
      const chatConfig: ChatConfig = {
        agentRole,
        threadId: currentThreadId,
        configurable: {},
      };

      let assistantMessage: ChatMessage = {
        content: '',
        sender: 'assistant',
        id: `assistant-${Date.now()}`,
        timestamp: new Date(),
        agentType: agentRole,
      };

      let isFirstChunk = true;

      // Stream the response
      for await (const chunk of client.streamChat(currentThreadId, content, chatConfig)) {
        if (chunk && typeof chunk === 'object') {
          // Handle state updates from agent memory following Deep Agents pattern
          if ('data' in chunk && chunk.data) {
            // Check if this is an agent state update
            if (typeof chunk.data === 'object' && chunk.data !== null) {
              handleUpdateEvent(chunk.data as AgentStateUpdate);
            }

            if (isFirstChunk) {
              // Add assistant message on first chunk
              setMessages(prev => [...prev, assistantMessage]);
              addMessage({
                content: '',
                sender: 'analyst', // Map to existing sender type
                agentType: agentRole,
              });
              isFirstChunk = false;
            }

            // Update assistant message content (simplified for now)
            const chunkContent = typeof chunk.data === 'string' ? chunk.data : JSON.stringify(chunk.data);
            assistantMessage = { ...assistantMessage, content: assistantMessage.content + chunkContent };
            
            setMessages(prev => 
              prev.map(msg => 
                msg.id === assistantMessage.id 
                  ? assistantMessage
                  : msg
              )
            );

            onMessage?.(assistantMessage);
          }
        }
      }

      // Final update to Zustand store
      addMessage({
        content: assistantMessage.content,
        sender: 'analyst', // Map to existing sender type
        agentType: agentRole,
      });

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to send message';
      setError(errorMessage);
      onError?.(err instanceof Error ? err : new Error(errorMessage));
    } finally {
      setIsStreaming(false);
      setIsProcessing(false);
      onStreamEnd?.();
    }
  }, [client, threadId, agentRole, createNewThread, onMessage, onError, onStreamStart, onStreamEnd, addMessage, setIsProcessing]);

  /**
   * Retry last message
   */
  const retry = useCallback(async () => {
    if (lastMessage) {
      await sendMessage(lastMessage);
    }
  }, [lastMessage, sendMessage]);

  /**
   * Clear messages and reset state
   */
  const clearMessages = useCallback(() => {
    setMessages([]);
    setError(null);
    setFiles({});
    setTodos([]);
    setSubAgents([]);
    setToolCalls([]);
  }, []);

  return {
    messages,
    isStreaming,
    error,
    threadId,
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
