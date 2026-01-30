/**
 * File System Store
 * Zustand store for managing sandbox file system state
 */

import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { enableMapSet } from 'immer';
import { FileNode, FileContent } from '@/lib/types/sandbox';

// Enable Immer MapSet plugin for Map and Set support
enableMapSet();

/**
 * File operation for optimistic updates
 */
export interface FileOperation {
  type: 'add' | 'delete';
  path: string;
  nodeType: 'file' | 'folder';
  sandboxId: string;
  timestamp: number;
}

interface FileSystemState {
  // File tree state
  fileTrees: Map<string, FileNode>; // sandboxId -> root tree
  isLoadingTree: boolean;
  treeError: string | null;

  // File operations queue (for optimistic updates)
  pendingFileOperations: FileOperation[];

  // File content state
  openFiles: Map<string, FileContent>; // filePath -> content
  selectedFilePath: string | null;
  isLoadingFile: boolean;
  fileError: string | null;

  // UI state
  expandedFolders: Set<string>; // Set of expanded folder paths
  searchQuery: string;
  searchResults: FileNode[];

  // Actions
  setFileTree: (sandboxId: string, tree: FileNode) => void;
  setFileTreeSilently: (sandboxId: string, tree: FileNode) => void; // Update without loading state
  setLoadingTree: (loading: boolean) => void;
  setTreeError: (error: string | null) => void;
  
  // File operation queue actions
  queueFileOperation: (operation: Omit<FileOperation, 'timestamp'>) => void;
  clearFileOperations: (sandboxId?: string) => void;

  setFileContent: (filePath: string, content: FileContent) => void;
  selectFile: (filePath: string | null) => void;
  setLoadingFile: (loading: boolean) => void;
  setFileError: (error: string | null) => void;
  closeFile: (filePath: string) => void;
  closeAllFiles: () => void;

  toggleFolder: (folderPath: string) => void;
  expandFolder: (folderPath: string) => void;
  collapseFolder: (folderPath: string) => void;
  collapseAll: () => void;

  setSearchQuery: (query: string) => void;
  setSearchResults: (results: FileNode[]) => void;
  clearSearch: () => void;

  clearSandbox: (sandboxId: string) => void;
  clearAll: () => void;
}

export const useFileSystemStore = create<FileSystemState>()(
  immer((set) => ({
    // Initial state
    fileTrees: new Map(),
    isLoadingTree: false,
    treeError: null,
    pendingFileOperations: [],

    openFiles: new Map(),
    selectedFilePath: null,
    isLoadingFile: false,
    fileError: null,

    expandedFolders: new Set(),
    searchQuery: '',
    searchResults: [],

    // File tree actions
    setFileTree: (sandboxId, tree) =>
      set((state) => {
        state.fileTrees.set(sandboxId, tree);
      }),

    // Silent update - no loading state change (for optimistic updates)
    setFileTreeSilently: (sandboxId, tree) =>
      set((state) => {
        state.fileTrees.set(sandboxId, tree);
      }),

    setLoadingTree: (loading) =>
      set((state) => {
        state.isLoadingTree = loading;
      }),

    setTreeError: (error) =>
      set((state) => {
        state.treeError = error;
      }),

    // File operation queue actions
    queueFileOperation: (operation) =>
      set((state) => {
        state.pendingFileOperations.push({
          ...operation,
          timestamp: Date.now(),
        });
      }),

    clearFileOperations: (sandboxId) =>
      set((state) => {
        if (sandboxId) {
          state.pendingFileOperations = state.pendingFileOperations.filter(
            op => op.sandboxId !== sandboxId
          );
        } else {
          state.pendingFileOperations = [];
        }
      }),

    // File content actions
    setFileContent: (filePath, content) =>
      set((state) => {
        state.openFiles.set(filePath, content);
      }),

    selectFile: (filePath) =>
      set((state) => {
        state.selectedFilePath = filePath;
      }),

    setLoadingFile: (loading) =>
      set((state) => {
        state.isLoadingFile = loading;
      }),

    setFileError: (error) =>
      set((state) => {
        state.fileError = error;
      }),

    closeFile: (filePath) =>
      set((state) => {
        state.openFiles.delete(filePath);
        if (state.selectedFilePath === filePath) {
          state.selectedFilePath = null;
        }
      }),

    closeAllFiles: () =>
      set((state) => {
        state.openFiles.clear();
        state.selectedFilePath = null;
      }),

    // Folder expansion actions
    toggleFolder: (folderPath) =>
      set((state) => {
        if (state.expandedFolders.has(folderPath)) {
          state.expandedFolders.delete(folderPath);
        } else {
          state.expandedFolders.add(folderPath);
        }
      }),

    expandFolder: (folderPath) =>
      set((state) => {
        state.expandedFolders.add(folderPath);
      }),

    collapseFolder: (folderPath) =>
      set((state) => {
        state.expandedFolders.delete(folderPath);
      }),

    collapseAll: () =>
      set((state) => {
        state.expandedFolders.clear();
      }),

    // Search actions
    setSearchQuery: (query) =>
      set((state) => {
        state.searchQuery = query;
      }),

    setSearchResults: (results) =>
      set((state) => {
        state.searchResults = results;
      }),

    clearSearch: () =>
      set((state) => {
        state.searchQuery = '';
        state.searchResults = [];
      }),

    // Cleanup actions
    clearSandbox: (sandboxId) =>
      set((state) => {
        state.fileTrees.delete(sandboxId);
      }),

    clearAll: () =>
      set((state) => {
        state.fileTrees.clear();
        state.openFiles.clear();
        state.selectedFilePath = null;
        state.expandedFolders.clear();
        state.searchQuery = '';
        state.searchResults = [];
        state.treeError = null;
        state.fileError = null;
      }),
  }))
);

/**
 * Selector hooks for optimized re-renders
 */
export const useFileTree = (sandboxId: string) =>
  useFileSystemStore((state) => state.fileTrees.get(sandboxId));

export const useSelectedFile = () =>
  useFileSystemStore((state) => {
    const path = state.selectedFilePath;
    if (!path) return null;
    return state.openFiles.get(path);
  });

export const useIsFolderExpanded = (folderPath: string) =>
  useFileSystemStore((state) => state.expandedFolders.has(folderPath));
