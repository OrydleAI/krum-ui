'use client';

/**
 * FileTreeNode Component
 * Recursive component for rendering hierarchical file tree
 */

import { useState } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { 
  getFileIcon, 
  getFolderIcon, 
  formatFileSize 
} from '@/lib/utils/file-tree';
import { cn } from '@/lib/utils';
import { ChevronRight, ChevronDown, Loader2 } from 'lucide-react';

interface FileTreeNodeProps {
  node: FileNode;
  depth: number;
  onFileSelect?: (node: FileNode) => void;
  isSelected?: boolean;
}

export function FileTreeNode({
  node,
  depth,
  onFileSelect,
  isSelected = false,
}: FileTreeNodeProps) {
  const [isExpanded, setIsExpanded] = useState(node.isExpanded || false);
  const [isLoading, setIsLoading] = useState(false);
  
  const { selectedFilePath } = useFileSystemStore();

  const isFolder = node.type === 'folder';
  const hasChildren = isFolder && node.children && node.children.length > 0;
  const isCurrentlySelected = selectedFilePath === node.path || isSelected;

  const handleClick = async () => {
    if (isFolder) {
      // Toggle folder expansion
      setIsExpanded(!isExpanded);
    } else {
      // Select file
      onFileSelect?.(node);
    }
  };

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsExpanded(!isExpanded);
  };

  return (
    <div className="select-none">
      {/* Node row */}
      <div
        className={cn(
          'flex items-center gap-1 px-2 py-1.5 cursor-pointer hover:bg-secondary/80 rounded-md transition-colors',
          isCurrentlySelected && 'bg-primary/10 hover:bg-primary/15',
          'group'
        )}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={handleClick}
        role="treeitem"
        aria-expanded={isFolder ? isExpanded : undefined}
        aria-selected={isCurrentlySelected}
      >
        {/* Expand/collapse chevron for folders */}
        {isFolder && (
          <button
            onClick={handleToggle}
            className={cn(
              'flex items-center justify-center w-4 h-4 hover:bg-secondary rounded transition-transform',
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
        {!isFolder && <div className="w-4" />}

        {/* Icon */}
        <span className="text-base shrink-0">
          {isFolder ? getFolderIcon(isExpanded) : getFileIcon(node.name)}
        </span>

        {/* Name */}
        <span
          className={cn(
            'text-sm truncate flex-1',
            isCurrentlySelected && 'font-medium',
            isFolder && 'text-foreground',
            !isFolder && 'text-muted-foreground'
          )}
          title={node.name}
        >
          {node.name}
        </span>

        {/* File size (for files only) */}
        {!isFolder && node.size !== undefined && (
          <span className="text-xs text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
            {formatFileSize(node.size)}
          </span>
        )}

        {/* Children count (for folders) */}
        {isFolder && hasChildren && (
          <span className="text-xs text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
            {node.children?.length}
          </span>
        )}
      </div>

      {/* Render children recursively */}
      {isFolder && isExpanded && hasChildren && (
        <div role="group">
          {node.children?.map((child) => (
            <FileTreeNode
              key={child.path}
              node={child}
              depth={depth + 1}
              onFileSelect={onFileSelect}
              isSelected={selectedFilePath === child.path}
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
