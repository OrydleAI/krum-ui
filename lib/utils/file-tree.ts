/**
 * File Tree Utilities
 * Helper functions for managing file trees from Daytona sandboxes
 */

import { FileNode } from '@/lib/types/sandbox';
import {
  Folder,
  FolderOpen,
  File,
  FileText,
  FileCode,
  Image,
  Settings,
  Braces,
  Lock,
  ScrollText,
  GitBranch,
  type LucideIcon,
} from 'lucide-react';

// Shared icon component map — keyed by the strings returned from getFileIcon / getFolderIcon
export const iconComponents: Record<string, LucideIcon> = {
  'folder': Folder,
  'folder-open': FolderOpen,
  'file': File,
  'file-text': FileText,
  'code': FileCode,
  'javascript': FileCode,
  'typescript': FileCode,
  'react': FileCode,
  'image': Image,
  'settings': Settings,
  'braces': Braces,
  'lock': Lock,
  'scroll-text': ScrollText,
  'git-branch': GitBranch,
};

/**
 * Sort file nodes: folders first, then alphabetically
 */
export function sortFileNodes(nodes: FileNode[]): FileNode[] {
  return nodes.sort((a, b) => {
    // Folders come before files
    if (a.type === 'folder' && b.type === 'file') return -1;
    if (a.type === 'file' && b.type === 'folder') return 1;
    
    // Alphabetical order within same type
    return a.name.localeCompare(b.name, undefined, { 
      numeric: true, 
      sensitivity: 'base' 
    });
  });
}

/**
 * Build hierarchical tree from flat file list, returning children directly
 */
export function buildFileTreeArray(files: FileNode[], basePath: string): FileNode[] {
  const root = buildFileTree(files, basePath);
  return root.children || [];
}

/**
 * Build hierarchical tree from flat file list with full paths
 */
export function buildFileTree(files: FileNode[], basePath: string): FileNode {
  // Normalize base path
  const normalizedBasePath = basePath.replace(/\/+$/, '').replace(/\/+/g, '/');
  
  const root: FileNode = {
    name: normalizedBasePath.split('/').pop() || 'root',
    path: normalizedBasePath,
    type: 'folder',
    children: [],
    isExpanded: true, // Auto-expand root
  };

  // Create a map for quick lookup - use this to prevent duplicates
  const nodeMap = new Map<string, FileNode>();
  nodeMap.set(normalizedBasePath, root);

  // Sort files first
  const sortedFiles = sortFileNodes(files);

  // Build tree structure
  for (const file of sortedFiles) {
    // Normalize file path
    const normalizedFilePath = file.path.replace(/\/+/g, '/');
    
    // Skip if it's the base path itself or already exists
    if (normalizedFilePath === normalizedBasePath || nodeMap.has(normalizedFilePath)) {
      continue;
    }

    // Extract relative path from base
    let relativePath = normalizedFilePath;
    if (normalizedFilePath.startsWith(normalizedBasePath + '/')) {
      relativePath = normalizedFilePath.substring(normalizedBasePath.length + 1);
    }

    // Split path into parts
    const pathParts = relativePath.split('/').filter(p => p);
    
    // Build path progressively, creating intermediate directories as needed
    let currentPath = normalizedBasePath;
    
    for (let i = 0; i < pathParts.length; i++) {
      const part = pathParts[i];
      const isLastPart = i === pathParts.length - 1;
      const newPath = `${currentPath}/${part}`;
      
      // Check if node already exists
      if (!nodeMap.has(newPath)) {
        // Create new node
        const newNode: FileNode = {
          name: part,
          path: newPath,
          type: isLastPart ? file.type : 'folder',
          size: isLastPart ? file.size : undefined,
          modified: isLastPart ? file.modified : undefined,
          children: (isLastPart && file.type === 'file') ? undefined : [],
          isExpanded: false,
        };
        
        // Add to parent's children
        const parent = nodeMap.get(currentPath);
        if (parent && parent.children) {
          parent.children.push(newNode);
        }
        
        // Add to map
        nodeMap.set(newPath, newNode);
      }
      
      currentPath = newPath;
    }
  }

  // Sort children recursively
  const sortChildren = (node: FileNode) => {
    if (node.children && node.children.length > 0) {
      node.children = sortFileNodes(node.children);
      node.children.forEach(sortChildren);
    }
  };
  sortChildren(root);

  return root;
}

/**
 * Flatten tree to array for searching
 */
export function flattenFileTree(node: FileNode): FileNode[] {
  const result: FileNode[] = [node];
  
  if (node.children) {
    for (const child of node.children) {
      result.push(...flattenFileTree(child));
    }
  }
  
  return result;
}

/**
 * Search file tree by name or path
 */
export function searchFileTree(
  node: FileNode,
  query: string
): FileNode[] {
  const lowerQuery = query.toLowerCase();
  const allNodes = flattenFileTree(node);
  
  return allNodes.filter(n => 
    n.name.toLowerCase().includes(lowerQuery) ||
    n.path.toLowerCase().includes(lowerQuery)
  );
}

/**
 * Find node by path in tree
 */
export function findNodeByPath(
  root: FileNode,
  targetPath: string
): FileNode | null {
  if (root.path === targetPath) {
    return root;
  }
  
  if (root.children) {
    for (const child of root.children) {
      const found = findNodeByPath(child, targetPath);
      if (found) return found;
    }
  }
  
  return null;
}

/**
 * Toggle folder expansion state
 */
export function toggleFolderExpansion(
  root: FileNode,
  targetPath: string
): FileNode {
  if (root.path === targetPath) {
    return { ...root, isExpanded: !root.isExpanded };
  }
  
  if (root.children) {
    return {
      ...root,
      children: root.children.map(child => 
        toggleFolderExpansion(child, targetPath)
      ),
    };
  }
  
  return root;
}

/**
 * Get file icon by extension (returns Lucide icon name)
 */
export function getFileIcon(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  
  // Return icon type identifier for Lucide icons
  const iconMap: Record<string, string> = {
    // JavaScript / TypeScript
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    jsx: 'react',
    ts: 'typescript',
    tsx: 'react',

    // Other languages
    py: 'code',
    rb: 'code',
    rs: 'code',
    go: 'code',
    java: 'code',
    c: 'code',
    cpp: 'code',
    h: 'code',
    cs: 'code',
    php: 'code',
    swift: 'code',
    kt: 'code',
    sh: 'code',
    bash: 'code',
    zsh: 'code',
    sql: 'code',
    
    // Web / Markup
    html: 'code',
    css: 'code',
    scss: 'code',
    less: 'code',
    vue: 'code',
    svelte: 'code',
    
    // Data / Config
    json: 'braces',
    jsonc: 'braces',
    xml: 'code',
    yaml: 'settings',
    yml: 'settings',
    env: 'settings',
    config: 'settings',
    ini: 'settings',
    toml: 'settings',
    
    // Images
    png: 'image',
    jpg: 'image',
    jpeg: 'image',
    gif: 'image',
    svg: 'image',
    ico: 'image',
    webp: 'image',
    
    // Docs / Text
    md: 'file-text',
    mdx: 'file-text',
    txt: 'file-text',
    csv: 'file-text',
    rst: 'file-text',
    
    // Misc
    gitignore: 'git-branch',
    dockerfile: 'settings',
    lock: 'lock',
    log: 'scroll-text',
  };
  
  return iconMap[ext] || 'file';
}

/**
 * Get folder icon (returns Lucide icon name)
 */
export function getFolderIcon(isExpanded: boolean): string {
  return isExpanded ? 'folder-open' : 'folder';
}

/**
 * Format file size
 */
export function formatFileSize(bytes?: number): string {
  if (!bytes) return '0 B';
  
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unitIndex = 0;
  
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  
  return `${size.toFixed(unitIndex > 0 ? 1 : 0)} ${units[unitIndex]}`;
}

/**
 * Check if file is editable based on extension
 */
export function isEditableFile(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  
  const editableExtensions = [
    // Code
    'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'cs',
    'go', 'rs', 'rb', 'php', 'swift', 'kt', 'scala',
    // Web
    'html', 'css', 'scss', 'less',
    // Config
    'json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'env',
    // Docs
    'md', 'txt',
    // Scripts
    'sh', 'bash', 'ps1', 'bat',
    // Data
    'sql', 'csv',
  ];
  
  return editableExtensions.includes(ext);
}

/**
 * Get file type for viewer routing
 */
export function getFileType(fileName: string): 'code' | 'text' | 'markdown' | 'binary' {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  
  if (['md', 'markdown'].includes(ext)) {
    return 'markdown';
  }
  
  if (['txt', 'log', 'csv', 'json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'env'].includes(ext)) {
    return 'text';
  }
  
  if (isEditableFile(fileName)) {
    return 'code';
  }
  
  return 'binary';
}

/**
 * Calculate tree statistics
 */
export function getTreeStats(node: FileNode): {
  totalFiles: number;
  totalFolders: number;
  totalSize: number;
} {
  let totalFiles = 0;
  let totalFolders = 0;
  let totalSize = 0;
  
  const traverse = (n: FileNode) => {
    if (n.type === 'file') {
      totalFiles++;
      totalSize += n.size || 0;
    } else {
      totalFolders++;
    }
    
    if (n.children) {
      n.children.forEach(traverse);
    }
  };
  
  traverse(node);
  
  return { totalFiles, totalFolders, totalSize };
}
