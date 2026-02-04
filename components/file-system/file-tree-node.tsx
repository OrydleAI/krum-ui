'use client';

/**
 * FileTreeNode Component
 * Recursive component for rendering hierarchical file tree
 * Uses hybrid on-demand loading: fetches children when folder is expanded
 */

import { useState, useEffect } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { isHeavyDirectory } from '@/lib/constants/file-tree';
import { prefetchSubfolders, prefetchFileContents } from '@/lib/utils/file-tree-prefetch';
import { 
  getFileIcon, 
  getFolderIcon, 
  formatFileSize 
} from '@/lib/utils/file-tree';
import { cn } from '@/lib/utils';
import { 
  ChevronRight, 
  ChevronDown, 
  Loader2,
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
  GitBranch
} from 'lucide-react';

// Icon component mapper
const iconComponents: Record<string, any> = {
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

interface FileTreeNodeProps {
  node: FileNode;
  sandboxId: string;
  depth: number;
  onFileSelect?: (node: FileNode) => void;
  isSelected?: boolean;
  isLast?: boolean;
  parentPath?: boolean[];
}

export function FileTreeNode({
  node,
  sandboxId,
  depth,
  onFileSelect,
  isSelected = false,
  isLast = false,
  parentPath = [],
}: FileTreeNodeProps) {
  const [isLoading, setIsLoading] = useState(false);
  
  const { 
    selectedFilePath, 
    expandedFolders, 
    toggleFolder, 
    updateNodeChildren,
    setInFlight,
    inFlightByPath,
    emptyFolders,
    markFolderAsEmpty,
  } = useFileSystemStore();

  const isFolder = node.type === 'folder';
  const hasChildren = isFolder && node.children && node.children.length > 0;
  const isCurrentlySelected = selectedFilePath === node.path || isSelected;
  const isExpanded = expandedFolders.has(node.path);

  /**
   * Fetch children for a folder
   */
  const fetchChildren = async (folderPath: string) => {
    // Avoid duplicate fetches
    if (inFlightByPath.has(folderPath)) {
      return;
    }

    // Skip fetching if we know this folder is empty
    if (emptyFolders.has(folderPath)) {
      return;
    }

    setInFlight(folderPath, true);
    setIsLoading(true);

    try {
      const response = await fetch(
        `/api/sandbox/${sandboxId}/files/tree?path=${encodeURIComponent(folderPath)}`
      );

      if (!response.ok) {
        throw new Error('Failed to fetch folder contents');
      }

      const data = await response.json();
      
      if (data.success && data.tree) {
        // Update this node's children in the tree
        updateNodeChildren(sandboxId, folderPath, data.tree);
        
        // If folder is empty, mark it to avoid future fetches
        if (!data.tree || data.tree.length === 0) {
          markFolderAsEmpty(folderPath);
        } else {
          // Prefetch direct subfolders (background, non-blocking)
          prefetchSubfolders(sandboxId, data.tree);
          
          // Prefetch file contents for small files (background, non-blocking)
          prefetchFileContents(sandboxId, data.tree);
        }
      }
    } catch (error) {
      console.error('Error fetching folder contents:', error);
    } finally {
      setIsLoading(false);
      setInFlight(folderPath, false);
    }
  };

  const handleClick = async () => {
    if (isFolder) {
      // Toggle folder expansion
      toggleFolder(node.path);
      
      const willExpand = !isExpanded;
      
      if (willExpand) {
        // Fetch children if no children exist
        if (!node.children || node.children.length === 0) {
          await fetchChildren(node.path);
        } else {
          // Already has children - still prefetch subfolders
          prefetchSubfolders(sandboxId, node.children);
          prefetchFileContents(sandboxId, node.children);
        }
      }
    } else {
      // Select file
      onFileSelect?.(node);
    }
  };

  const handleToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleFolder(node.path);
    
    const willExpand = !isExpanded;
    
    if (willExpand) {
      // Fetch children if no children exist
      if (!node.children || node.children.length === 0) {
        await fetchChildren(node.path);
      } else {
        // Already has children - still prefetch subfolders
        prefetchSubfolders(sandboxId, node.children);
        prefetchFileContents(sandboxId, node.children);
      }
    }
  };
  
  // Get icon component
  const iconName = isFolder ? getFolderIcon(isExpanded) : getFileIcon(node.name);
  const IconComponent = iconComponents[iconName] || File;

  return (
    <div className="select-none">
      {/* Node row */}
      <div
        className={cn(
          'flex items-center gap-1 px-0 py-0.5 cursor-pointer hover:bg-accent/50 transition-colors relative',
          isCurrentlySelected && 'bg-accent',
          'group'
        )}
        onClick={handleClick}
        role="treeitem"
        aria-expanded={isFolder ? isExpanded : undefined}
        aria-selected={isCurrentlySelected}
      >
        {/* Hierarchy lines */}
        <div className="flex items-center h-full absolute left-0" style={{ width: `${depth * 16}px` }}>
          {parentPath.map((shouldDraw, index) => (
            <div
              key={index}
              className="h-full"
              style={{ 
                width: '16px',
                borderLeft: shouldDraw ? '1px solid var(--border)' : 'none',
                marginLeft: index === 0 ? '8px' : '0'
              }}
            />
          ))}
        </div>

        <div className="flex items-center gap-1 relative" style={{ marginLeft: `${depth * 16}px` }}>
          {/* Expand/collapse chevron for folders */}
          {isFolder && (
            <button
              onClick={handleToggle}
              className={cn(
                'flex items-center justify-center w-4 h-4 hover:bg-accent rounded transition-transform shrink-0',
                !hasChildren && 'invisible'
              )}
              aria-label={isExpanded ? 'Collapse folder' : 'Expand folder'}
            >
              {isLoading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : isExpanded ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
          )}

          {/* Spacer for files (no chevron) */}
          {!isFolder && <div className="w-4 shrink-0" />}

          {/* Icon */}
          <IconComponent className={cn(
            "w-4 h-4 shrink-0",
            isFolder ? "text-blue-400" : "text-muted-foreground"
          )} />

          {/* Name */}
          <span
            className={cn(
              'text-sm truncate',
              isCurrentlySelected && 'font-medium'
            )}
            title={node.name}
          >
            {node.name}
          </span>
        </div>
      </div>

      {/* Render children recursively */}
      {isFolder && isExpanded && hasChildren && (
        <div role="group">
          {node.children?.map((child, index) => (
            <FileTreeNode
              key={child.path}
              node={child}
              sandboxId={sandboxId}
              depth={depth + 1}
              onFileSelect={onFileSelect}
              isSelected={selectedFilePath === child.path}
              isLast={index === node.children!.length - 1}
              parentPath={[...parentPath, !isLast]}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * FileTreeSkeleton
 * Loading skeleton for file tree
 */
export function FileTreeSkeleton({ depth = 0, count = 5 }: { depth?: number; count?: number }) {
  return (
    <div className="space-y-1">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-2 px-2 py-1.5 animate-pulse"
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
        >
          <div className="w-4 h-4 bg-secondary rounded" />
          <div className="h-4 bg-secondary rounded flex-1 max-w-[200px]" />
        </div>
      ))}
    </div>
  );
}

/**
 * EmptyFileTree
 * Empty state for file tree
 */
export function EmptyFileTree({ message = 'No files found' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="text-4xl mb-3">📂</div>
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

/**
 * FileTreeError
 * Error state for file tree
 */
export function FileTreeError({ 
  error, 
  onRetry 
}: { 
  error: string; 
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="text-4xl mb-3">⚠️</div>
      <p className="text-sm font-medium mb-2">Failed to load files</p>
      <p className="text-xs text-muted-foreground mb-4">{error}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
        >
          Try Again
        </button>
      )}
    </div>
  );
}
