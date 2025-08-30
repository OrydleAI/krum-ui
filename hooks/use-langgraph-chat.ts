/**
 * Enhanced useChat Hook for LangGraph Integration
 * Bridges LangGraph streaming with existing Zustand state management
 * Extracts files and todos from agent memory state following Deep Agents patterns
 */

'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import { useStream } from "@langchain/langgraph-sdk/react";
import { type Message } from "@langchain/langgraph-sdk";
import { useLangGraphClient } from '@/providers/langgraph-auth';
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

export function useLangGraphChat(options: UseLangGraphChatOptions): UseLangGraphChatReturn {
  const client = useLangGraphClient();
  const { agentRole, threadId: initialThreadId, onMessage, onError, onStreamStart, onStreamEnd, onFilesUpdate, onTodosUpdate, onSubAgentsUpdate, onToolCallsUpdate } = options;

  // Local state
  const [messages, setMessages] = useState<Message[]>([]);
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
   * Create a human message (user message)
   */
  const createHumanMessage = useCallback((content: string): Message => {
    return {
      id: `human-${Date.now()}`,
      type: 'human',
      content,
    };
  }, []);

  /**
   * Create an AI message (assistant message)
   */
  const createAIMessage = useCallback((content: string = ''): Message => {
    return {
      id: `ai-${Date.now()}`,
      type: 'ai', 
      content,
    };
  }, []);

  /**
   * Handle state updates from agent following Deep Agents pattern
   * Extracts files, todos, sub-agents, and tool calls from nodeData in real-time
   */
  const handleUpdateEvent = useCallback(
    (data: AgentStateUpdate) => {
      console.log('🔄 Agent state update received:', data);
      
      Object.entries(data).forEach(([nodeId, nodeData]) => {
        console.log(`📦 Processing node ${nodeId}:`, nodeData);
        
        // Extract files from agent memory state
        if (nodeData?.files) {
          console.log('📁 Files update:', nodeData.files);
          setFiles(prevFiles => {
            const newFiles = { ...prevFiles, ...nodeData.files };
            onFilesUpdate?.(newFiles);
            return newFiles;
          });
        }

        // Extract todos from agent workflows
        if (nodeData?.todos || nodeData?.todo_list || nodeData?.todoList) {
          const todoData = nodeData.todos || nodeData.todo_list || nodeData.todoList;
          console.log('✅ Todos update:', todoData);
          setTodos(prevTodos => {
            const newTodos = Array.isArray(todoData) ? todoData : [];
            onTodosUpdate?.(newTodos);
            return newTodos;
          });
        }

        // Also check for todo updates in different formats (following Deep Agents pattern)
        if (nodeData?.memory && nodeData.memory.todos) {
          console.log('✅ Memory todos update:', nodeData.memory.todos);
          setTodos(prevTodos => {
            const newTodos = nodeData.memory.todos || [];
            onTodosUpdate?.(newTodos);
            return newTodos;
          });
        }

        // Extract sub-agents from agent execution
        if (nodeData?.subAgents || nodeData?.sub_agents) {
          const subAgentData = nodeData.subAgents || nodeData.sub_agents;
          console.log('🤖 Sub-agents update:', subAgentData);
          setSubAgents(prevSubAgents => {
            const newSubAgents = subAgentData || [];
            onSubAgentsUpdate?.(newSubAgents);
            return newSubAgents;
          });
        }

        // Extract tool calls from agent actions
        if (nodeData?.toolCalls || nodeData?.tool_calls) {
          const toolCallData = nodeData.toolCalls || nodeData.tool_calls;
          console.log('🛠️ Tool calls update:', toolCallData);
          setToolCalls(prevToolCalls => {
            const newToolCalls = toolCallData || [];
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
    const userMessage = createHumanMessage(content);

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

      let assistantMessage = createAIMessage();
      let isFirstChunk = true;

      // Stream the response
      for await (const chunk of client.streamChat(currentThreadId, content, chatConfig)) {
        console.log('📡 Raw stream chunk received:', {
          chunkType: typeof chunk,
          isArray: Array.isArray(chunk),
          chunkPreview: JSON.stringify(chunk).substring(0, 200) + '...',
        });

        if (chunk && typeof chunk === 'object') {
          // Handle LangGraph stream chunks - can be [messageChunk, metadata] tuples or direct chunks
          let messageContent = '';
          
          // Handle different chunk formats from LangGraph
          if (Array.isArray(chunk) && chunk.length >= 2) {
            console.log('📡 Processing tuple format chunk');
            // [messageChunk, metadata] tuple format for messages stream mode
            const [messageChunk, metadata] = chunk;
            if (messageChunk && typeof messageChunk === 'object' && 'content' in messageChunk && typeof messageChunk.content === 'string') {
              messageContent = messageChunk.content;
            }
          } else if ('data' in chunk && chunk.data) {
            // Handle state updates from agent memory following Deep Agents pattern
            if (typeof chunk.data === 'object' && chunk.data !== null) {
              handleUpdateEvent(chunk.data as AgentStateUpdate);
            }

            // Extract message content from different chunk.data formats
            if ('messages' in chunk.data && Array.isArray(chunk.data.messages)) {
              // Extract content from messages array
              for (const message of chunk.data.messages) {
                if (message && typeof message === 'object' && 'content' in message && typeof message.content === 'string') {
                  messageContent += message.content;
                }
              }
            } else if ('content' in chunk.data && typeof chunk.data.content === 'string') {
              // Direct content field
              messageContent = chunk.data.content;
            } else if (Array.isArray(chunk.data)) {
              // Handle direct array of messages
              for (const message of chunk.data) {
                if (message && typeof message === 'object' && 'content' in message && typeof message.content === 'string') {
                  messageContent += message.content;
                }
              }
            } else if (typeof chunk.data === 'string') {
              messageContent = chunk.data;
            }
          } else if ('content' in chunk && typeof chunk.content === 'string') {
            // Direct message chunk with content
            messageContent = chunk.content;
          }

          // Update assistant message if we have content
          if (messageContent && isFirstChunk) {
            // Add assistant message on first chunk with content
            setMessages(prev => [...prev, assistantMessage]);
            addMessage({
              content: '',
              sender: 'analyst', // Map to existing sender type
              agentType: agentRole,
            });
            isFirstChunk = false;
          }

          if (messageContent) {
            assistantMessage = { ...assistantMessage, content: (assistantMessage.content || '') + messageContent };
            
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
        content: extractStringFromMessageContent(assistantMessage),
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
    messages: useMemo(() => {
      console.log('🎯 useLangGraphChat returning messages:', {
        count: messages.length,
        messageTypes: messages.map(m => m.type),
        messageIds: messages.map(m => m.id),
        messageContentPreviews: messages.map(m => ({
          id: m.id,
          type: m.type,
          contentType: typeof m.content,
          contentPreview: typeof m.content === 'string' 
            ? m.content.substring(0, 100) + '...'
            : Array.isArray(m.content) 
              ? `Array[${m.content.length}]: ${JSON.stringify(m.content).substring(0, 100)}...`
              : m.content
        }))
      });
      return messages;
    }, [messages]),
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
