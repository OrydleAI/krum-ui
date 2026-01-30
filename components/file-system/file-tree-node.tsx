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
  depth: number;
  onFileSelect?: (node: FileNode) => void;
  isSelected?: boolean;
  isLast?: boolean;
  parentPath?: boolean[];
}

export function FileTreeNode({
  node,
  depth,
  onFileSelect,
  isSelected = false,
  isLast = false,
  parentPath = [],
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
