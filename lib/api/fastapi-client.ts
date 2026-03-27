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
  Project,
  ProjectListResponse,
  CreateProjectRequest,
  Thread,
  ThreadListResponse,
  CreateThreadRequest,
  SandboxStatus,
  SandboxInfo,
  FileInfo,
  FileListResponse,
  FileContentResponse,
  CommandResponse,
  PreviewLinkResponse,
  CreateSandboxRequest,
  TerminalSession,
  TerminalSessionListResponse,
  TerminalEventsResponse,
  TerminalCommandResult,
  CreateTerminalRequest,
} from './types';

// Environment configuration
const FASTAPI_URL = process.env.FASTAPI_URL || 'http://localhost:8000';
const FASTAPI_SERVICE_KEY = process.env.FASTAPI_SERVICE_KEY || '';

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
 * Reliable type guard for FastAPIError that works across module boundaries.
 * `instanceof` can fail when Next.js bundles server actions separately.
 */
export function isFastAPIError(
  error: unknown,
): error is FastAPIError {
  if (error instanceof FastAPIError) return true;
  if (
    error &&
    typeof error === 'object' &&
    (error as Error).name === 'FastAPIError' &&
    typeof (error as FastAPIError).status === 'number'
  ) {
    return true;
  }
  return false;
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
  /** Attach X-Service-Key header for internal service-to-service calls */
  serviceAuth?: boolean;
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
    serviceAuth = false,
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

  // Attach service key for internal service-to-service calls (e.g. /tools/ endpoints)
  if (serviceAuth && FASTAPI_SERVICE_KEY) {
    requestHeaders['X-Service-Key'] = FASTAPI_SERVICE_KEY;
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
export async function fastapiPatch<T = void>(
  endpoint: string,
  body?: unknown,
  config?: Omit<RequestConfig, 'method' | 'body'>
): Promise<T> {
  const response = await fastapi<T>(endpoint, { ...config, method: 'PATCH', body });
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

export type { Project, ProjectListResponse, CreateProjectRequest };

export const projectsApi = {
  list: () => fastapiGet<ProjectListResponse>('/projects'),
  get: (id: number) => fastapiGet<Project>(`/projects/${id}`),
  create: (data: CreateProjectRequest) => fastapiPost<Project>('/projects', data),
  delete: (id: number) => fastapiDelete(`/projects/${id}`),
};

// =============================================================================
// Thread API helpers
// =============================================================================

export type { Thread, ThreadListResponse, CreateThreadRequest };

export const threadsApi = {
  list: (projectId: number) =>
    fastapiGet<ThreadListResponse>(`/projects/${projectId}/threads`),
  create: (projectId: number, data: CreateThreadRequest) =>
    fastapiPost<Thread>(`/projects/${projectId}/threads`, data),
  updateLatest: (projectId: number, langgraphThreadId: string) =>
    fastapiPut(`/projects/${projectId}/threads/latest`, { langgraph_thread_id: langgraphThreadId }),
  touchActivity: (projectId: number, langgraphThreadId: string) =>
    fastapiPatch(`/projects/${projectId}/threads/${langgraphThreadId}/activity`),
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

export type {
  SandboxStatus,
  SandboxInfo,
  FileInfo,
  FileListResponse,
  FileContentResponse,
  CommandResponse,
  PreviewLinkResponse,
  CreateSandboxRequest,
};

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

  // File metadata
  promoteFile: (projectId: number, path: string) =>
    fastapiPatch(`/sandboxes/${projectId}/files/promote`, { path }),

  // Full file tree (single-shot find via tools endpoint)
  fullFileTree: (projectId: number) =>
    fastapi<FullFileTreeResponse>(`/tools/${projectId}/files/tree/full`, { skipAuth: true })
      .then((r) => r.data),
};

// =============================================================================
// Terminal API helpers
// =============================================================================

export type {
  TerminalSession,
  TerminalSessionListResponse,
  TerminalEventsResponse,
  TerminalCommandResult,
  CreateTerminalRequest,
};

export const terminalApi = {
  create: (projectId: number, data?: CreateTerminalRequest) =>
    fastapiPost<TerminalSession>(`/terminals/${projectId}`, data ?? {}),
  list: (projectId: number, status?: string) => {
    const params = status ? `?status=${encodeURIComponent(status)}` : '';
    return fastapiGet<TerminalSessionListResponse>(`/terminals/${projectId}${params}`);
  },
  get: (projectId: number, sessionId: string) =>
    fastapiGet<TerminalSession>(`/terminals/${projectId}/${sessionId}`),
  close: (projectId: number, sessionId: string) =>
    fastapiDelete<TerminalSession>(`/terminals/${projectId}/${sessionId}`),
  sendInput: (projectId: number, sessionId: string, command: string) =>
    fastapiPost<TerminalCommandResult>(`/terminals/${projectId}/${sessionId}/input`, { data: command }),
  getEvents: (projectId: number, sessionId: string, afterSeq = 0, limit = 1000) =>
    fastapiGet<TerminalEventsResponse>(
      `/terminals/${projectId}/${sessionId}/events?after_seq=${afterSeq}&limit=${limit}`
    ),
};
