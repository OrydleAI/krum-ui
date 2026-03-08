/**
 * FastAPI Client Utility
 * 
 * Handles all communication between Next.js BFF and FastAPI backend.
 * - Forwards session tokens from NextAuth
 * - Provides typed request/response handling
 * - Centralized error handling
 */

import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/config';
import type {
  ArchCanvasResponse,
  ArchVersionConflictResponse,
  UpdateArchCanvasRequest,
} from './types';

// Environment configuration
const FASTAPI_URL = process.env.FASTAPI_URL || 'http://localhost:8000';

/**
 * Error thrown when FastAPI request fails
 */
export class FastAPIError extends Error {
  constructor(
    message: string,
    public status: number,
    public detail?: string,
    public data?: unknown
  ) {
    super(message);
    this.name = 'FastAPIError';
  }
}

/**
 * Typed error for optimistic-concurrency conflict on arch canvas writes.
 */
export class ArchVersionConflictClientError extends FastAPIError {
  constructor(public conflict: ArchVersionConflictResponse) {
    super(conflict.message, 409, conflict.message, conflict);
    this.name = 'ArchVersionConflictClientError';
  }
}

/**
 * Configuration for FastAPI requests
 */
interface RequestConfig {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  body?: unknown;
  headers?: Record<string, string>;
  /** Skip session token attachment (for public endpoints) */
  skipAuth?: boolean;
}

/**
 * Response from FastAPI
 */
interface FastAPIResponse<T> {
  data: T;
  status: number;
}

function isArchVersionConflictResponse(
  value: unknown
): value is ArchVersionConflictResponse {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ArchVersionConflictResponse>;
  return (
    candidate.error === 'version_conflict' &&
    typeof candidate.message === 'string' &&
    typeof candidate.project_id === 'number' &&
    typeof candidate.current_version === 'number' &&
    candidate.current_data !== undefined &&
    typeof candidate.updated_at === 'string'
  );
}

/**
 * Get authenticated user info for FastAPI requests
 */
async function getAuthInfo(): Promise<{ userId: string; email: string } | null> {
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.id && session?.user?.email) {
      return {
        userId: session.user.id,
        email: session.user.email,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Make authenticated request to FastAPI backend
 * 
 * @param endpoint - API endpoint (e.g., '/projects', '/sandboxes/123')
 * @param config - Request configuration
 * @returns Response data
 * @throws FastAPIError if request fails
 * 
 * @example
 * ```ts
 * // GET request
 * const projects = await fastapi<Project[]>('/projects');
 * 
 * // POST request with body
 * const newProject = await fastapi<Project>('/projects', {
 *   method: 'POST',
 *   body: { name: 'My Project' }
 * });
 * ```
 */
export async function fastapi<T>(
  endpoint: string,
  config: RequestConfig = {}
): Promise<FastAPIResponse<T>> {
  const {
    method = 'GET',
    body,
    headers = {},
    skipAuth = false,
  } = config;

  // Build URL
  const url = `${FASTAPI_URL}/api/v1${endpoint}`;

  // Build headers
  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...headers,
  };

  // Attach user info if not skipped (trusted BFF-to-backend communication)
  if (!skipAuth) {
    const authInfo = await getAuthInfo();
    if (authInfo) {
      requestHeaders['X-User-ID'] = authInfo.userId;
      requestHeaders['X-User-Email'] = authInfo.email;
    }
  }

  // Make request
  const response = await fetch(url, {
    method,
    headers: requestHeaders,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store', // Disable caching for API requests
  });

  // Handle errors
  if (!response.ok) {
    let detail: string | undefined;
    let errorBody: unknown;
    try {
      errorBody = await response.json();
      if (errorBody && typeof errorBody === 'object') {
        const parsed = errorBody as Record<string, unknown>;
        const maybeDetail = parsed.detail ?? parsed.message ?? parsed.error;
        if (typeof maybeDetail === 'string') {
          detail = maybeDetail;
        }
      }
    } catch {
      // Response body is not JSON
    }

    throw new FastAPIError(
      `FastAPI request failed: ${response.status} ${response.statusText}`,
      response.status,
      detail,
      errorBody
    );
  }

  // Handle no-content responses
  if (response.status === 204) {
    return {
      data: null as T,
      status: response.status,
    };
  }

  // Parse response
  const data = await response.json();

  return {
    data,
    status: response.status,
  };
}

/**
 * Convenience method for GET requests
 */
export async function fastapiGet<T>(
  endpoint: string,
  config?: Omit<RequestConfig, 'method' | 'body'>
): Promise<T> {
  const response = await fastapi<T>(endpoint, { ...config, method: 'GET' });
  return response.data;
}

/**
 * Convenience method for POST requests
 */
export async function fastapiPost<T>(
  endpoint: string,
  body?: unknown,
  config?: Omit<RequestConfig, 'method' | 'body'>
): Promise<T> {
  const response = await fastapi<T>(endpoint, { ...config, method: 'POST', body });
  return response.data;
}

/**
 * Convenience method for PUT requests
 */
export async function fastapiPut<T>(
  endpoint: string,
  body?: unknown,
  config?: Omit<RequestConfig, 'method' | 'body'>
): Promise<T> {
  const response = await fastapi<T>(endpoint, { ...config, method: 'PUT', body });
  return response.data;
}

/**
 * Convenience method for DELETE requests
 */
export async function fastapiDelete<T = void>(
  endpoint: string,
  config?: Omit<RequestConfig, 'method' | 'body'>
): Promise<T> {
  const response = await fastapi<T>(endpoint, { ...config, method: 'DELETE' });
  return response.data;
}

// =============================================================================
// Project API helpers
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

export const projectsApi = {
  list: () => fastapiGet<ProjectListResponse>('/projects'),
  get: (id: number) => fastapiGet<Project>(`/projects/${id}`),
  create: (data: CreateProjectRequest) => fastapiPost<Project>('/projects', data),
  delete: (id: number) => fastapiDelete(`/projects/${id}`),
};

// =============================================================================
// Thread API helpers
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

export const threadsApi = {
  list: (projectId: number) =>
    fastapiGet<ThreadListResponse>(`/projects/${projectId}/threads`),
  create: (projectId: number, data: CreateThreadRequest) =>
    fastapiPost<Thread>(`/projects/${projectId}/threads`, data),
  updateLatest: (projectId: number, langgraphThreadId: string) =>
    fastapiPut(`/projects/${projectId}/threads/latest`, { langgraph_thread_id: langgraphThreadId }),
};

// =============================================================================
// Arch Canvas API helpers
// =============================================================================

export const archApi = {
  get: (projectId: number) =>
    fastapiGet<ArchCanvasResponse>(`/projects/${projectId}/arch`),

  update: async (
    projectId: number,
    data: UpdateArchCanvasRequest
  ): Promise<ArchCanvasResponse> => {
    try {
      return await fastapiPut<ArchCanvasResponse>(
        `/projects/${projectId}/arch`,
        data
      );
    } catch (error) {
      if (
        error instanceof FastAPIError &&
        error.status === 409 &&
        isArchVersionConflictResponse(error.data)
      ) {
        throw new ArchVersionConflictClientError(error.data);
      }
      throw error;
    }
  },
};

// =============================================================================
// Sandbox API helpers
// =============================================================================

export interface SandboxStatus {
  project_id: number;
  sandbox_id: string;
  sandbox_state: string;
  resources: Record<string, number> | null;
  workspace_path: string | null;
  last_accessed_at: string | null;
  created_at: string;
  updated_at: string;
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
  work_dir: string | null;  // Absolute workspace directory path in sandbox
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

// =============================================================================
// Full File Tree types (single-shot find)
// =============================================================================

export interface FileTreeEntry {
  name: string;
  path: string;           // absolute path in sandbox
  type: 'file' | 'folder';
  size?: number | null;
  modified?: number | null; // Unix epoch float
}

export interface FullFileTreeResponse {
  work_dir: string;
  entries: FileTreeEntry[];
  file_count: number;
  folder_count: number;
}

export interface CreateSandboxRequest {
  resources?: {
    cpu?: number;
    memory?: number;
    disk?: number;
  };
}

export const sandboxApi = {
  // Lookup by Daytona sandbox ID (for backward compatibility with frontend routes)
  lookupBySandboxId: (sandboxId: string) =>
    fastapiGet<SandboxStatus>(`/sandboxes/by-sandbox-id/${sandboxId}`),

  // Lifecycle
  create: (projectId: number, data?: CreateSandboxRequest) =>
    fastapiPost<SandboxStatus>(`/sandboxes/${projectId}`, data),
  getStatus: (projectId: number) =>
    fastapiGet<SandboxStatus>(`/sandboxes/${projectId}`),
  getInfo: (projectId: number) =>
    fastapiGet<SandboxInfo>(`/sandboxes/${projectId}/info`),
  start: (projectId: number) =>
    fastapiPost(`/sandboxes/${projectId}/start`),
  stop: (projectId: number) =>
    fastapiPost(`/sandboxes/${projectId}/stop`),
  delete: (projectId: number) =>
    fastapiDelete(`/sandboxes/${projectId}`),

  // File operations
  listFiles: (projectId: number, path = '') =>
    fastapiGet<FileListResponse>(`/sandboxes/${projectId}/files?path=${encodeURIComponent(path)}`),
  readFile: (projectId: number, path: string) =>
    fastapiGet<FileContentResponse>(`/sandboxes/${projectId}/files/read?path=${encodeURIComponent(path)}`),
  writeFile: (projectId: number, path: string, content: string) =>
    fastapiPost(`/sandboxes/${projectId}/files/write`, { path, content }),
  deleteFile: (projectId: number, path: string, recursive = false) =>
    fastapiDelete(`/sandboxes/${projectId}/files?path=${encodeURIComponent(path)}&recursive=${recursive}`),
  createFolder: (projectId: number, path: string, mode = '755') =>
    fastapiPost(`/sandboxes/${projectId}/files/folder`, { path, mode }),

  // Execution
  execute: (projectId: number, command: string, cwd?: string, timeout?: number) =>
    fastapiPost<CommandResponse>(`/sandboxes/${projectId}/execute`, { command, cwd, timeout }),
  runCode: (projectId: number, code: string, timeout?: number) =>
    fastapiPost<CommandResponse>(`/sandboxes/${projectId}/run-code`, { code, timeout }),

  // Preview
  getPreviewLink: (projectId: number, port: number) =>
    fastapiGet<PreviewLinkResponse>(`/sandboxes/${projectId}/preview/${port}`),

  // Full file tree (single-shot find via tools endpoint)
  fullFileTree: (projectId: number) =>
    fastapi<FullFileTreeResponse>(`/tools/${projectId}/files/tree/full`, { skipAuth: true })
      .then((r) => r.data),
};
