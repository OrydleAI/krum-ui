/**
 * Sandbox-related TypeScript types
 */

export type FileType = 'temporary' | 'persistent';

export interface SandboxMetadata {
  id: number;
  project_id: number;
  sandbox_id: string;
  sandbox_state: 'pending' | 'starting' | 'running' | 'stopping' | 'stopped' | 'error';
  daytona_snapshot?: string;
  resources: {
    cpu: number;
    memory: number;
    disk: number;
  };
  workspace_path: string;
  error_message?: string;
  created_at: Date;
  updated_at: Date;
  last_accessed_at: Date;
  auto_stop_minutes: number;
}

export interface FileNode {
  name: string;
  path: string;
  type: 'file' | 'folder';
  size?: number;
  modified?: Date;
  children?: FileNode[];
  isExpanded?: boolean;
  fileType?: FileType;
}

export interface FileContent {
  path: string;
  content: string;
  fileType: 'code' | 'text' | 'markdown' | 'binary';
  language?: string; // For code files
  size: number;
}

export interface ViewerConfig {
  fontSize: number;
  theme: 'vs-dark' | 'vs-light';
  minimap: boolean;
  lineNumbers: boolean;
  wordWrap: 'on' | 'off';
}

// API Response types
export interface SandboxResponse {
  success: boolean;
  sandbox?: SandboxMetadata;
  error?: string;
}

export interface FileTreeResponse {
  success: boolean;
  tree?: FileNode;
  error?: string;
}

export interface FileContentResponse {
  success: boolean;
  content?: string;
  fileType?: 'code' | 'text' | 'markdown' | 'binary';
  language?: string;
  size?: number;
  error?: string;
}
