/**
 * LangGraph-specific Zustand Store
 * Manages LangGraph streaming state, threads, and metadata
 */

import { create } from 'zustand';
import type { AgentType, WorkflowStatus, Interrupt } from '@/lib/types/agent-state';

// Thread Management
interface Thread {
  id: string;
  title?: string;
  created_at: string;
  updated_at: string;
  agent_role: AgentType;
  message_count: number;
  metadata?: Record<string, any>;
}

// Stream State
interface StreamState {
  isActive: boolean;
  threadId: string | null;
  agentRole: AgentType | null;
  error: string | null;
  lastActivity: Date | null;
  workflowStatus: WorkflowStatus | null;
  pendingInterrupt: Interrupt | null;
}

// Branching and Conversation Management
interface ConversationBranch {
  id: string;
  threadId: string;
  parentMessageId: string | null;
  created_at: string;
  title?: string;
}

interface LangGraphStore {
  // Thread Management
  threads: Thread[];
  activeThreadId: string | null;
  threadHistory: Record<string, Thread>;
  
  // Stream State
  streamState: StreamState;
  
  // Conversation Branching
  branches: ConversationBranch[];
  activeBranchId: string | null;
  
  // Agent Configuration
  availableAgents: AgentType[];
  agentConfigs: Record<AgentType, { name: string; description: string; capabilities: string[] }>;
  
  // Actions
  setActiveThread: (threadId: string | null) => void;
  addThread: (thread: Thread) => void;
  updateThread: (threadId: string, updates: Partial<Thread>) => void;
  deleteThread: (threadId: string) => void;
  
  setStreamState: (state: Partial<StreamState>) => void;
  clearStreamState: () => void;
  
  addBranch: (branch: ConversationBranch) => void;
  setActiveBranch: (branchId: string | null) => void;
  
  // Utility Actions
  clearAll: () => void;
}

export const useLangGraphStore = create<LangGraphStore>()((set, get) => ({
  // Initial State
  threads: [],
  activeThreadId: null,
  threadHistory: {},
  
  streamState: {
    isActive: false,
    threadId: null,
    agentRole: null,
    error: null,
    lastActivity: null,
    workflowStatus: null,
    pendingInterrupt: null,
  },
  
  branches: [],
  activeBranchId: null,
  
  availableAgents: ['supervisor', 'pm', 'architect', 'engineer', 'diagram'],
  agentConfigs: {
    supervisor: {
      name: 'Supervisor',
      description: 'Coordinates workflow and manages agent routing',
      capabilities: ['coordination', 'routing', 'oversight'],
    },
    pm: {
      name: 'Product Manager',
      description: 'Manages product strategy and roadmap planning',
      capabilities: ['project_planning', 'roadmap_creation', 'stakeholder_communication'],
    },
    architect: {
      name: 'Solutions Architect',
      description: 'Designs technical architecture and system integration',
      capabilities: ['system_design', 'architecture_planning', 'technology_selection'],
    },
    engineer: {
      name: 'Engineer',
      description: 'Implements features and writes code',
      capabilities: ['coding', 'code_review', 'debugging', 'testing'],
    },
    diagram: {
      name: 'Diagram Agent',
      description: 'Generates C4 architecture diagrams on the visual canvas',
      capabilities: ['diagram_generation', 'c4_modeling', 'canvas_updates'],
    },
  },
  
  // Actions
  setActiveThread: (threadId) => set({ activeThreadId: threadId }),
  
  addThread: (thread) =>
    set((state) => ({
      threads: [thread, ...state.threads],
      threadHistory: { ...state.threadHistory, [thread.id]: thread },
    })),
  
  updateThread: (threadId, updates) =>
    set((state) => ({
      threads: state.threads.map((t) => (t.id === threadId ? { ...t, ...updates } : t)),
      threadHistory: {
        ...state.threadHistory,
        [threadId]: { ...state.threadHistory[threadId], ...updates },
      },
    })),
  
  deleteThread: (threadId) =>
    set((state) => {
      const { [threadId]: deleted, ...remainingHistory } = state.threadHistory;
      return {
        threads: state.threads.filter((t) => t.id !== threadId),
        threadHistory: remainingHistory,
        activeThreadId: state.activeThreadId === threadId ? null : state.activeThreadId,
      };
    }),
  
  setStreamState: (newState) =>
    set((state) => ({
      streamState: { ...state.streamState, ...newState, lastActivity: new Date() },
    })),
  
  clearStreamState: () =>
    set({
      streamState: {
        isActive: false,
        threadId: null,
        agentRole: null,
        error: null,
        lastActivity: null,
        workflowStatus: null,
        pendingInterrupt: null,
      },
    }),
  
  addBranch: (branch) =>
    set((state) => ({
      branches: [...state.branches, branch],
    })),
  
  setActiveBranch: (branchId) => set({ activeBranchId: branchId }),
  
  clearAll: () =>
    set({
      threads: [],
      activeThreadId: null,
      threadHistory: {},
      branches: [],
      activeBranchId: null,
      streamState: {
        isActive: false,
        threadId: null,
        agentRole: null,
        error: null,
        lastActivity: null,
        workflowStatus: null,
        pendingInterrupt: null,
      },
    }),
}));
