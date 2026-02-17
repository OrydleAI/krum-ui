/**
 * FastAPI Client Module
 * 
 * Exports all API client utilities and types for communicating
 * with the FastAPI backend.
 */

export {
  fastapi,
  fastapiGet,
  fastapiPost,
  fastapiPut,
  fastapiDelete,
  FastAPIError,
  ArchVersionConflictClientError,
  projectsApi,
  threadsApi,
  archApi,
  sandboxApi,
} from './fastapi-client';

export type {
  Project,
  ProjectListResponse,
  CreateProjectRequest,
  Thread,
  ThreadListResponse,
  CreateThreadRequest,
  ArchCanvasData,
  ArchCanvasResponse,
  UpdateArchCanvasRequest,
  ArchVersionConflictResponse,
  SandboxStatus,
  SandboxInfo,
  FileInfo,
  FileListResponse,
  FileContentResponse,
  CommandResponse,
  PreviewLinkResponse,
  CreateSandboxRequest,
  AuthValidateResponse,
  CurrentUserResponse,
  FastAPIErrorResponse,
  SandboxResources,
} from './types';
