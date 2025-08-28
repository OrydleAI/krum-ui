/**
 * LangGraph SDK TypeScript Definitions
 * Type definitions for LangGraph integration with Krum AI
 */

import { BaseMessage } from '@langchain/core/messages';

// Agent Types
export type AgentRole = 'analyst' | 'pm' | 'ux-expert' | 'architect';

export interface AgentConfig {
  role: AgentRole;
  agentId: string;
  capabilities: string[];
}

// Thread Types
export interface Thread {
  thread_id: string;
  created_at?: string;
  metadata?: Record<string, any>;
  values?: Record<string, any>;
}

export interface ThreadState {
  configurable?: Record<string, any>;
  values?: Record<string, any>;
}

// Message Types  
export interface LangGraphMessage extends BaseMessage {
  id?: string;
  thread_id?: string;
  created_at?: string;
  metadata?: Record<string, any>;
}

// Stream Types
export interface StreamEvent {
  event: string;
  data: any;
  metadata?: Record<string, any>;
}

export interface StreamChunk {
  messages?: LangGraphMessage[];
  metadata?: Record<string, any>;
}

// Chat Types
export interface ChatConfig {
  agentRole: AgentRole;
  threadId?: string;
  configurable?: Record<string, any>;
}

export interface ChatOptions {
  streamMode?: 'values' | 'messages' | 'updates';
  interruptBefore?: string[];
  interruptAfter?: string[];
}

// Tool Types
export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, any>;
  result?: any;
  status?: 'pending' | 'success' | 'error';
}

// File System Types (for agent-generated files)
export interface AgentFile {
  path: string;
  content: string;
  language?: string;
  created_at?: string;
  updated_at?: string;
  agent_role?: AgentRole;
}

// Task/Todo Types (for agent-generated tasks)
export interface AgentTask {
  id: string;
  title: string;
  description?: string;
  status: 'pending' | 'in-progress' | 'completed' | 'cancelled';
  agent_role?: AgentRole;
  created_at?: string;
  updated_at?: string;
}

// Error Types
export interface LangGraphError {
  message: string;
  code?: string;
  details?: Record<string, any>;
}
