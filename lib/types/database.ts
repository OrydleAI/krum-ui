// Database model types matching Prisma schema with snake_case naming

export interface User {
  id: number;
  email: string;
  name: string | null;
  password_hash: string | null;
  email_verified: boolean | null;
  image: string | null;
}

export interface Project {
  id: number;
  user_id: number;
  name: string;
  description: string | null;
  status: string | null;
  created_at: Date | null;
  updated_at: Date | null;
  latest_thread_id: string | null;
  langgraph_thread_count: number | null;
  sandbox_id: string | null;
}

export interface ProjectThread {
  id: number;
  project_id: number;
  langgraph_thread_id: string;
  title: string | null;
  is_latest: boolean | null;
  created_at: Date | null;
  last_message_at: Date | null;
}

// Enhanced types for UI usage
export interface ProjectWithThreads extends Project {
  project_threads: ProjectThread[];
}

export interface ProjectWithLatestThread extends Project {
  project_threads: Pick<ProjectThread, 'langgraph_thread_id' | 'title' | 'last_message_at'>[];
}

// Server action response types
export interface ServerActionResponse<T = any> {
  success: boolean;
  error?: string;
  data?: T;
}

export type CreateProjectResponse = ServerActionResponse<Project>;
export type GetProjectsResponse = ServerActionResponse<ProjectWithLatestThread[]>;
export type GetProjectResponse = ServerActionResponse<ProjectWithThreads>;
export type CreateThreadResponse = ServerActionResponse<{ threadId: string }>;
export type GetThreadsResponse = ServerActionResponse<ProjectThread[]>;
