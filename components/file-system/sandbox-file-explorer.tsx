'use client';

/**
 * SandboxFileExplorer Component
 * File explorer with Daytona sandbox integration
 * Replaces the static file explorer with dynamic sandbox file tree
 * 
 * Features:
 * - Optimistic updates when AI tools modify files
 * - Silent background refresh (no loading spinners on refresh)
 * - Skeleton only on initial load
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileTree, useFileContent } from '@/hooks/use-file-tree';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { useFileTreeSync } from '@/hooks/use-file-tree-sync';
import { FileTreeNode, FileTreeSkeleton, EmptyFileTree, FileTreeError } from '@/components/file-system/file-tree-node';
import { FileSearch } from '@/components/file-system/file-search';
import { MarkdownContent } from '@/components/chat/markdown-content';
import { CodeViewer } from '@/components/file-system/code-viewer';
import { Button } from '@/components/ui/button';
import { 
  ChevronLeft, 
  ChevronRight, 
  Copy, 
  Files, 
  FileText, 
  RefreshCw,
  FolderTree,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface SandboxFileExplorerProps {
  sandboxId: string;
  className?: string;
}

export function SandboxFileExplorer({
  sandboxId,
  className = '',
}: SandboxFileExplorerProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isSearchVisible, setIsSearchVisible] = useState(false);
  const explorerRef = useRef<HTMLDivElement>(null);
  
  // Track if we've done the initial load (for skeleton display)
  const hasInitialLoadRef = useRef(false);
  
  const { 
    selectedFilePath, 
    selectFile,
    closeFile,
    pendingFileOperations,
  } = useFileSystemStore();

  // Fetch file tree (start from /home/daytona directory)
  const { tree, isLoading: isLoadingTree, error: treeError, refetch: refetchTree, silentRefetch } = useFileTree({
    sandboxId,
    basePath: '',
    autoLoad: true,
  });

  // File tree sync for optimistic updates
  const { queueOperation, triggerSync } = useFileTreeSync({
    sandboxId,
    enabled: true,
  });

  // Mark initial load as complete once we have a tree
  useEffect(() => {
    if (tree && !hasInitialLoadRef.current) {
      hasInitialLoadRef.current = true;
    }
  }, [tree]);

  // Track which operations we've processed to avoid duplicates
  const processedOpTimestampsRef = useRef<Set<number>>(new Set());

  // Watch for pending file operations and apply them
  useEffect(() => {
    const sandboxOperations = pendingFileOperations.filter(
      op => op.sandboxId === sandboxId && !processedOpTimestampsRef.current.has(op.timestamp)
    );
    
    if (sandboxOperations.length === 0) return;
    
    for (const op of sandboxOperations) {
      queueOperation({
        type: op.type,
        path: op.path,
        nodeType: op.nodeType,
      });
      processedOpTimestampsRef.current.add(op.timestamp);
    }
  }, [pendingFileOperations, sandboxId, queueOperation]);

  // Show skeleton only on initial load, not on refresh
  const showSkeleton = isLoadingTree && !hasInitialLoadRef.current;
  
  // Get work directory from localStorage (set by useFileTree)
  const workDir = typeof window !== 'undefined' 
    ? localStorage.getItem(`sandbox_workdir_${sandboxId}`) 
    : null;

  // Fetch selected file content
  const { 
    content, 
    fileType, 
    language,
    isLoading: isLoadingFile,
    error: fileError 
  } = useFileContent({
    sandboxId,
    filePath: selectedFilePath,
    autoLoad: true,
  });

  const handleFileSelect = useCallback((node: FileNode) => {
    if (node.type === 'file') {
      selectFile(node.path);
    }
  }, [selectFile]);

  const handleCopyContent = useCallback(async () => {
    if (content) {
      try {
        await navigator.clipboard.writeText(content);
        toast.success('Copied to clipboard!', { duration: 2000 });
      } catch (error) {
        toast.error('Failed to copy content');
      }
    }
  }, [content]);

  const handleRefresh = useCallback(() => {
    // Use silent refetch if we already have a tree (no loading spinner)
    if (tree) {
      silentRefetch();
    } else {
      refetchTree();
    }
    if (selectedFilePath) {
      closeFile(selectedFilePath);
      selectFile(selectedFilePath);
    }
  }, [refetchTree, selectedFilePath, closeFile, selectFile]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+B to toggle sidebar
      if (e.ctrlKey && e.key === 'b') {
        e.preventDefault();
        setIsCollapsed(prev => !prev);
      }
      // Ctrl+F / Cmd+F to toggle search when explorer is focused
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        if (explorerRef.current?.contains(document.activeElement) || explorerRef.current === document.activeElement) {
          e.preventDefault();
          e.stopPropagation();
          setIsSearchVisible(prev => !prev);
          if (isCollapsed) setIsCollapsed(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCollapsed]);

  const selectedFileName = selectedFilePath?.split('/').pop() || '';
  const isMarkdown = fileType === 'markdown';
  
  // Generate breadcrumb from file path (show last 3 parts max, skip root 'home')
  const allParts = selectedFilePath 
    ? selectedFilePath.split('/').filter(part => part !== '' && part !== 'home')
    : [];
  const hasMoreParts = allParts.length > 3;
  const breadcrumbParts = hasMoreParts ? allParts.slice(-3) : allParts;

  return (
    <div ref={explorerRef} tabIndex={-1} className={cn('relative h-full border rounded-lg bg-card', className)}>
      <div className="absolute inset-0 flex overflow-hidden">
        {/* File Tree Sidebar */}
        <div
          className={cn(
            'flex flex-col border-r bg-muted/20 transition-all duration-300',
            isCollapsed ? 'w-10' : 'w-1/5 min-w-[250px]'
          )}
        >
          {/* Sidebar Header */}
          <div className="flex items-center justify-between px-3 py-1 border-b bg-background">
            {!isCollapsed && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Files</span>
              </div>
            )}
            <div className="flex items-center gap-1">
              {!isCollapsed && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsSearchVisible(prev => !prev)}
                    className={cn('h-6 w-6 p-0', isSearchVisible && 'bg-secondary')}
                    title="Search files (Ctrl+F)"
                  >
                    <Search className="w-3 h-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleRefresh}
                    className="h-6 w-6 p-0"
                    title="Refresh file tree"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </Button>
                </>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsCollapsed(!isCollapsed)}
                className="h-6 w-6 p-0"
                title={isCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
              >
                {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
              </Button>
            </div>
          </div>
          
          {/* Work Directory Indicator */}
          {!isCollapsed && workDir && (
            <div className="px-3 py-1 text-xs text-muted-foreground/70 bg-muted/10 border-b truncate" title={workDir}>
              📂 {workDir}
            </div>
          )}

          {/* File Tree Content */}
          {!isCollapsed && (
            <>
              {/* File Search */}
              {isSearchVisible && (
                <div className="px-2 py-1.5 border-b">
                  <FileSearch
                    tree={tree}
                    onFileSelect={handleFileSelect}
                  />
                </div>
              )}

              {/* Tree */}
              <div className="flex-1 overflow-hidden">
                <div className="h-full max-h-full overflow-y-auto">
                  <div className="p-1">
                    {/* Show skeleton only on initial load */}
                    {showSkeleton && <FileTreeSkeleton count={8} />}
                    
                    {treeError && (
                      <FileTreeError error={treeError} onRetry={refetchTree} />
                    )}
                    
                    {!showSkeleton && !treeError && !tree && (
                      <EmptyFileTree message="No files in sandbox" />
                    )}
                    
                    {/* Show tree even while background refresh is happening */}
                    {!treeError && tree && tree.children && (
                      <>
                        {tree.children.map((childNode) => (
                          <FileTreeNode
                            key={childNode.path}
                            node={childNode}
                            sandboxId={sandboxId}
                            depth={0}
                            onFileSelect={handleFileSelect}
                          />
                        ))}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Content Viewer */}
        <div className="flex flex-col flex-1">
          {selectedFilePath ? (
            <>
              {/* Content Header */}
              <div className="flex items-center justify-between px-3 py-1 border-b bg-background">
                <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto">
                  {hasMoreParts && (
                    <>
                      <span className="text-xs text-muted-foreground">...</span>
                      <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0" />
                    </>
                  )}
                  {breadcrumbParts.map((part, index) => (
                    <div key={index} className="flex items-center gap-1 shrink-0">
                      {index > 0 && <ChevronRight className="w-3 h-3 text-muted-foreground" />}
                      <span 
                        className={cn(
                          "text-xs whitespace-nowrap",
                          index === breadcrumbParts.length - 1 
                            ? "font-medium" 
                            : "text-muted-foreground"
                        )}
                      >
                        {part}
                      </span>
                    </div>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleCopyContent}
                  disabled={!content || isLoadingFile}
                  className="h-6 w-6 p-0 shrink-0"
                  title="Copy content"
                >
                  <Copy className="w-3 h-3" />
                </Button>
              </div>

              {/* Content Area */}
              <div className="flex-1 overflow-hidden">
                <div className="h-full max-h-full overflow-y-auto">
                  {isLoadingFile ? (
                    <div className="flex items-center justify-center h-full">
                      <div className="text-center">
                        <RefreshCw className="w-8 h-8 mx-auto mb-3 animate-spin text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">Loading file...</p>
                      </div>
                    </div>
                  ) : fileError ? (
                    <div className="flex items-center justify-center h-full">
                      <div className="text-center max-w-md px-4">
                        <div className="text-4xl mb-3">⚠️</div>
                        <p className="text-sm font-medium mb-2">Failed to load file</p>
                        <p className="text-xs text-muted-foreground">{fileError}</p>
                      </div>
                    </div>
                  ) : fileType === 'binary' ? (
                    <div className="flex items-center justify-center h-full">
                      <div className="text-center">
                        <div className="text-4xl mb-3">📦</div>
                        <p className="text-sm font-medium">Binary file</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          This file cannot be displayed
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="h-full">
                      {isMarkdown ? (
                        <div className="p-4 overflow-auto h-full">
                          <MarkdownContent content={content || ''} />
                        </div>
                      ) : (
                        <CodeViewer
                          key={selectedFilePath} // Force remount on file change
                          content={content || ''}
                          language="typescript"
                          fileName={selectedFilePath || 'untitled'}
                          className="h-full"
                          showLineNumbers={true}
                          wordWrap="on"
                          fontSize={14}
                          minimap={true}
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Content Footer */}
              {content && !isLoadingFile && (
                <div className="flex items-center justify-between text-xs text-muted-foreground p-2 border-t bg-muted/20">
                  <span>{content.split('\n').length} lines</span>
                  <span>{content.length} characters</span>
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <div className="text-center">
                <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p className="text-sm font-medium">Select a file to view</p>
                <p className="text-xs mt-1 opacity-70">
                  Choose a file from the sidebar
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
