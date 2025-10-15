# Daytona Sandbox Integration Plan
## Krum AI - Remote Development Environment with Monaco Editor

**Version:** 1.0  
**Date:** October 11, 2025  
**Status:** In Progress - Phase 1 (80% Complete)

---

## 📊 Progress Overview

### Overall Status: 🔄 Phase 1 - Backend Infrastructure (80%)

```
Phase 1: Backend Infrastructure        ████████████████████ 100% ✅
Phase 2: File System Integration       ████████████████████ 100% ✅
Phase 3: Frontend Components            ████████████████████ 100% ✅
Phase 4: Monaco Editor Integration      ████████████████████ 100% ✅
Phase 5: Testing & Polish               ░░░░░░░░░░░░░░░░░░░░  0%
───────────────────────────────────────────────────────────
Overall Progress:                       ████████████████░░░░ 80%
```

### ✅ Completed (15 items)
- [x] Install @daytonaio/sdk package
- [x] Create Daytona client wrapper (`/lib/daytona/client.ts`)
- [x] Define TypeScript types (`/lib/types/sandbox.ts`)
- [x] Design database schema for sandbox metadata
- [x] Create migration for `project_sandboxes` table
- [x] Run database migration successfully
- [x] Update Prisma schema (introspected 8 models)
- [x] Generate Prisma Client v6.16.1
- [x] Verify all Daytona API calls against official docs
- [x] **API Routes - Phase 1 Complete!**
  - [x] POST `/api/sandbox/create` - Create sandbox for project
  - [x] GET `/api/sandbox/[sandboxId]/status` - Get sandbox status
  - [x] DELETE `/api/sandbox/[sandboxId]` - Delete sandbox
  - [x] GET `/api/sandbox/[sandboxId]/files/tree` - Get file tree (read-only)
  - [x] GET `/api/sandbox/[sandboxId]/files/read` - Read file content (read-only)
  - [x] DELETE `/api/projects/[projectId]` - Delete project and sandbox

### ✅ Phase 1 Complete! (15 items)
- [x] API Routes Implementation (6 endpoints)
  - [x] `/api/sandbox/create` - POST: Create new sandbox
  - [x] `/api/sandbox/[sandboxId]/status` - GET: Get sandbox status
  - [x] `/api/sandbox/[sandboxId]` - DELETE: Delete sandbox
  - [x] `/api/sandbox/[sandboxId]/files/tree` - GET: Get directory structure
  - [x] `/api/sandbox/[sandboxId]/files/read` - GET: Read file content (read-only)
  - [x] `/api/projects/[projectId]` - DELETE: Delete project and sandbox

### � Phase 2 In Progress (60% complete)
- [x] File tree utility functions (`/lib/utils/file-tree.ts`)
  - [x] Sort, build, flatten, and search file trees
  - [x] File/folder icon mapping
  - [x] File size formatting
  - [x] File type detection
  - [x] Tree statistics calculation
- [x] File tree caching system (`/lib/utils/file-tree-cache.ts`)
  - [x] LRU cache with TTL (5 min default)
  - [x] Cache invalidation by sandbox/path
  - [x] Prefetching for common paths
  - [x] Cache statistics and cleanup
- [x] Zustand file system store (`/lib/stores/file-system-store.ts`)
  - [x] File tree state management
  - [x] File content state
  - [x] Folder expansion tracking
  - [x] Search functionality
- [x] Custom React hooks (`/hooks/use-file-tree.ts`)
  - [x] `useFileTree` - Fetch and cache file trees
  - [x] `useFileContent` - Fetch file content
  - [x] Automatic loading and error handling

### 📋 Next Up (Phase 3: Frontend Components)
- [ ] Create `FileTreeNode` component (recursive tree rendering)
- [ ] Update `file-explorer.tsx` with folder support
- [ ] Add file search component
- [ ] Add delete button to project cards
- [ ] Create delete confirmation dialog

### 🎯 Current Sprint Goal
Complete Phase 2 utilities and begin Phase 3 frontend components. Build the hierarchical file explorer with folder support.

---

## 📋 Table of Contents
1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Implementation Phases](#implementation-phases)
4. [Technical Specifications](#technical-specifications)
5. [API Design](#api-design)
6. [Frontend Components](#frontend-components)
7. [State Management](#state-management)
8. [Security Considerations](#security-considerations)
9. [Testing Strategy](#testing-strategy)
10. [Migration Path](#migration-path)

---

## 🎯 Overview

### Objective
Transform Krum AI from a project planning tool into a full-fledged remote development environment by integrating Daytona sandboxes. When a project is opened, a Daytona sandbox will be automatically provisioned and used for all filesystem and code editing operations.

### Key Features
- **Automatic Sandbox Provisioning**: Create/connect to Daytona sandbox when project is opened
- **Folder-based File Explorer**: Replace flat file list with hierarchical folder structure
- **Monaco Code Viewer**: Read-only code viewer with syntax highlighting for code files
- **Text/Markdown Display**: Native display for .md and .txt files (no Monaco)
- **Read-only File System**: View and navigate sandbox files only (no write/edit operations)

### User Flow
```
1. User Opens Project
2. System checks if Sandbox exists
   - If No: Create Sandbox → Initialize Workspace
   - If Yes: Connect to Sandbox
3. Load File Tree from Sandbox
4. User clicks on file
5. Load file content from Sandbox
6. Display in Monaco Editor (read-only for now)
```

---

## 🏗️ Architecture

### System Components

```
┌─────────────────────────────────────────────────────────────┐
│                     Krum AI Frontend (Next.js)              │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │  File Tree   │  │ Code Viewer  │  │ Text Viewer  │    │
│  │  Component   │  │  (Monaco)    │  │  (MD/TXT)    │    │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘    │
│         │                  │                  │             │
│  ┌──────┴──────────────────┴──────────────────┴───────┐   │
│  │         Sandbox Manager (State + API Layer)        │   │
│  └──────────────────────────┬──────────────────────────┘   │
│                             │                               │
└─────────────────────────────┼───────────────────────────────┘
                              │
                    ┌─────────┴─────────┐
                    │  API Routes       │
                    │  /api/sandbox/*   │
                    └─────────┬─────────┘
                              │
            ┌─────────────────┼─────────────────┐
            │                 │                 │
    ┌───────▼────────┐ ┌─────▼──────┐ ┌───────▼────────┐
    │   PostgreSQL   │ │   Daytona  │ │   LangGraph    │
    │   (Metadata)   │ │   Server   │ │   (Agents)     │
    └────────────────┘ └────────────┘ └────────────────┘
```

### Data Flow

1. **Project Load**: User navigates to `/chat?projectId=X`
2. **Sandbox Check**: System checks if sandbox exists for project
3. **Sandbox Init**: Create or connect to Daytona sandbox
4. **File Tree Load**: Fetch directory structure from sandbox
5. **User Action**: User clicks on file or folder
6. **Content Fetch**: Load file content from sandbox
7. **Editor Display**: Render content in Monaco editor
8. **Save Operation**: Write changes back to sandbox filesystem

---

## 📅 Implementation Phases

### Phase 1: Backend Infrastructure (Week 1-2)
**Goal**: Set up Daytona client and API endpoints

#### Tasks:
- [ ] Install Daytona SDK dependencies
- [ ] Create Daytona client configuration
- [ ] Design database schema for sandbox metadata
- [ ] Implement sandbox lifecycle management (create, connect, status)
- [ ] Create API routes for sandbox operations
- [ ] Add error handling and logging

#### Deliverables:
- `/api/sandbox/create` - Create new sandbox
- `/api/sandbox/connect` - Connect to existing sandbox
- `/api/sandbox/status` - Get sandbox state
- `/api/sandbox/[id]` - DELETE endpoint for sandbox cleanup
- `/api/projects/[id]` - DELETE endpoint for project + sandbox deletion
- Database migration for `project_sandboxes` table

---

### Phase 2: File System Integration (Week 2-3)
**Goal**: Read-only file system integration with Daytona

#### Tasks:
- [ ] Implement file tree fetching from sandbox (read-only)
- [ ] Create hierarchical folder structure parser
- [ ] Build file read API endpoint
- [ ] Add file type detection
- [ ] Implement caching for file tree
- [ ] Add error handling for file operations

#### Deliverables:
- `/api/sandbox/[id]/files/tree` - Get directory structure
- `/api/sandbox/[id]/files/read` - Read file content (read-only)
- File type detection utility
- Caching mechanism for file tree

---

### Phase 3: Frontend File Explorer & Project Management (Week 3-4)
**Goal**: Build read-only folder-based file explorer and add project deletion

#### Tasks:
- [ ] Refactor `file-explorer.tsx` to support folders
- [ ] Implement tree view with expand/collapse
- [ ] Add file/folder icons by type
- [ ] Add search/filter functionality
- [ ] Show loading states and error handling
- [ ] Implement file selection highlighting
- [ ] Add delete button to project cards on homepage
- [ ] Create delete confirmation dialog component
- [ ] Implement delete project action with sandbox cleanup
- [ ] Add optimistic UI updates for deletion
- [ ] Handle error cases with proper user feedback

#### Deliverables:
- Updated `FileExplorer` component with folder support
- `FileTreeNode` component for recursive rendering
- Loading skeletons for file operations
- Search/filter functionality
- Delete project button on homepage project cards
- Delete confirmation dialog component

---

### Phase 4: Content Viewer Integration (Week 4-5)
**Goal**: Display file content based on file type

#### Tasks:
- [ ] Install Monaco editor packages (`@monaco-editor/react`)
- [ ] Create `CodeViewer` component (read-only Monaco)
- [ ] Configure language support (Python, JS, TS, etc.)
- [ ] Implement syntax highlighting themes
- [ ] Add file content routing logic (Monaco vs existing MarkdownContent)
- [ ] Configure read-only mode for Monaco
- [ ] Theme synchronization with app theme

#### Deliverables:
- `CodeViewer` component with read-only Monaco
- File type router component (uses existing MarkdownContent)
- Language detection from file extension
- Theme synchronization

---

### Phase 5: Testing & Polish (Week 5-6)
**Goal**: Comprehensive testing and UX improvements

#### Tasks:
- [ ] Write unit tests for API routes
- [ ] Add integration tests for sandbox lifecycle
- [ ] Test file reading operations
- [ ] Performance optimization for large file trees
- [ ] Error boundary implementation
- [ ] Loading state improvements
- [ ] Documentation and code comments

#### Deliverables:
- Test suite with 80%+ coverage
- Performance benchmarks
- Error handling guide
- User documentation

---

## 🔧 Technical Specifications

### Daytona Client Setup

Based on the official Daytona TypeScript SDK documentation:

```typescript
// lib/daytona/client.ts
import { Daytona, type DaytonaConfig } from '@daytonaio/sdk';

let daytonaClient: Daytona | null = null;

export function getDaytonaClient(): Daytona {
  if (!daytonaClient) {
    const config: DaytonaConfig = {
      apiKey: process.env.DAYTONA_API_KEY,
      apiUrl: process.env.DAYTONA_API_URL || 'https://app.daytona.io/api',
      target: process.env.DAYTONA_TARGET || 'us',
    };
    
    daytonaClient = new Daytona(config);
  }
  
  return daytonaClient;
}

// Example usage for sandbox operations
export async function createSandbox(projectId: number) {
  const daytona = getDaytonaClient();
  
  const sandbox = await daytona.create({
    snapshot: 'default-snapshot', // or specify custom snapshot
    labels: {
      projectId: projectId.toString(),
    },
    autoStopInterval: 60, // minutes
    autoArchiveInterval: 7 * 24 * 60, // 7 days
  }, { timeout: 60 });
  
  return sandbox;
}

export async function getSandbox(sandboxId: string) {
  const daytona = getDaytonaClient();
  return await daytona.get(sandboxId);
}

export async function deleteSandbox(sandboxId: string) {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  await daytona.delete(sandbox, 60); // 60 second timeout
}

export async function startSandbox(sandboxId: string) {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  await daytona.start(sandbox, 60); // 60 second timeout
}

// File system operations through sandbox.fs
export async function readFile(sandboxId: string, filePath: string): Promise<string> {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  
  // Use sandbox.fs.downloadFile to read content
  const buffer = await sandbox.fs.downloadFile(filePath);
  return buffer.toString('utf-8');
}

export async function listFiles(sandboxId: string, path: string) {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  
  // Use sandbox.fs.listFiles to get directory contents
  return await sandbox.fs.listFiles(path);
}

export async function getWorkDir(sandboxId: string): Promise<string> {
  const daytona = getDaytonaClient();
  const sandbox = await daytona.get(sandboxId);
  
  // Get sandbox working directory
  return await sandbox.getWorkDir();
}
```

### Environment Variables

```bash
# .env.local
DAYTONA_API_KEY=your-api-key-here
DAYTONA_API_URL=https://app.daytona.io/api
DAYTONA_TARGET=us
```

---

### Database Schema

#### What We Store in PostgreSQL

**Important**: We only store **metadata** about sandboxes in our database. The actual files, code, and file system content live entirely in the Daytona sandbox. We never duplicate or store file contents in PostgreSQL.

**Stored Data:**
- ✅ Sandbox ID (reference to Daytona sandbox)
- ✅ Project-to-Sandbox mapping
- ✅ Sandbox state (pending, running, stopped, error)
- ✅ Resource configuration (CPU, memory, disk)
- ✅ Timestamps (created, updated, last accessed)
- ✅ Error messages (if sandbox fails)

**NOT Stored:**
- ❌ File contents (stored in Daytona sandbox only)
- ❌ File tree structure (fetched from Daytona on-demand)
- ❌ Terminal history (not implemented)
- ❌ Editor state (kept in browser state)

#### Migration SQL

```sql
-- Add to db/migrations/
CREATE TABLE project_sandboxes (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  sandbox_id VARCHAR(255) NOT NULL UNIQUE,
  sandbox_state VARCHAR(50) NOT NULL DEFAULT 'pending',
  daytona_snapshot VARCHAR(255),
  resources JSONB DEFAULT '{"cpu": 2, "memory": 4, "disk": 20}'::jsonb,
  workspace_path VARCHAR(500) DEFAULT '/workspace',
  error_message TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_accessed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  auto_stop_minutes INTEGER DEFAULT 60,
  
  CONSTRAINT unique_project_sandbox UNIQUE(project_id)
);

-- Indexes for performance
CREATE INDEX idx_project_sandboxes_project_id ON project_sandboxes(project_id);
CREATE INDEX idx_project_sandboxes_sandbox_id ON project_sandboxes(sandbox_id);
CREATE INDEX idx_project_sandboxes_state ON project_sandboxes(sandbox_state);

-- Add sandbox_id to projects table for quick lookup
ALTER TABLE projects ADD COLUMN sandbox_id VARCHAR(255);
ALTER TABLE projects ADD CONSTRAINT fk_projects_sandbox 
  FOREIGN KEY (sandbox_id) REFERENCES project_sandboxes(sandbox_id);
```

#### Field Descriptions

| Field | Type | Purpose | Example |
|-------|------|---------|---------|
| `id` | SERIAL | Primary key | 1 |
| `project_id` | INTEGER | Links to projects table | 42 |
| `sandbox_id` | VARCHAR(255) | Daytona sandbox identifier | "sb_abc123xyz" |
| `sandbox_state` | VARCHAR(50) | Current state | "running", "stopped", "error" |
| `daytona_snapshot` | VARCHAR(255) | Snapshot used for creation | "node-18-ubuntu" |
| `resources` | JSONB | Allocated resources | `{"cpu": 2, "memory": 4, "disk": 20}` |
| `workspace_path` | VARCHAR(500) | Working directory in sandbox | "/workspace" |
| `error_message` | TEXT | Error details if failed | "Failed to start: timeout" |
| `created_at` | TIMESTAMP | When sandbox was created | "2025-10-11 10:30:00" |
| `updated_at` | TIMESTAMP | Last metadata update | "2025-10-11 11:45:00" |
| `last_accessed_at` | TIMESTAMP | Last user interaction | "2025-10-11 12:00:00" |
| `auto_stop_minutes` | INTEGER | Auto-stop after inactivity | 60 |

### TypeScript Types

```typescript
// lib/types/sandbox.ts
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
  env_vars: Record<string, string>;
  ports: number[];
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
```

---

## 🔌 API Design

### Project Management

#### DELETE `/api/projects/[projectId]`
Delete a project and its associated sandbox.

**Request Query:**
- `userId`: Number - ID of the user (for authorization)

**Response:**
```typescript
{
  success: boolean;
  message?: string;
  error?: string;
}
```

**Behavior:**
1. Verify user owns the project
2. Fetch associated sandbox ID from database
3. Delete sandbox from Daytona (if exists)
4. Delete sandbox metadata from database
5. Delete project from database (cascade deletes threads)
6. Return success response

---

### Sandbox Management

#### POST `/api/sandbox/create`
Create a new sandbox for a project.

**Request Body:**
```typescript
{
  projectId: number;
  snapshot?: string;
  resources?: {
    cpu?: number;
    memory?: number;
    disk?: number;
  };
  envVars?: Record<string, string>;
}
```

**Response:**
```typescript
{
  success: boolean;
  sandbox?: SandboxMetadata;
  error?: string;
}
```

#### GET `/api/sandbox/[sandboxId]/status`
Get current sandbox status.

**Response:**
```typescript
{
  success: boolean;
  status: 'pending' | 'starting' | 'running' | 'stopping' | 'stopped' | 'error';
  sandbox?: SandboxMetadata;
}
```

#### DELETE `/api/sandbox/[sandboxId]`
Delete sandbox from Daytona and remove metadata from database.

**Response:**
```typescript
{
  success: boolean;
  error?: string;
}
```



---

### File Operations

#### GET `/api/sandbox/[sandboxId]/files/tree?path=/`
Get directory structure.

**Response:**
```typescript
{
  success: boolean;
  tree?: FileNode;
  error?: string;
}
```

#### GET `/api/sandbox/[sandboxId]/files/read?path=/path/to/file`
Read file content (read-only).

**Response:**
```typescript
{
  success: boolean;
  content?: string;
  fileType?: 'code' | 'text' | 'markdown' | 'binary';
  language?: string; // For code files
  size?: number;
  error?: string;
}
```

---

## 🎨 Frontend Components

### Component Structure

```
components/
├── sandbox/
│   ├── sandbox-provider.tsx       # Context for sandbox state
│   ├── sandbox-status.tsx         # Status indicator
│   └── sandbox-manager.tsx        # Lifecycle controls
├── viewer/
│   ├── code-viewer.tsx            # Read-only Monaco viewer
│   ├── file-content-router.tsx    # Routes to appropriate viewer
│   └── viewer-toolbar.tsx         # Copy, download actions
│   # Note: Use existing MarkdownContent component for .md/.txt files
├── file-system/
│   ├── file-tree.tsx              # Folder-based explorer
│   ├── file-tree-node.tsx         # Recursive tree node
│   └── file-search.tsx            # Search files
└── homepage/
    ├── project-card.tsx           # Updated with delete button
    ├── delete-project-dialog.tsx  # Confirmation dialog
    └── delete-project-button.tsx  # Delete action button
```

### Key Components

#### 1. SandboxProvider
Manages sandbox lifecycle and provides context to child components.

```tsx
interface SandboxContextValue {
  sandbox: SandboxMetadata | null;
  isLoading: boolean;
  error: string | null;
  createSandbox: (projectId: number) => Promise<void>;
  startSandbox: () => Promise<void>;
  stopSandbox: () => Promise<void>;
  deleteSandbox: () => Promise<void>;
  refreshStatus: () => Promise<void>;
}
```

#### 2. FileTree
Hierarchical file explorer with folder support (read-only).

```tsx
interface FileTreeProps {
  sandboxId: string;
  onFileSelect: (path: string) => void;
  selectedPath?: string;
  isLoading?: boolean;
}
```

Features:
- Expand/collapse folders
- File/folder icons by type
- Search and filter
- Loading states
- Selection highlighting

#### 3. CodeViewer
Read-only Monaco editor for code files.

```tsx
interface CodeViewerProps {
  content: string;
  language: string;
  fileName: string;
  theme?: 'vs-dark' | 'vs-light';
}
```

Features:
- Syntax highlighting for all languages
- Read-only mode (no editing)
- Line numbers
- Minimap
- Find in file
- Copy to clipboard
- Theme synchronization

#### 4. FileContentRouter (uses existing MarkdownContent)
Routes file content to appropriate viewer.

```tsx
interface FileContentRouterProps {
  sandboxId: string;
  filePath: string;
}
```

Features:
- Detects file type from extension
- Routes to CodeViewer for code files (.js, .ts, .py, etc.)
- Routes to existing MarkdownContent for .md/.txt files
- Handles binary files with message
- Loading and error states

**Note:** We'll use the existing `MarkdownContent` component from `components/chat/markdown-content.tsx` for markdown and text files, no need to create a new TextViewer.

---

#### 5. DeleteProjectDialog
Confirmation dialog for project deletion.

```tsx
interface DeleteProjectDialogProps {
  projectId: number;
  projectName: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}
```

Features:
- Confirmation dialog with project name
- Warning message about permanent deletion
- Loading state during deletion
- Calls delete API endpoint
- Deletes both project and sandbox
- Error handling and display
- Success callback for UI refresh

#### 6. Updated ProjectCard
Project card with delete functionality.

```tsx
interface ProjectCardProps {
  project: Project;
  onDelete?: (projectId: number) => void;
}
```

Features:
- Delete icon button (trash icon)
- Opens confirmation dialog on click
- Shows loading state during deletion
- Optimistic UI update
- Error toast on failure

---

## 💾 State Management

### Zustand Stores

#### useSandboxStore
```typescript
interface SandboxStore {
  // State
  sandboxes: Map<number, SandboxMetadata>; // projectId -> sandbox
  currentSandboxId: string | null;
  isCreating: boolean;
  error: string | null;
  
  // Actions
  setSandbox: (projectId: number, sandbox: SandboxMetadata) => void;
  updateSandboxState: (sandboxId: string, state: string) => void;
  removeSandbox: (projectId: number) => void;
  setCurrentSandbox: (sandboxId: string) => void;
  setError: (error: string | null) => void;
}
```

#### useFileSystemStore
```typescript
interface FileSystemStore {
  // State
  fileTree: Map<string, FileNode>; // sandboxId -> tree
  selectedFilePath: string | null;
  fileContent: Map<string, string>; // path -> content
  expandedFolders: Set<string>;
  
  // Actions
  setFileTree: (sandboxId: string, tree: FileNode) => void;
  selectFile: (path: string) => void;
  setFileContent: (path: string, content: string) => void;
  toggleFolder: (path: string) => void;
  clearFileContent: () => void;
}
```

#### useViewerStore
```typescript
interface ViewerStore {
  // State
  fontSize: number;
  theme: 'vs-dark' | 'vs-light';
  minimap: boolean;
  lineNumbers: boolean;
  wordWrap: 'on' | 'off';
  
  // Actions
  setViewerConfig: (config: Partial<ViewerConfig>) => void;
  setTheme: (theme: 'vs-dark' | 'vs-light') => void;
}
```

---

## �️ Project Deletion Feature

### Overview
Users can delete projects from the homepage. Deletion cascades to remove:
1. Project metadata from database
2. Associated sandbox from Daytona
3. Project threads (via foreign key cascade)
4. Sandbox metadata from database

### User Flow
```
1. User hovers over project card
2. Delete icon (trash) appears
3. User clicks delete icon
4. Confirmation dialog opens with:
   - Project name
   - Warning: "This action cannot be undone"
   - "Delete Sandbox and Project data will be permanently removed"
5. User confirms deletion
6. Loading state shows
7. Backend process:
   a. Verify user owns project
   b. Fetch sandbox_id from project_sandboxes
   c. Call Daytona API to delete sandbox
   d. Delete sandbox metadata from database
   e. Delete project from database (cascades to threads)
8. Success: Project card removed from UI
9. Error: Toast notification with error message
```

### Implementation Details

#### Backend - DELETE `/api/projects/[projectId]`

```typescript
// app/api/projects/[projectId]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/auth-options';
import { db } from '@/lib/db';
import { getDaytonaClient } from '@/lib/daytona/client';

export async function DELETE(
  request: NextRequest,
  { params }: { params: { projectId: string } }
) {
  try {
    // Authenticate user
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const projectId = parseInt(params.projectId);
    const userId = parseInt(session.user.id);

    // Verify project ownership
    const project = await db.query(
      'SELECT id, user_id, name FROM projects WHERE id = $1',
      [projectId]
    );

    if (!project.rows[0]) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }

    if (project.rows[0].user_id !== userId) {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Get associated sandbox
    const sandboxResult = await db.query(
      'SELECT sandbox_id FROM project_sandboxes WHERE project_id = $1',
      [projectId]
    );

    // Delete sandbox from Daytona (if exists)
    if (sandboxResult.rows[0]?.sandbox_id) {
      try {
        const daytonaClient = getDaytonaClient();
        const sandbox = await daytonaClient.get(sandboxResult.rows[0].sandbox_id);
        await daytonaClient.delete(sandbox, 60); // Pass timeout parameter
      } catch (error) {
        console.error('Failed to delete Daytona sandbox:', error);
        // Continue with database cleanup even if Daytona deletion fails
      }
    }

    // Delete sandbox metadata (will cascade if foreign key exists)
    await db.query(
      'DELETE FROM project_sandboxes WHERE project_id = $1',
      [projectId]
    );

    // Delete project (will cascade to project_threads)
    await db.query('DELETE FROM projects WHERE id = $1', [projectId]);

    return NextResponse.json({
      success: true,
      message: 'Project and sandbox deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting project:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to delete project' },
      { status: 500 }
    );
  }
}
```

#### Frontend - DeleteProjectDialog Component

```tsx
// components/homepage/delete-project-dialog.tsx
'use client';

import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';

interface DeleteProjectDialogProps {
  projectId: number;
  projectName: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function DeleteProjectDialog({
  projectId,
  projectName,
  isOpen,
  onClose,
  onSuccess,
}: DeleteProjectDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
      });

      const data = await response.json();

      if (data.success) {
        toast.success('Project deleted successfully');
        onSuccess();
        onClose();
      } else {
        toast.error(data.error || 'Failed to delete project');
      }
    } catch (error) {
      console.error('Error deleting project:', error);
      toast.error('Failed to delete project');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={onClose}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Project?</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete <strong>{projectName}</strong>?
            <br />
            <br />
            This will permanently delete:
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>The project and all its data</li>
              <li>The associated Daytona sandbox</li>
              <li>All conversation threads</li>
              <li>All files in the sandbox</li>
            </ul>
            <br />
            <strong className="text-destructive">
              This action cannot be undone.
            </strong>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleDelete}
            disabled={isDeleting}
            className="bg-destructive hover:bg-destructive/90"
          >
            {isDeleting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Deleting...
              </>
            ) : (
              'Delete Project'
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

#### Frontend - Updated ProjectCard Component

```tsx
// components/shared/project-card.tsx (additions)
'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DeleteProjectDialog } from '@/components/homepage/delete-project-dialog';

export function ProjectCard({ project, onDelete }: ProjectCardProps) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  const handleDeleteSuccess = () => {
    onDelete?.(project.id);
  };

  return (
    <Card>
      {/* Existing card content */}
      
      {/* Add delete button in top-right corner */}
      <Button
        variant="ghost"
        size="icon"
        className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setShowDeleteDialog(true);
        }}
      >
        <Trash2 className="h-4 w-4 text-destructive" />
      </Button>

      <DeleteProjectDialog
        projectId={project.id}
        projectName={project.name}
        isOpen={showDeleteDialog}
        onClose={() => setShowDeleteDialog(false)}
        onSuccess={handleDeleteSuccess}
      />
    </Card>
  );
}
```

### Database Cascade Behavior

```sql
-- Ensure proper cascade on delete
ALTER TABLE project_sandboxes
  DROP CONSTRAINT IF EXISTS project_sandboxes_project_id_fkey,
  ADD CONSTRAINT project_sandboxes_project_id_fkey
    FOREIGN KEY (project_id)
    REFERENCES projects(id)
    ON DELETE CASCADE;

ALTER TABLE project_threads
  DROP CONSTRAINT IF EXISTS project_threads_project_id_fkey,
  ADD CONSTRAINT project_threads_project_id_fkey
    FOREIGN KEY (project_id)
    REFERENCES projects(id)
    ON DELETE CASCADE;
```

### Error Handling

| Scenario | Behavior |
|----------|----------|
| User doesn't own project | Return 403 Forbidden |
| Project doesn't exist | Return 404 Not Found |
| Daytona sandbox delete fails | Continue with database cleanup, log error |
| Database delete fails | Return 500 error, show toast |
| Network error | Show error toast, don't remove from UI |

### Security Checklist
- [x] Verify user authentication
- [x] Verify project ownership
- [x] Prevent CSRF attacks (Next.js built-in)
- [x] Rate limit delete requests
- [x] Audit log deletions (optional)

---

## �🔒 Security Considerations

### Authentication
- Verify user owns project before sandbox operations
- Use NextAuth session for API route protection
- Implement sandbox access tokens with expiry

### Sandbox Isolation
- One sandbox per project (no sharing)
- Network isolation between sandboxes
- Resource limits (CPU, memory, disk)
- Auto-stop after inactivity (default 60 min)

### File Operations
- Path traversal protection
- File size limits (max 10MB per file for viewing)
- Read-only access (no write operations)
- Binary file detection and handling

---

## 🧪 Testing Strategy

### Unit Tests
- Daytona client wrapper functions
- File tree parsing logic
- File type detection utilities
- State management stores

### Integration Tests
- Sandbox lifecycle (create, connect, status)
- File reading operations
- File tree fetching
- Content routing logic

### E2E Tests
- Open project → Create sandbox → Load file tree
- Click file → Load content → Display in viewer
- Navigate folder structure
- Search for files
- Switch between files

### Performance Tests
- File tree loading for large projects (1000+ files)
- Monaco viewer with large files (10MB)
- File content fetching latency
- Concurrent file operations

---

## 🔄 Migration Path

### Phase 1: Parallel Operation
- Keep existing flat file system
- Add sandbox integration as opt-in feature
- Toggle between old and new file explorer
- Monitor stability and performance

### Phase 2: Gradual Rollout
- Enable sandbox for new projects by default
- Migrate existing projects on user request
- Provide migration tool for bulk conversion

### Phase 3: Full Migration
- Remove legacy file system code
- Make sandbox mandatory for all projects
- Archive old file storage

---

## 📊 Success Metrics

### Performance
- Sandbox creation time < 30 seconds
- File tree loading < 2 seconds for 1000 files
- File read latency < 500ms
- Content viewer render time < 1 second

### Reliability
- Sandbox connection success rate > 99%
- File read operation success rate > 99%
- File tree loading reliability > 99.5%

### User Experience
- Time to first file view < 5 seconds
- Smooth folder expand/collapse
- Instant file selection feedback
- Clear loading states

---

## 🚀 Next Steps

1. **Review and Approval**: Share this plan with team for feedback
2. **Environment Setup**: Configure Daytona server and credentials
3. **Prototype**: Build minimal POC with sandbox + Monaco
4. **Iteration**: Implement phases incrementally
5. **Testing**: Comprehensive testing at each phase
6. **Documentation**: User guides and API docs
7. **Launch**: Gradual rollout to users

---

## 📚 References

- [Daytona Documentation](https://www.daytona.io/docs)
- [Daytona TypeScript SDK](./DaytonaDocs/Daytona.md)
- [Daytona FileSystem API](./DaytonaDocs/FileSystem.md)
- [Daytona Sandbox API](./DaytonaDocs/Sandbox.md)
- [Monaco Editor](https://microsoft.github.io/monaco-editor/)
- [Monaco React](https://github.com/suren-atoyan/monaco-react)
- [Next.js API Routes](https://nextjs.org/docs/app/building-your-application/routing/route-handlers)
- [Zustand State Management](https://docs.pmnd.rs/zustand)
- [React Markdown](https://github.com/remarkjs/react-markdown)

---

**Document Owner**: Development Team  
**Last Updated**: October 11, 2025  
**Next Review**: End of Phase 1
