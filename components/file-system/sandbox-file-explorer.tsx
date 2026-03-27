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
 * - Multi-tab file viewing with closeable tabs
 */

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileTree, useFileContent } from '@/hooks/use-file-tree';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { useFileTreeSync } from '@/hooks/use-file-tree-sync';
import { FileTreeNode, FileTreeSkeleton, EmptyFileTree, FileTreeError } from '@/components/file-system/file-tree-node';
import { FileSearch } from '@/components/file-system/file-search';
import { PersistentFilesSection } from '@/components/file-system/PersistentFilesSection';
import { TemporaryFilesSection } from '@/components/file-system/TemporaryFilesSection';
import { MarkdownContent } from '@/components/chat/markdown-content';
import { CodeViewer } from '@/components/file-system/code-viewer';
import { FileReviewActionBar } from '@/components/file-system/FileReviewActionBar';
import { FileReviewDiffViewer } from '@/components/file-system/FileReviewDiffViewer';
import { useArtifactPanelStore } from '@/lib/stores/artifact-panel-store';
import type { MCQAnswer } from '@/lib/types/agent-state';
import { Button } from '@/components/ui/button';
import { 
  ChevronLeft, 
  ChevronRight, 
  FileText, 
  RefreshCw,
  FolderTree,
  Search,
  AlertTriangle,
  Package,
  X,
  FileCode,
  File,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const SIDEBAR_MIN = 180;
const SIDEBAR_MAX = 373;
const SIDEBAR_DEFAULT = 260;

interface SandboxFileExplorerProps {
  sandboxId: string;
  className?: string;
  onSubmitArtifactDecision?: (answers: MCQAnswer[], checkpointId: string) => void;
}

/** Get a small icon component for a file tab based on extension */
function TabFileIcon({ fileName }: { fileName: string }) {
  const ext = fileName.split('.').pop()?.toLowerCase();
  if (!ext) return <File className="w-3 h-3 shrink-0 text-muted-foreground" />;
  if (['ts', 'tsx', 'js', 'jsx'].includes(ext))
    return <FileCode className="w-3 h-3 shrink-0 text-yellow-500" />;
  if (['json', 'yaml', 'yml', 'toml'].includes(ext))
    return <FileCode className="w-3 h-3 shrink-0 text-blue-400" />;
  if (['md', 'txt'].includes(ext))
    return <FileText className="w-3 h-3 shrink-0 text-gray-400" />;
  return <File className="w-3 h-3 shrink-0 text-muted-foreground" />;
}

export function SandboxFileExplorer({
  sandboxId,
  className = '',
  onSubmitArtifactDecision,
}: SandboxFileExplorerProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isSearchVisible, setIsSearchVisible] = useState(false);
  const explorerRef = useRef<HTMLDivElement>(null);
  // Sidebar resize state
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT);
  const isResizingRef = useRef(false);
  const resizeStartXRef = useRef(0);
  const resizeStartWidthRef = useRef(0);
  // Multi-tab state
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  // Drag-to-reorder state
  const dragIndexRef = useRef<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  
  // Track if we've done the initial load (for skeleton display)
  const hasInitialLoadRef = useRef(false);
  
  const { 
    selectedFilePath, 
    selectFile,
    closeFile,
    pendingFileOperations,
  } = useFileSystemStore();

  // Review state from artifact panel store
  const reviewIsOpen = useArtifactPanelStore((s) => s.isOpen);
  const autoOpenedFilePath = useArtifactPanelStore((s) => s.autoOpenedFilePath);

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

  // Sidebar resize handlers
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    resizeStartXRef.current = e.clientX;
    resizeStartWidthRef.current = sidebarWidth;
  }, [sidebarWidth]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current) return;
      const delta = e.clientX - resizeStartXRef.current;
      const next = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, resizeStartWidthRef.current + delta));
      setSidebarWidth(next);
    };
    const handleMouseUp = () => {
      isResizingRef.current = false;
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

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

  // Fetch selected file content (uses activeTabPath for the tab strip)
  const displayPath = activeTabPath ?? selectedFilePath;
  const { 
    content, 
    fileType, 
    language,
    isLoading: isLoadingFile,
    error: fileError 
  } = useFileContent({
    sandboxId,
    filePath: displayPath,
    autoLoad: true,
  });

  // When a file is selected from the tree, add it to the tab strip
  const handleFileSelect = useCallback((node: FileNode) => {
    if (node.type === 'file') {
      selectFile(node.path);
      setActiveTabPath(node.path);
      setOpenTabs(prev => {
        if (prev.includes(node.path)) return prev;
        return [...prev, node.path];
      });
    }
  }, [selectFile]);

  // Auto-open the file for review when the artifact panel sets autoOpenedFilePath
  useEffect(() => {
    if (!autoOpenedFilePath) return;
    selectFile(autoOpenedFilePath);
    setActiveTabPath(autoOpenedFilePath);
    setOpenTabs(prev => {
      if (prev.includes(autoOpenedFilePath)) return prev;
      return [...prev, autoOpenedFilePath];
    });
  }, [autoOpenedFilePath, selectFile]);

  // Close a tab — do NOT call closeFile inside the setOpenTabs updater (setState-in-render)
  const handleCloseTab = useCallback((path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = openTabs.indexOf(path);
    const next = openTabs.filter(p => p !== path);
    setOpenTabs(next);
    if (activeTabPath === path) {
      const newActive = next[idx] ?? next[idx - 1] ?? null;
      setActiveTabPath(newActive);
      if (newActive) {
        selectFile(newActive);
      } else {
        closeFile(path);
      }
    }
  }, [openTabs, activeTabPath, selectFile, closeFile]);

  // Switch to a tab
  const handleTabClick = useCallback((path: string) => {
    setActiveTabPath(path);
    selectFile(path);
  }, [selectFile]);

  // Drag handlers for tab reordering
  const handleDragStart = useCallback((index: number) => {
    dragIndexRef.current = index;
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault();
    setDragOverIndex(index);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    const fromIndex = dragIndexRef.current;
    if (fromIndex === null || fromIndex === dropIndex) {
      dragIndexRef.current = null;
      setDragOverIndex(null);
      return;
    }
    setOpenTabs(prev => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(dropIndex, 0, moved);
      return next;
    });
    dragIndexRef.current = null;
    setDragOverIndex(null);
  }, []);

  const handleDragEnd = useCallback(() => {
    dragIndexRef.current = null;
    setDragOverIndex(null);
  }, []);

  const handleRefresh = useCallback(() => {
    if (tree) {
      silentRefetch();
    } else {
      refetchTree();
    }
  }, [refetchTree, tree, silentRefetch]);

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

  const isMarkdown = fileType === 'markdown';

  // Review mode: active when artifact panel is open and the review file is displayed
  const isReviewActive = reviewIsOpen && !!autoOpenedFilePath && activeTabPath === autoOpenedFilePath;

  // Partition tree children into persistent and temporary
  const { persistentNodes, temporaryNodes } = useMemo(() => {
    const children = tree?.children ?? [];
    const persistent: FileNode[] = [];
    const temporary: FileNode[] = [];
    for (const node of children) {
      if (node.fileType === 'temporary') {
        temporary.push(node);
      } else {
        persistent.push(node);
      }
    }
    return { persistentNodes: persistent, temporaryNodes: temporary };
  }, [tree]);

  /** Strip /home/krum/ prefix from a sandbox path for display */
  const stripKrumPrefix = (p: string) =>
    p.replace(/^\/?home\/krum\//, '').replace(/^krum\//, '');

  return (
    <div ref={explorerRef} tabIndex={-1} className={cn('relative h-full bg-background', className)}>
      <div className="absolute inset-0 flex overflow-hidden">
        {/* File Tree Sidebar */}
        <div
          className={cn(
            'flex flex-col border-r border-border shrink-0',
            isCollapsed ? 'w-10' : ''
          )}
          style={isCollapsed ? undefined : { width: sidebarWidth }}
        >
          {/* Sidebar Header */}
          <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-panel shrink-0">
            {!isCollapsed && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold font-mono text-muted-foreground uppercase tracking-wider">PROJECT FILES</span>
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
                    <RefreshCw className={cn("w-3 h-3", isLoadingTree && hasInitialLoadRef.current && "animate-spin")} />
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
                      temporaryNodes.length > 0 ? (
                        <>
                          <PersistentFilesSection
                            nodes={persistentNodes}
                            sandboxId={sandboxId}
                            onFileSelect={handleFileSelect}
                          />
                          <TemporaryFilesSection
                            nodes={temporaryNodes}
                            sandboxId={sandboxId}
                            onFileSelect={handleFileSelect}
                          />
                        </>
                      ) : (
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
                      )
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Resize Handle */}
        {!isCollapsed && (
          <div
            onMouseDown={handleResizeStart}
            className="w-1 shrink-0 cursor-col-resize hover:bg-primary/40 active:bg-primary/60 transition-colors z-10"
            title="Drag to resize"
          />
        )}

        {/* Content Viewer */}
        <div className="flex flex-col flex-1 min-w-0">
          {/* File Tab Strip — shown only when tabs are open */}
          {openTabs.length > 0 && (
            <div className="flex items-center border-b border-border bg-panel overflow-x-auto shrink-0" style={{ scrollbarWidth: 'none' }}>
              {openTabs.map((tabPath, index) => {
                const tabName = tabPath.split('/').pop() || tabPath;
                const isActive = activeTabPath === tabPath;
                const isDragOver = dragOverIndex === index;
                return (
                  <div
                    key={tabPath}
                    draggable
                    title={stripKrumPrefix(tabPath)}
                    onDragStart={() => handleDragStart(index)}
                    onDragOver={(e) => handleDragOver(e, index)}
                    onDrop={(e) => handleDrop(e, index)}
                    onDragEnd={handleDragEnd}
                    onClick={() => handleTabClick(tabPath)}
                    className={cn(
                      'group flex items-center gap-2 px-3 py-2 border-r border-t-2 min-w-[120px] max-w-[200px] cursor-pointer transition-colors shrink-0 select-none',
                      isActive
                        ? 'border-t-primary border-r-border bg-card text-foreground'
                        : 'border-t-transparent border-r-border hover:bg-panel text-muted-foreground hover:text-foreground',
                      isDragOver && 'border-l-2 border-l-primary'
                    )}
                  >
                    <TabFileIcon fileName={tabName} />
                    <span className="text-xs font-mono truncate flex-1">{tabName}</span>
                    {/* X close button on all tabs — always visible on active, hover-visible on inactive */}
                    <button
                      onClick={(e) => handleCloseTab(tabPath, e)}
                      className={cn(
                        'shrink-0 ml-auto w-4 h-4 flex items-center justify-center rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground transition-opacity',
                        isActive ? 'opacity-60 hover:opacity-100' : 'opacity-0 group-hover:opacity-60 hover:opacity-100'
                      )}
                      aria-label={`Close ${tabName}`}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {displayPath ? (
            <>
              {/* Content Area */}
              <div className="flex-1 overflow-hidden">
                <div className="h-full max-h-full overflow-y-auto">
                  {isReviewActive ? (
                    /* Review mode — show diff/content from artifact interrupt */
                    <FileReviewDiffViewer className="h-full" />
                  ) : isLoadingFile ? (
                    <div className="flex items-center justify-center h-full">
                      <div className="text-center">
                        <RefreshCw className="w-8 h-8 mx-auto mb-3 animate-spin text-muted-foreground" />
                        <p className="text-sm text-muted-foreground">Loading file...</p>
                      </div>
                    </div>
                  ) : fileError ? (
                    <div className="flex items-center justify-center h-full">
                      <div className="text-center max-w-md px-4">
                        <AlertTriangle className="w-8 h-8 mx-auto mb-3 text-muted-foreground opacity-60" />
                        <p className="text-sm font-medium mb-2">Failed to load file</p>
                        <p className="text-xs text-muted-foreground">{fileError}</p>
                      </div>
                    </div>
                  ) : fileType === 'binary' ? (
                    <div className="flex items-center justify-center h-full">
                      <div className="text-center">
                        <Package className="w-8 h-8 mx-auto mb-3 text-muted-foreground opacity-60" />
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
                          key={displayPath} // Force remount on file change
                          content={content || ''}
                          language="typescript"
                          fileName={displayPath || 'untitled'}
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

              {/* Footer: action bar during review, normal stats otherwise */}
              {isReviewActive && onSubmitArtifactDecision ? (
                <FileReviewActionBar onSubmitDecision={onSubmitArtifactDecision} />
              ) : content && !isLoadingFile ? (
                <div className="flex items-center justify-between text-xs text-muted-foreground p-2 border-t border-border bg-panel font-mono shrink-0">
                  <span>{content.split('\n').length} lines</span>
                  <span>{content.length} chars</span>
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <div className="text-center">
                <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p className="text-sm font-medium">Select a file to view</p>
                <p className="text-xs mt-1 opacity-70 font-mono">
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
