import { create } from "zustand"

// User store for profile and preferences
interface UserState {
  profile: {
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
  profile: {
    name: "John Doe",
    email: "john@example.com",
    avatar: undefined,
  },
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

// Project store for active project and chat history
interface Message {
  id: string
  content: string
  sender: "user" | "analyst" | "pm" | "ux-expert" | "architect" | "system"
  timestamp: Date
  type?: "message" | "notification"
  agentType?: string
}

interface Project {
  id: string
  name: string
  description: string
  lastActivity: Date
  status: "active" | "completed" | "archived"
  workflowStep: "brief" | "prd" | "architecture" | "stories" | "implementation"
}

interface ProjectState {
  activeProject: Project | null
  projects: Project[]
  chatHistory: Message[]
  fileContents: Record<string, string>
  setActiveProject: (project: Project | null) => void
  addProject: (project: Project) => void
  updateProject: (id: string, updates: Partial<Project>) => void
  addMessage: (message: Omit<Message, "id" | "timestamp">) => void
  setFileContent: (filename: string, content: string) => void
}

export const useProjectStore = create<ProjectState>()((set, get) => ({
  activeProject: null,
  projects: [],
  chatHistory: [],
  fileContents: {},
  setActiveProject: (project) => set({ activeProject: project }),
  addProject: (project) => set((state) => ({ projects: [...state.projects, project] })),
  updateProject: (id, updates) =>
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? { ...p, ...updates } : p)),
      activeProject: state.activeProject?.id === id ? { ...state.activeProject, ...updates } : state.activeProject,
    })),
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
}))

// UI store for interface state
interface UIState {
  sidebarCollapsed: boolean
  activeModal: string | null
  activeTab: "canvas" | "scrum"
  currentAgent: "analyst" | "pm" | "ux-expert" | "architect"
  darkMode: boolean
  setSidebarCollapsed: (collapsed: boolean) => void
  setActiveModal: (modal: string | null) => void
  setActiveTab: (tab: "canvas" | "scrum") => void
  setCurrentAgent: (agent: UIState["currentAgent"]) => void
  setDarkMode: (darkMode: boolean) => void
}

export const useUIStore = create<UIState>()((set) => ({
  sidebarCollapsed: true,
  activeModal: null,
  activeTab: "canvas",
  currentAgent: "analyst",
  darkMode: true,
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  setActiveModal: (modal) => set({ activeModal: modal }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  setCurrentAgent: (agent) => set({ currentAgent: agent }),
  setDarkMode: (darkMode) => set({ darkMode }),
}))

// Agent store for workflow and tools
interface AgentState {
  workflowStep: "brief" | "prd" | "architecture" | "stories" | "implementation"
  availableTools: string[]
  isProcessing: boolean
  setWorkflowStep: (step: AgentState["workflowStep"]) => void
  setIsProcessing: (processing: boolean) => void
}

export const useAgentStore = create<AgentState>()((set) => ({
  workflowStep: "brief",
  availableTools: ["brainstorm", "research", "analyze"],
  isProcessing: false,
  setWorkflowStep: (step) => set({ workflowStep: step }),
  setIsProcessing: (processing) => set({ isProcessing: processing }),
}))
