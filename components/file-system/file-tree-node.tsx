'use client';

/**
 * FileTreeNode Component
 * Recursive component for rendering hierarchical file tree
 * Uses hybrid on-demand loading: fetches children when folder is expanded
 */

import { useState, memo } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { useArtifactPanelStore } from '@/lib/stores/artifact-panel-store';
import { isHeavyDirectory } from '@/lib/constants/file-tree';
import { prefetchSubfolders, prefetchFileContents } from '@/lib/utils/file-tree-prefetch';
import { 
  getFileIcon, 
  getFolderIcon, 
  formatFileSize,
  iconComponents,
} from '@/lib/utils/file-tree';
import { cn } from '@/lib/utils';
import { 
  ChevronRight, 
  ChevronDown, 
  Loader2,
  File,
} from 'lucide-react';

interface FileTreeNodeProps {
  node: FileNode;
  sandboxId: string;
  depth: number;
  onFileSelect?: (node: FileNode) => void;
  isSelected?: boolean;
  isLast?: boolean;
}

export const FileTreeNode = memo(function FileTreeNode({
  node,
  sandboxId,
  depth,
  onFileSelect,
  isSelected = false,
  isLast = false,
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

  // Amber indicator: file is under review
  const autoOpenedFilePath = useArtifactPanelStore((s) => s.autoOpenedFilePath);
  const reviewIsOpen = useArtifactPanelStore((s) => s.isOpen);

  const isFolder = node.type === 'folder';
  const isUnderReview = !isFolder && reviewIsOpen && autoOpenedFilePath === node.path;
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

  // Get icon color based on file type
  const getIconColor = () => {
    if (isFolder) return isCurrentlySelected ? "text-primary" : "text-muted-foreground";
    const ext = node.name.split('.').pop()?.toLowerCase();
    if (!ext) return "text-muted-foreground";
    if (['ts', 'tsx', 'js', 'jsx'].includes(ext)) return "text-yellow-500";
    if (['json', 'yaml', 'yml', 'toml'].includes(ext)) return "text-blue-400";
    if (['md', 'txt'].includes(ext)) return "text-gray-400";
    return "text-muted-foreground";
  };

  return (
    <div className="select-none">
      {/* Node row — no depth-based paddingLeft; position comes from nested container structure */}
      <div
        className={cn(
          'flex items-center gap-1 py-0.5 cursor-pointer transition-colors font-mono text-xs group',
          // File selected: blue left accent (pl-[6px] compensates for the 2px border-l)
          isCurrentlySelected && !isFolder && 'bg-primary/5 border-l-2 border-primary text-primary pl-[6px] pr-2',
          // Folder selected: subtle bg
          isCurrentlySelected && isFolder && 'bg-primary/10 border border-primary/20 text-white rounded-sm px-2',
          // Default
          !isCurrentlySelected && 'hover:bg-panel text-muted-foreground hover:text-white rounded-sm px-2',
        )}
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
              'flex items-center justify-center w-3.5 h-3.5 shrink-0',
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
        {!isFolder && <div className="w-3.5 shrink-0" />}

        {/* Icon */}
        <IconComponent className={cn("w-3.5 h-3.5 shrink-0", getIconColor())} />

        {/* Name */}
        <span className="truncate flex-1" title={node.name}>
          {node.name}
        </span>

        {/* Amber review indicator */}
        {isUnderReview && (
          <span className="text-amber-500 text-[10px] shrink-0 ml-1" title="Under review">◆</span>
        )}
      </div>

      {/* Children — always show border-l (including topmost folder); fixed ml, not depth-based */}
      {isFolder && isExpanded && hasChildren && (
        <div
          role="group"
          className="border-l border-border ml-4"
        >
          {node.children?.map((child, index) => (
            <FileTreeNode
              key={child.path}
              node={child}
              sandboxId={sandboxId}
              depth={depth + 1}
              onFileSelect={onFileSelect}
              isSelected={selectedFilePath === child.path}
              isLast={index === node.children!.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
});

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
