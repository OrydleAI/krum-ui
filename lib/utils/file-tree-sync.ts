/**
 * File Tree Sync Utilities
 * Functions for optimistic file tree updates and tree comparison
 */

import { FileNode } from '@/lib/types/sandbox';
import { sortFileNodes } from './file-tree';

/**
 * File operation types that trigger tree updates
 */
export const FILE_OPERATION_TOOLS = [
  'write_file',
  'write_files',
  'edit_file',
  'edit_files',
  'file_edit',
  'file_write',
  'file_create',
  'create_files',
  'create_text_file',
  'create_file',
  'file_delete',
  'remove_file',
  'remove_files',
  'delete_file',
  'delete_files',
  'replace_in_file',
  'replace_in_files',
  'str_replace_editor',
  'directory_create',
  'create_directory',
  'directories_create',
  'mkdir',
  'file_replace_content',
] as const;

export type FileOperationTool = typeof FILE_OPERATION_TOOLS[number];

/**
 * Parsed file operation from a tool call
 */
export interface FileOperation {
  type: 'add' | 'delete';
  path: string;
  nodeType: 'file' | 'folder';
}

/**
 * Check if a tool name is a file operation
 */
export function isFileOperationTool(toolName: string): toolName is FileOperationTool {
  const normalized = (toolName || '').toLowerCase().trim();
  if (FILE_OPERATION_TOOLS.includes(normalized as FileOperationTool)) {
    return true;
  }
  return /(write|edit|create|delete|remove|replace).*(file|files|directory|directories|mkdir)/.test(
    normalized,
  );
}

/**
 * Parse file operation from tool call
 * Handles both object args and JSON string args (OpenAI format)
 */
export function parseFileOperation(
  toolName: string,
  args: Record<string, any> | string
): FileOperation | null {
  const normalizedToolName = (toolName || '').toLowerCase().trim();
  if (!isFileOperationTool(normalizedToolName)) {
    return null;
  }

  // Parse args if it's a JSON string (OpenAI format uses function.arguments as string)
  let parsedArgs: Record<string, any> = {};
  if (typeof args === 'string') {
    try {
      parsedArgs = JSON.parse(args);
    } catch {
      return null;
    }
  } else if (args && typeof args === 'object') {
    parsedArgs = args;
  } else {
    return null;
  }

  // Extract file path from args (different tools use different arg names)
  const filePathFromArray =
    Array.isArray(parsedArgs.files) && parsedArgs.files.length > 0
      ? (
        typeof parsedArgs.files[0] === 'string'
          ? parsedArgs.files[0]
          : (parsedArgs.files[0] && typeof parsedArgs.files[0] === 'object' && typeof parsedArgs.files[0].path === 'string')
            ? parsedArgs.files[0].path
            : null
      )
      : null;
  const pathsArrayValue =
    Array.isArray(parsedArgs.paths) && parsedArgs.paths.length > 0
      ? parsedArgs.paths[0]
      : null;
  const filePathFromPathsArray =
    typeof pathsArrayValue === 'string'
      ? pathsArrayValue
      : (pathsArrayValue && typeof pathsArrayValue === 'object' && typeof (pathsArrayValue as any).path === 'string')
        ? (pathsArrayValue as any).path
        : null;
  const filePath =
    parsedArgs.file_path ||
    parsedArgs.filePath ||
    parsedArgs.path ||
    parsedArgs.target_path ||
    parsedArgs.targetPath ||
    parsedArgs.filepath ||
    parsedArgs.target_file ||
    parsedArgs.filename ||
    parsedArgs.file_name ||
    parsedArgs.file ||
    parsedArgs.output_path ||
    parsedArgs.directory ||
    parsedArgs.dir ||
    parsedArgs.directories?.[0] ||
    filePathFromArray;
  
  const resolvedPath =
    (typeof filePath === 'string' && filePath) ||
    filePathFromPathsArray;

  if (!resolvedPath || typeof resolvedPath !== 'string') {
    return null;
  }

  // Determine operation type
  const isDelete = normalizedToolName.includes('delete') || normalizedToolName.includes('remove');
  const isDirectory =
    normalizedToolName.includes('directory') ||
    normalizedToolName.includes('directories') ||
    normalizedToolName.includes('mkdir');

  return {
    type: isDelete ? 'delete' : 'add',
    path: resolvedPath,
    nodeType: isDirectory ? 'folder' : 'file',
  };
}

/**
 * Deep clone a file tree
 */
export function cloneTree(node: FileNode): FileNode {
  return {
    ...node,
    children: node.children?.map(cloneTree),
  };
}

/**
 * Apply an optimistic add operation to the tree
 * Creates intermediate directories as needed
 */
export function applyOptimisticAdd(
  tree: FileNode,
  filePath: string,
  nodeType: 'file' | 'folder'
): FileNode {
  const newTree = cloneTree(tree);
  const rootPath = newTree.path.replace(/\/+$/, '');
  
  // Normalize file path
  let normalizedPath = filePath.replace(/\/+/g, '/');
  
  // Make path relative to root if it starts with root path
  let relativePath = normalizedPath;
  if (normalizedPath.startsWith(rootPath + '/')) {
    relativePath = normalizedPath.substring(rootPath.length + 1);
  } else if (normalizedPath.startsWith(rootPath)) {
    relativePath = normalizedPath.substring(rootPath.length);
  }
  
  // If path starts with /, remove it for relative processing
  if (relativePath.startsWith('/')) {
    relativePath = relativePath.substring(1);
  }

  const pathParts = relativePath.split('/').filter(p => p);
  
  if (pathParts.length === 0) {
    return newTree;
  }

  // Build path progressively
  let currentNode = newTree;
  let currentPath = rootPath;

  for (let i = 0; i < pathParts.length; i++) {
    const part = pathParts[i];
    const isLastPart = i === pathParts.length - 1;
    const newPath = `${currentPath}/${part}`;
    
    // Initialize children array if needed
    if (!currentNode.children) {
      currentNode.children = [];
    }
    
    // Check if node already exists
    let existingNode = currentNode.children.find(child => child.path === newPath);
    
    if (!existingNode) {
      // Create new node
      const newNode: FileNode = {
        name: part,
        path: newPath,
        type: isLastPart ? nodeType : 'folder',
        children: (isLastPart && nodeType === 'file') ? undefined : [],
        isExpanded: false,
      };
      
      currentNode.children.push(newNode);
      
      // Sort children after adding
      currentNode.children = sortFileNodes(currentNode.children);
      
      existingNode = newNode;
    }
    
    currentNode = existingNode;
    currentPath = newPath;
  }
  
  return newTree;
}

/**
 * Apply an optimistic delete operation to the tree
 */
export function applyOptimisticDelete(
  tree: FileNode,
  filePath: string
): FileNode {
  const newTree = cloneTree(tree);
  
  // Normalize path
  const normalizedPath = filePath.replace(/\/+/g, '/');
  
  // Find and remove the node
  const removeNode = (node: FileNode): boolean => {
    if (!node.children) return false;
    
    const index = node.children.findIndex(child => child.path === normalizedPath);
    
    if (index !== -1) {
      node.children.splice(index, 1);
      return true;
    }
    
    // Recursively check children
    for (const child of node.children) {
      if (removeNode(child)) {
        return true;
      }
    }
    
    return false;
  };
  
  removeNode(newTree);
  
  return newTree;
}

/**
 * Extract all file paths from a tree into a Set
 */
export function extractTreePaths(node: FileNode): Set<string> {
  const paths = new Set<string>();
  
  const traverse = (n: FileNode) => {
    paths.add(n.path);
    if (n.children) {
      n.children.forEach(traverse);
    }
  };
  
  traverse(node);
  return paths;
}

/**
 * Compare two trees by their paths (shallow comparison)
 * Returns true if trees have the same structure
 */
export function treesMatch(tree1: FileNode | null, tree2: FileNode | null): boolean {
  if (!tree1 && !tree2) return true;
  if (!tree1 || !tree2) return false;
  
  const paths1 = extractTreePaths(tree1);
  const paths2 = extractTreePaths(tree2);
  
  if (paths1.size !== paths2.size) return false;
  
  for (const path of paths1) {
    if (!paths2.has(path)) return false;
  }
  
  return true;
}

/**
 * Get the difference between two trees
 */
export function getTreeDiff(
  oldTree: FileNode | null, 
  newTree: FileNode | null
): { added: string[]; removed: string[] } {
  const oldPaths = oldTree ? extractTreePaths(oldTree) : new Set<string>();
  const newPaths = newTree ? extractTreePaths(newTree) : new Set<string>();
  
  const added: string[] = [];
  const removed: string[] = [];
  
  for (const path of newPaths) {
    if (!oldPaths.has(path)) {
      added.push(path);
    }
  }
  
  for (const path of oldPaths) {
    if (!newPaths.has(path)) {
      removed.push(path);
    }
  }
  
  return { added, removed };
}
