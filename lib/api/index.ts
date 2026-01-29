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
  projectsApi,
  threadsApi,
  sandboxApi,
} from './fastapi-client';

export type {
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
  AuthValidateResponse,
  CurrentUserResponse,
  FastAPIErrorResponse,
  SandboxResources,
} from './types';
