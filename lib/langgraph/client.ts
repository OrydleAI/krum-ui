/**
 * LangGraph SDK Client Factory
 * Centralized client configuration and initialization
 */

import { Client } from '@langchain/langgraph-sdk';
import { langGraphConfig, validateConfig, type AgentRole } from './config';
import type { ChatConfig, ThreadState, LangGraphError } from './types';

/**
 * LangGraph Client wrapper class
 */
export class LangGraphClient {
  private client: Client;
  private isInitialized = false;

  constructor() {
    // Validate configuration on instantiation
    if (!validateConfig()) {
      console.warn('LangGraph configuration validation failed');
    }

    this.client = new Client({
      apiUrl: langGraphConfig.apiUrl,
      // No API key needed for Deep Agents pattern
    });
  }

  /**
   * Initialize client connection
   */
  async initialize(): Promise<void> {
    try {
      // Test connection by listing assistants
      await this.client.assistants.search();
      this.isInitialized = true;
      console.log('LangGraph client initialized successfully');
    } catch (error) {
      console.error('Failed to initialize LangGraph client:', error);
      throw new Error('LangGraph client initialization failed');
    }
  }

  /**
   * Get agent ID for a specific role
   */
  getAgentId(role: AgentRole): string {
    return langGraphConfig.agentRoles[role];
  }

  /**
   * Create a new thread
   */
  async createThread(metadata?: Record<string, any>) {
    try {
      const thread = await this.client.threads.create({
        metadata: {
          ...metadata,
          created_by: 'krum-ai',
          timestamp: new Date().toISOString(),
        },
      });
      return thread;
    } catch (error) {
      console.error('Failed to create thread:', error);
      throw error;
    }
  }

  /**
   * Get thread by ID
   */
  async getThread(threadId: string) {
    try {
      return await this.client.threads.get(threadId);
    } catch (error) {
      console.error('Failed to get thread:', error);
      throw error;
    }
  }

  /**
   * Start streaming chat
   */
  async *streamChat(
    threadId: string,
    message: string,
    config: ChatConfig
  ) {
    try {
      const agentId = this.getAgentId(config.agentRole);
      
      const streamResponse = this.client.runs.stream(
        threadId,
        agentId,
        {
          input: { messages: [{ role: 'user', content: message }] },
          config: {
            configurable: config.configurable || {},
          },
          streamMode: langGraphConfig.streamConfig.streamMode,
        }
      );

      for await (const chunk of streamResponse) {
        yield chunk;
      }
    } catch (error) {
      console.error('Failed to stream chat:', error);
      throw error;
    }
  }

  /**
   * Get thread history
   */
  async getThreadHistory(threadId: string) {
    try {
      const state = await this.client.threads.getState(threadId);
      return state;
    } catch (error) {
      console.error('Failed to get thread history:', error);
      throw error;
    }
  }

  /**
   * Search threads
   */
  async searchThreads(query?: { limit?: number; offset?: number; metadata?: Record<string, any> }) {
    try {
      return await this.client.threads.search(query);
    } catch (error) {
      console.error('Failed to search threads:', error);
      throw error;
    }
  }

  /**
   * Check if client is ready
   */
  get ready(): boolean {
    return this.isInitialized;
  }

  /**
   * Get underlying client instance
   */
  get instance(): Client {
    return this.client;
  }
}

// Singleton instance
let clientInstance: LangGraphClient | null = null;

/**
 * Get or create LangGraph client instance
 */
export function getLangGraphClient(): LangGraphClient {
  if (!clientInstance) {
    clientInstance = new LangGraphClient();
  }
  return clientInstance;
}

/**
 * Initialize LangGraph client
 */
export async function initializeLangGraphClient(): Promise<LangGraphClient> {
  const client = getLangGraphClient();
  if (!client.ready) {
    await client.initialize();
  }
  return client;
}
