/**
 * File Tree Utilities
 * Helper functions for managing file trees from Daytona sandboxes
 */

import { FileNode } from '@/lib/types/sandbox';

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
 * Build hierarchical tree from flat file list
 */
export function buildFileTree(files: FileNode[], basePath: string): FileNode {
  const root: FileNode = {
    name: basePath.split('/').pop() || 'root',
    path: basePath,
    type: 'folder',
    children: [],
    isExpanded: false,
  };

  // Create a map for quick lookup
  const nodeMap = new Map<string, FileNode>();
  nodeMap.set(basePath, root);

  // Sort files first
  const sortedFiles = sortFileNodes(files);

  // Build tree structure
  for (const file of sortedFiles) {
    const parentPath = file.path.substring(0, file.path.lastIndexOf('/'));
    const parent = nodeMap.get(parentPath) || root;

    if (!parent.children) {
      parent.children = [];
    }

    const node: FileNode = {
      ...file,
      children: file.type === 'folder' ? [] : undefined,
      isExpanded: false,
    };

    parent.children.push(node);
    nodeMap.set(file.path, node);
  }

  // Sort children recursively
  const sortChildren = (node: FileNode) => {
    if (node.children) {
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
 * Get file icon by extension
 */
export function getFileIcon(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  
  const iconMap: Record<string, string> = {
    // Documents
    md: '📝',
    txt: '📄',
    pdf: '📕',
    doc: '📘',
    docx: '📘',
    
    // Code files
    js: '🟨',
    jsx: '⚛️',
    ts: '🔷',
    tsx: '⚛️',
    py: '🐍',
    java: '☕',
    cpp: '⚙️',
    c: '⚙️',
    cs: '💜',
    go: '🔵',
    rs: '🦀',
    rb: '💎',
    php: '🐘',
    swift: '🦅',
    kt: '🟣',
    
    // Web
    html: '🌐',
    css: '🎨',
    scss: '🎨',
    json: '📋',
    xml: '📋',
    yaml: '⚙️',
    yml: '⚙️',
    
    // Config
    env: '🔧',
    config: '⚙️',
    ini: '⚙️',
    toml: '⚙️',
    
    // Database
    sql: '🗄️',
    db: '🗄️',
    
    // Images
    png: '🖼️',
    jpg: '🖼️',
    jpeg: '🖼️',
    gif: '🖼️',
    svg: '🎨',
    ico: '🖼️',
    
    // Misc
    sh: '📜',
    bash: '📜',
    gitignore: '🚫',
    lock: '🔒',
    log: '📊',
  };
  
  return iconMap[ext] || '📄';
}

/**
 * Get folder icon
 */
export function getFolderIcon(isExpanded: boolean): string {
  return isExpanded ? '📂' : '📁';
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
