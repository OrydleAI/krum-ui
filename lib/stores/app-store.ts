import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import type { Project, ProjectWithLatestThread, ProjectThread } from "@/lib/types/database"
import type { AgentType, WorkflowStatus } from "@/lib/types/agent-state"
import type { PendingInitialMessagePayload } from "@/lib/utils/initial-message"

// User store for profile and preferences
interface UserState {
  profile: {
    id: number
    name: string
    email: string
    avatar?: string
  } | null
  preferences: {
    theme: "light" | "dark"
    sidebarCollapsed: boolean
  }
  setProfile: (profile: UserState["profile"]) => void
  setPreferences: (preferences: Partial<UserState["preferences"]>) => void
}

export const useUserStore = create<UserState>()((set) => ({
  profile: null, // Will be set from NextAuth session
  preferences: {
    theme: "light",
    sidebarCollapsed: true,
  },
  setProfile: (profile) => set({ profile }),
  setPreferences: (preferences) =>
    set((state) => ({
      preferences: { ...state.preferences, ...preferences },
    })),
}))

// Project store for active project and thread management
interface Message {
  id: string
  content: string
  sender: "user" | AgentType | "system"
  timestamp: Date
  type?: "message" | "notification"
  agentType?: AgentType
}

type InitialDispatchStatus = "dispatching" | "sent" | "failed"

interface ProjectState {
  // Project Management
  projects: ProjectWithLatestThread[]
  activeProject: Project | null
  currentProjectId: number | null
  
  // Thread Management
  projectThreads: ProjectThread[]
  activeThreadId: string | null
  
  // Chat State
  chatHistory: Message[]
  fileContents: Record<string, string>
  pendingInitialMessages: Record<string, PendingInitialMessagePayload>
  initialDispatchStateByKey: Record<string, InitialDispatchStatus>
  
  // Project Actions
  setProjects: (projects: ProjectWithLatestThread[]) => void
  setActiveProject: (project: Project | null) => void
  addProject: (project: ProjectWithLatestThread) => void
  updateProject: (id: number, updates: Partial<Project>) => void
  
  // Thread Actions
  setProjectThreads: (threads: ProjectThread[]) => void
  setActiveThread: (threadId: string | null) => void
  addThread: (thread: ProjectThread) => void
  
  // Chat Actions
  addMessage: (message: Omit<Message, "id" | "timestamp">) => void
  setFileContent: (filename: string, content: string) => void
  setPendingInitialMessage: (payload: PendingInitialMessagePayload) => void
  clearPendingInitialMessage: (threadId: string) => void
  claimInitialDispatch: (dispatchKey: string) => boolean
  setInitialDispatchState: (dispatchKey: string, status: InitialDispatchStatus) => void
  clearInitialDispatchState: (dispatchKey: string) => void
  
  // Project Context
  setProjectContext: (projectId: number | null) => void
}

export const useProjectStore = create<ProjectState>()((set, get) => ({
  // Project Management State
  projects: [],
  activeProject: null,
  currentProjectId: null,
  
  // Thread Management State
  projectThreads: [],
  activeThreadId: null,
  
  // Chat State
  chatHistory: [],
  fileContents: {},
  pendingInitialMessages: {},
  initialDispatchStateByKey: {},
  
  // Project Actions
  setProjects: (projects) => set({ projects }),
  setActiveProject: (project) => set({ 
    activeProject: project,
    currentProjectId: project?.id || null 
  }),
  addProject: (project) => set((state) => ({ projects: [...state.projects, project] })),
  updateProject: (id, updates) =>
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? { ...p, ...updates } : p)),
      activeProject: state.activeProject?.id === id ? { ...state.activeProject, ...updates } : state.activeProject,
    })),
  
  // Thread Actions
  setProjectThreads: (threads) => set({ projectThreads: threads }),
  setActiveThread: (threadId) => set({ activeThreadId: threadId }),
  addThread: (thread) => set((state) => ({ 
    projectThreads: [thread, ...state.projectThreads] 
  })),
  
  // Chat Actions
  addMessage: (message) =>
    set((state) => ({
      chatHistory: [
        ...state.chatHistory,
        {
          ...message,
          id: crypto.randomUUID(),
          timestamp: new Date(),
        },
      ],
    })),
  setFileContent: (filename, content) =>
    set((state) => ({
      fileContents: { ...state.fileContents, [filename]: content },
    })),
  setPendingInitialMessage: (payload) =>
    set((state) => ({
      pendingInitialMessages: {
        ...state.pendingInitialMessages,
        [payload.threadId]: payload,
      },
    })),
  clearPendingInitialMessage: (threadId) =>
    set((state) => {
      const nextPending = { ...state.pendingInitialMessages }
      delete nextPending[threadId]
      const nextDispatchStateByKey = { ...state.initialDispatchStateByKey }
      for (const key of Object.keys(nextDispatchStateByKey)) {
        if (key.startsWith(`${threadId}:`)) {
          delete nextDispatchStateByKey[key]
        }
      }
      return {
        pendingInitialMessages: nextPending,
        initialDispatchStateByKey: nextDispatchStateByKey,
      }
    }),
  claimInitialDispatch: (dispatchKey) => {
    const current = get().initialDispatchStateByKey[dispatchKey]
    if (current === "dispatching" || current === "sent") {
      return false
    }

    set((state) => ({
      initialDispatchStateByKey: {
        ...state.initialDispatchStateByKey,
        [dispatchKey]: "dispatching",
      },
    }))
    return true
  },
  setInitialDispatchState: (dispatchKey, status) =>
    set((state) => ({
      initialDispatchStateByKey: {
        ...state.initialDispatchStateByKey,
        [dispatchKey]: status,
      },
    })),
  clearInitialDispatchState: (dispatchKey) =>
    set((state) => {
      const nextDispatchStateByKey = { ...state.initialDispatchStateByKey }
      delete nextDispatchStateByKey[dispatchKey]
      return { initialDispatchStateByKey: nextDispatchStateByKey }
    }),
  
  // Project Context
  setProjectContext: (projectId) => set({ currentProjectId: projectId }),
}))

// UI store for interface state
interface UIState {
  sidebarCollapsed: boolean
  activeModal: string | null
  activeTab: "files" | "scrum" | "preview" | "arch"
  isChatPanelCollapsed: boolean
  darkMode: boolean
  setSidebarCollapsed: (collapsed: boolean) => void
  setActiveModal: (modal: string | null) => void
  setActiveTab: (tab: "files" | "scrum" | "preview" | "arch") => void
  setIsChatPanelCollapsed: (collapsed: boolean) => void
  setDarkMode: (darkMode: boolean) => void
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarCollapsed: true,
      activeModal: null,
      activeTab: "files",
      isChatPanelCollapsed: false,
      darkMode: true,
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      setActiveModal: (modal) => set({ activeModal: modal }),
      setActiveTab: (tab) => set({ activeTab: tab }),
      setIsChatPanelCollapsed: (collapsed) => set({ isChatPanelCollapsed: collapsed }),
      setDarkMode: (darkMode) => set({ darkMode }),
    }),
    {
      name: "krum-ui-preferences",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        activeTab: state.activeTab,
        isChatPanelCollapsed: state.isChatPanelCollapsed,
      }),
    }
  )
)

// Agent store for workflow and tools
interface AgentState {
  workflowStep: WorkflowStatus | "brief" | "prd" | "architecture" | "stories" | "implementation"
  availableTools: string[]
  isProcessing: boolean
  setWorkflowStep: (step: AgentState["workflowStep"]) => void
  setIsProcessing: (processing: boolean) => void
}

export const useAgentStore = create<AgentState>()((set) => ({
  workflowStep: "initializing",
  availableTools: ["brainstorm", "research", "analyze"],
  isProcessing: false,
  setWorkflowStep: (step) => set({ workflowStep: step }),
  setIsProcessing: (processing) => set({ isProcessing: processing }),
}))
