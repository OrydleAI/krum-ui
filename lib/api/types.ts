/**
 * Shared types for FastAPI communication
 */

import type { ArchWorkflowJSON } from "@krum/archboard";

// =============================================================================
// Project Types
// =============================================================================

export interface Project {
  id: number;
  user_id: number;
  name: string;
  description: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  latest_thread_id: string | null; // LangGraph thread UUID
  langgraph_thread_count: number;
  sandbox_id: string | null;
}

export interface ProjectListResponse {
  projects: Project[];
  total: number;
}

export interface CreateProjectRequest {
  name: string;
  description?: string;
}

// =============================================================================
// Thread Types
// =============================================================================

export interface Thread {
  id: number;
  project_id: number;
  langgraph_thread_id: string;
  title: string | null;
  is_latest: boolean;
  created_at: string;
  last_message_at: string | null;
}

export interface ThreadListResponse {
  threads: Thread[];
  total: number;
}

export interface CreateThreadRequest {
  langgraph_thread_id: string;
  title?: string;
}

// =============================================================================
// Arch Canvas Types
// =============================================================================

export type ArchCanvasData = ArchWorkflowJSON;

export interface ArchCanvasResponse {
  project_id: number;
  arch_canvas_data: ArchCanvasData;
  arch_canvas_version: number;
  updated_at: string;
}

export interface UpdateArchCanvasRequest {
  arch_canvas_data: ArchCanvasData;
  base_version: number;
}

export interface ArchVersionConflictResponse {
  error: "version_conflict";
  message: string;
  project_id: number;
  current_version: number;
  current_data: ArchCanvasData;
  updated_at: string;
}

// =============================================================================
// Sandbox Types
// =============================================================================

export interface SandboxStatus {
  project_id: number;
  sandbox_id: string;
  sandbox_state: string;
  resources: SandboxResources | null;
  workspace_path: string | null;
  last_accessed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SandboxResources {
  cpu?: number;
  memory?: number;
  disk?: number;
}

export interface SandboxInfo {
  id: string;
  name: string | null;
  state: string;
  cpu: number | null;
  memory: number | null;
  disk: number | null;
  work_dir: string | null;
  user_home_dir: string | null;
  labels: Record<string, string> | null;
  created_at: string | null;
  updated_at: string | null;
  auto_stop_interval: number | null;
}

export interface FileInfo {
  name: string;
  is_dir: boolean;
  size: number | null;
  mode: string | null;
  mod_time: string | null;
}

export interface FileListResponse {
  path: string;
  files: FileInfo[];
  work_dir: string | null;
}

export interface FileContentResponse {
  path: string;
  content: string;
}

export interface CommandResponse {
  exit_code: number;
  result: string;
  stdout: string | null;
}

export interface PreviewLinkResponse {
  url: string;
  token: string | null;
}

export interface CreateSandboxRequest {
  resources?: SandboxResources;
}

// =============================================================================
// Terminal Types
// =============================================================================

export interface TerminalSession {
  session_id: string;
  project_id: number;
  title: string;
  shell: string;
  cwd: string;
  status: 'active' | 'closed';
  cols: number;
  rows: number;
  started_at: string;
  last_activity_at: string;
  ended_at: string | null;
  exit_code: number | null;
}

export interface TerminalSessionListResponse {
  sessions: TerminalSession[];
  total: number;
}

export interface TerminalEvent {
  seq: number;
  event_type: 'input' | 'output' | 'system';
  stream: 'stdout' | 'stderr' | 'stdin' | 'system';
  data: string;
  created_at: string;
}

export interface TerminalEventsResponse {
  session_id: string;
  events: TerminalEvent[];
  has_more: boolean;
}

export interface CreateTerminalRequest {
  title?: string;
  shell?: string;
  cols?: number;
  rows?: number;
}

export interface TerminalCommandResult {
  exit_code: number;
  output: string;
  seq_start: number;
  seq_end: number;
}

// =============================================================================
// Auth Types
// =============================================================================

export interface AuthValidateResponse {
  valid: boolean;
  user_id: number;
  email: string;
}

export interface CurrentUserResponse {
  id: number;
  email: string;
  name: string | null;
  image: string | null;
}

// =============================================================================
// Error Types
// =============================================================================

export interface FastAPIErrorResponse {
  detail: string;
}
