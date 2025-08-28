import { create } from "zustand"

export interface Story {
  id: string
  title: string
  description: string
  priority: "high" | "medium" | "low"
  points: number
  assignee?: string
  tags: string[]
  status: "backlog" | "todo" | "in-progress" | "done"
  createdAt: Date
  updatedAt: Date
}

interface ScrumState {
  stories: Story[]
  draggedStory: Story | null
  filters: {
    assignee: string | null
    priority: string | null
    tags: string[]
  }
  addStory: (story: Omit<Story, "id" | "createdAt" | "updatedAt">) => void
  updateStory: (id: string, updates: Partial<Story>) => void
  deleteStory: (id: string) => void
  moveStory: (storyId: string, newStatus: Story["status"]) => void
  setDraggedStory: (story: Story | null) => void
  setFilters: (filters: Partial<ScrumState["filters"]>) => void
  getStoriesByStatus: (status: Story["status"]) => Story[]
  getFilteredStories: () => Story[]
}

export const useScrumStore = create<ScrumState>()((set, get) => ({
  stories: [
    {
      id: "1",
      title: "User Authentication System",
      description: "Implement comprehensive login, registration, and password reset functionality with JWT tokens",
      priority: "high",
      points: 8,
      assignee: "John Doe",
      tags: ["auth", "backend", "security"],
      status: "backlog",
      createdAt: new Date("2024-01-15"),
      updatedAt: new Date("2024-01-15"),
    },
    {
      id: "2",
      title: "Dashboard UI Components",
      description: "Create reusable dashboard components including charts, metrics cards, and navigation",
      priority: "medium",
      points: 5,
      assignee: "Jane Smith",
      tags: ["ui", "frontend", "components"],
      status: "todo",
      createdAt: new Date("2024-01-16"),
      updatedAt: new Date("2024-01-16"),
    },
    {
      id: "3",
      title: "API Integration Layer",
      description: "Connect frontend to backend APIs with proper error handling and loading states",
      priority: "high",
      points: 13,
      assignee: "Mike Johnson",
      tags: ["api", "integration", "frontend"],
      status: "in-progress",
      createdAt: new Date("2024-01-17"),
      updatedAt: new Date("2024-01-17"),
    },
    {
      id: "4",
      title: "Database Schema Design",
      description: "Design and implement the core database schema with proper relationships",
      priority: "high",
      points: 8,
      assignee: "Sarah Wilson",
      tags: ["database", "backend", "schema"],
      status: "done",
      createdAt: new Date("2024-01-10"),
      updatedAt: new Date("2024-01-14"),
    },
  ],
  draggedStory: null,
  filters: {
    assignee: null,
    priority: null,
    tags: [],
  },

  addStory: (storyData) =>
    set((state) => ({
      stories: [
        ...state.stories,
        {
          ...storyData,
          id: crypto.randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    })),

  updateStory: (id, updates) =>
    set((state) => ({
      stories: state.stories.map((story) =>
        story.id === id ? { ...story, ...updates, updatedAt: new Date() } : story,
      ),
    })),

  deleteStory: (id) =>
    set((state) => ({
      stories: state.stories.filter((story) => story.id !== id),
    })),

  moveStory: (storyId, newStatus) =>
    set((state) => ({
      stories: state.stories.map((story) =>
        story.id === storyId ? { ...story, status: newStatus, updatedAt: new Date() } : story,
      ),
    })),

  setDraggedStory: (story) => set({ draggedStory: story }),

  setFilters: (filters) =>
    set((state) => ({
      filters: { ...state.filters, ...filters },
    })),

  getStoriesByStatus: (status) => {
    const { stories, filters } = get()
    return stories
      .filter((story) => story.status === status)
      .filter((story) => {
        if (filters.assignee && story.assignee !== filters.assignee) return false
        if (filters.priority && story.priority !== filters.priority) return false
        if (filters.tags.length > 0 && !filters.tags.some((tag) => story.tags.includes(tag))) return false
        return true
      })
  },

  getFilteredStories: () => {
    const { stories, filters } = get()
    return stories.filter((story) => {
      if (filters.assignee && story.assignee !== filters.assignee) return false
      if (filters.priority && story.priority !== filters.priority) return false
      if (filters.tags.length > 0 && !filters.tags.some((tag) => story.tags.includes(tag))) return false
      return true
    })
  },
}))
