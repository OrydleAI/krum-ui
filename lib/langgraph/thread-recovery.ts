/**
 * Thread Recovery System
 * Handles thread state recovery, session management, and persistence
 */

import { getLangGraphClient } from './client';
import { useLangGraphStore } from '@/lib/stores/langgraph-store';
import type { Thread } from '@/lib/langgraph/types';

interface ThreadRecoveryOptions {
  maxRetries?: number;
  retryDelay?: number;
  sessionStorageKey?: string;
}

interface SessionThreadData {
  threadId: string;
  lastActivity: string;
  agentRole: string;
  messageCount: number;
  metadata?: Record<string, any>;
}

/**
 * Thread Recovery Manager
 */
export class ThreadRecoveryManager {
  private readonly options: Required<ThreadRecoveryOptions>;
  private readonly storageKey: string;

  constructor(options: ThreadRecoveryOptions = {}) {
    this.options = {
      maxRetries: 3,
      retryDelay: 1000,
      sessionStorageKey: 'langgraph-thread-session',
      ...options,
    };
    this.storageKey = this.options.sessionStorageKey;
  }

  /**
   * Save thread session to localStorage
   */
  saveThreadSession(threadId: string, data: Partial<SessionThreadData>): void {
    try {
      const existingSessions = this.getStoredSessions();
      const sessionData: SessionThreadData = {
        threadId,
        lastActivity: new Date().toISOString(),
        agentRole: data.agentRole || 'analyst',
        messageCount: data.messageCount || 0,
        metadata: data.metadata || {},
      };

      existingSessions[threadId] = sessionData;
      
      // Keep only last 10 sessions
      const sortedEntries = Object.entries(existingSessions)
        .sort(([,a], [,b]) => new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime())
        .slice(0, 10);
      
      const trimmedSessions = Object.fromEntries(sortedEntries);
      localStorage.setItem(this.storageKey, JSON.stringify(trimmedSessions));
    } catch (error) {
      console.warn('Failed to save thread session:', error);
    }
  }

  /**
   * Get stored thread sessions
   */
  private getStoredSessions(): Record<string, SessionThreadData> {
    try {
      const stored = localStorage.getItem(this.storageKey);
      return stored ? JSON.parse(stored) : {};
    } catch (error) {
      console.warn('Failed to load thread sessions:', error);
      return {};
    }
  }

  /**
   * Get recent thread sessions
   */
  getRecentSessions(limit: number = 5): SessionThreadData[] {
    const sessions = this.getStoredSessions();
    return Object.values(sessions)
      .sort((a, b) => new Date(b.lastActivity).getTime() - new Date(a.lastActivity).getTime())
      .slice(0, limit);
  }

  /**
   * Recover thread by ID with retry logic
   */
  async recoverThread(threadId: string): Promise<Thread | null> {
    const client = getLangGraphClient();
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= this.options.maxRetries; attempt++) {
      try {
        console.log(`Recovering thread ${threadId}, attempt ${attempt}/${this.options.maxRetries}`);
        
        const thread = await client.getThread(threadId);
        
        if (thread) {
          // Update session data
          this.saveThreadSession(threadId, {
            agentRole: thread.metadata?.agent_role || 'analyst',
            messageCount: thread.values?.messages?.length || 0,
            metadata: thread.metadata,
          });

          return thread;
        }
        
        throw new Error('Thread not found');
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        console.warn(`Thread recovery attempt ${attempt} failed:`, lastError.message);
        
        if (attempt < this.options.maxRetries) {
          await new Promise(resolve => setTimeout(resolve, this.options.retryDelay * attempt));
        }
      }
    }

    console.error(`Failed to recover thread ${threadId} after ${this.options.maxRetries} attempts:`, lastError);
    return null;
  }

  /**
   * Recover thread history with state
   */
  async recoverThreadHistory(threadId: string): Promise<any[]> {
    const client = getLangGraphClient();

    try {
      const state = await client.getThreadHistory(threadId);
      if (state.values?.messages) {
        return Array.isArray(state.values.messages) ? state.values.messages : [];
      }
      return [];
    } catch (error) {
      console.error('Failed to recover thread history:', error);
      return [];
    }
  }

  /**
   * Bulk recover recent threads
   */
  async recoverRecentThreads(): Promise<Thread[]> {
    const recentSessions = this.getRecentSessions(10);
    const recoveryPromises = recentSessions.map(session => 
      this.recoverThread(session.threadId)
    );

    const results = await Promise.allSettled(recoveryPromises);
    const recoveredThreads: Thread[] = [];

    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value) {
        recoveredThreads.push(result.value);
      } else {
        console.warn(`Failed to recover thread ${recentSessions[index].threadId}:`, 
          result.status === 'rejected' ? result.reason : 'Thread not found');
      }
    });

    return recoveredThreads;
  }

  /**
   * Clear expired sessions (older than 7 days)
   */
  clearExpiredSessions(): void {
    try {
      const sessions = this.getStoredSessions();
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      
      const validSessions = Object.fromEntries(
        Object.entries(sessions).filter(([, session]) => 
          new Date(session.lastActivity) > sevenDaysAgo
        )
      );

      localStorage.setItem(this.storageKey, JSON.stringify(validSessions));
    } catch (error) {
      console.warn('Failed to clear expired sessions:', error);
    }
  }

  /**
   * Remove specific thread session
   */
  removeThreadSession(threadId: string): void {
    try {
      const sessions = this.getStoredSessions();
      delete sessions[threadId];
      localStorage.setItem(this.storageKey, JSON.stringify(sessions));
    } catch (error) {
      console.warn('Failed to remove thread session:', error);
    }
  }

  /**
   * Clear all thread sessions
   */
  clearAllSessions(): void {
    try {
      localStorage.removeItem(this.storageKey);
    } catch (error) {
      console.warn('Failed to clear all sessions:', error);
    }
  }
}

// Singleton instance
const threadRecoveryManager = new ThreadRecoveryManager();

/**
 * Hook for thread recovery operations
 */
export function useThreadRecovery() {
  const { addThread, setActiveThread } = useLangGraphStore();

  const recoverThread = async (threadId: string) => {
    const thread = await threadRecoveryManager.recoverThread(threadId);
    if (thread) {
      addThread(thread);
      setActiveThread(thread.thread_id);
    }
    return thread;
  };

  const recoverRecentThreads = async () => {
    const threads = await threadRecoveryManager.recoverRecentThreads();
    threads.forEach(thread => addThread(thread));
    return threads;
  };

  return {
    recoverThread,
    recoverRecentThreads,
    saveSession: threadRecoveryManager.saveThreadSession.bind(threadRecoveryManager),
    getRecentSessions: threadRecoveryManager.getRecentSessions.bind(threadRecoveryManager),
    clearExpired: threadRecoveryManager.clearExpiredSessions.bind(threadRecoveryManager),
    removeSession: threadRecoveryManager.removeThreadSession.bind(threadRecoveryManager),
    clearAll: threadRecoveryManager.clearAllSessions.bind(threadRecoveryManager),
  };
}

export default threadRecoveryManager;
