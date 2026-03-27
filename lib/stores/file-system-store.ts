/**
 * File System Store
 * Zustand store for managing sandbox file system state
 */

import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { enableMapSet } from 'immer';
import { FileNode, FileContent, FileType } from '@/lib/types/sandbox';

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

  // In-flight fetch tracking (folderPath -> boolean)
  inFlightByPath: Map<string, boolean>;
  
  // In-flight file content prefetch tracking (filePath -> boolean)
  inFlightFilesByPath: Map<string, boolean>;

  // File operations queue (for optimistic updates)
  pendingFileOperations: FileOperation[];

  // File content state
  openFiles: Map<string, FileContent>; // filePath -> content
  selectedFilePath: string | null;
  isLoadingFile: boolean;
  fileError: string | null;

  // UI state
  expandedFolders: Set<string>; // Set of expanded folder paths
  emptyFolders: Set<string>; // Set of folder paths known to be empty
  promotingPaths: Set<string>; // Set of file paths currently being promoted
  searchQuery: string;
  searchResults: FileNode[];

  // Actions
  setFileTree: (sandboxId: string, tree: FileNode) => void;
  setFileTreeSilently: (sandboxId: string, tree: FileNode) => void; // Update without loading state
  updateNodeChildren: (sandboxId: string, folderPath: string, children: FileNode[]) => void;
  setLoadingTree: (loading: boolean) => void;
  setTreeError: (error: string | null) => void;
  
  // In-flight tracking
  setInFlight: (path: string, inFlight: boolean) => void;
  setFileInFlight: (path: string, inFlight: boolean) => void;
  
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
  markFolderAsEmpty: (folderPath: string) => void;
  isFolderEmpty: (folderPath: string) => boolean;

  setSearchQuery: (query: string) => void;
  setSearchResults: (results: FileNode[]) => void;
  clearSearch: () => void;

  // Promotion actions
  promoteFileOptimistic: (sandboxId: string, filePath: string) => void;
  confirmPromotion: (filePath: string) => void;
  revertPromotion: (sandboxId: string, filePath: string) => void;

  clearSandbox: (sandboxId: string) => void;
  clearAll: () => void;
}

export const useFileSystemStore = create<FileSystemState>()(
  immer((set, get) => ({
    // Initial state
    fileTrees: new Map(),
    isLoadingTree: false,
    treeError: null,
    inFlightByPath: new Map(),
    inFlightFilesByPath: new Map(),
    pendingFileOperations: [],

    openFiles: new Map(),
    selectedFilePath: null,
    isLoadingFile: false,
    fileError: null,

    expandedFolders: new Set(),
    emptyFolders: new Set(),
    promotingPaths: new Set(),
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

    // Update children of a specific node by path
    updateNodeChildren: (sandboxId, folderPath, children) =>
      set((state) => {
        const tree = state.fileTrees.get(sandboxId);
        if (!tree) return;

        const updateNode = (node: FileNode): FileNode => {
          if (node.path === folderPath) {
            // Merge children to preserve deeply expanded subfolders when shallow fetching
            const oldChildren = node.children || [];
            const newChildren = children;

            const oldChildMap = new Map<string, FileNode>(
              oldChildren.map((c) => [c.path, c])
            );

            const mergedChildren = newChildren.map((newChild) => {
              const oldChild = oldChildMap.get(newChild.path);
              // If it's an existing folder, preserve its structure (children and expansion)
              if (oldChild && oldChild.type === 'folder' && newChild.type === 'folder') {
                return { 
                  ...newChild, 
                  children: oldChild.children,
                  isExpanded: oldChild.isExpanded 
                };
              }
              return newChild;
            });

            return { ...node, children: mergedChildren };
          }
          if (node.children) {
            return {
              ...node,
              children: node.children.map(updateNode),
            };
          }
          return node;
        };

        state.fileTrees.set(sandboxId, updateNode(tree));
      }),

    setLoadingTree: (loading) =>
      set((state) => {
        state.isLoadingTree = loading;
      }),

    setTreeError: (error) =>
      set((state) => {
        state.treeError = error;
      }),

    // In-flight tracking
    setInFlight: (path, inFlight) =>
      set((state) => {
        if (inFlight) {
          state.inFlightByPath.set(path, true);
        } else {
          state.inFlightByPath.delete(path);
        }
      }),

    setFileInFlight: (path, inFlight) =>
      set((state) => {
        if (inFlight) {
          state.inFlightFilesByPath.set(path, true);
        } else {
          state.inFlightFilesByPath.delete(path);
        }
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

    markFolderAsEmpty: (folderPath) =>
      set((state) => {
        state.emptyFolders.add(folderPath);
      }),

    isFolderEmpty: (folderPath) => {
      return get().emptyFolders.has(folderPath);
    },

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

    // Promotion actions
    promoteFileOptimistic: (sandboxId, filePath) =>
      set((state) => {
        state.promotingPaths.add(filePath);
        // Optimistically update the node's fileType in the tree
        const tree = state.fileTrees.get(sandboxId);
        if (!tree) return;
        const updateNode = (node: FileNode): FileNode => {
          if (node.path === filePath) {
            return { ...node, fileType: 'persistent' as FileType };
          }
          if (node.children) {
            return { ...node, children: node.children.map(updateNode) };
          }
          return node;
        };
        state.fileTrees.set(sandboxId, updateNode(tree));
      }),

    confirmPromotion: (filePath) =>
      set((state) => {
        state.promotingPaths.delete(filePath);
      }),

    revertPromotion: (sandboxId, filePath) =>
      set((state) => {
        state.promotingPaths.delete(filePath);
        // Revert the node's fileType back to temporary
        const tree = state.fileTrees.get(sandboxId);
        if (!tree) return;
        const updateNode = (node: FileNode): FileNode => {
          if (node.path === filePath) {
            return { ...node, fileType: 'temporary' as FileType };
          }
          if (node.children) {
            return { ...node, children: node.children.map(updateNode) };
          }
          return node;
        };
        state.fileTrees.set(sandboxId, updateNode(tree));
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
        state.promotingPaths.clear();
        state.inFlightByPath.clear();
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
