'use client';

/**
 * SandboxFileExplorer Component
 * File explorer with Daytona sandbox integration
 * Replaces the static file explorer with dynamic sandbox file tree
 */

import { useState, useCallback, useEffect } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileTree, useFileContent } from '@/hooks/use-file-tree';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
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
  FolderTree 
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
  
  const { 
    selectedFilePath, 
    selectFile,
    closeFile,
  } = useFileSystemStore();

  // Fetch file tree
  const { tree, isLoading: isLoadingTree, error: treeError, refetch: refetchTree } = useFileTree({
    sandboxId,
    autoLoad: true,
  });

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
    refetchTree();
    if (selectedFilePath) {
      closeFile(selectedFilePath);
      selectFile(selectedFilePath);
    }
  }, [refetchTree, selectedFilePath, closeFile, selectFile]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+F for search
      if (e.ctrlKey && e.key === 'f') {
        e.preventDefault();
        // Focus search input
        document.querySelector<HTMLInputElement>('input[placeholder*="Search"]')?.focus();
      }
      // Ctrl+B to toggle sidebar
      if (e.ctrlKey && e.key === 'b') {
        e.preventDefault();
        setIsCollapsed(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const selectedFileName = selectedFilePath?.split('/').pop() || '';
  const isMarkdown = fileType === 'markdown';

  return (
    <div className={cn('relative h-full border rounded-lg bg-card', className)}>
      <div className="absolute inset-0 flex overflow-hidden">
        {/* File Tree Sidebar */}
        <div
          className={cn(
            'flex flex-col border-r bg-muted/20 transition-all duration-300',
            isCollapsed ? 'w-10' : 'w-1/5 min-w-[250px]'
          )}
        >
          {/* Sidebar Header */}
          <div className="flex items-center justify-between p-2 border-b bg-muted/50">
            {!isCollapsed && (
              <div className="flex items-center gap-2">
                <FolderTree className="w-4 h-4" />
                <span className="text-sm font-medium">Sandbox Files</span>
              </div>
            )}
            <div className="flex items-center gap-1">
              {!isCollapsed && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleRefresh}
                  className="h-7 w-7 p-0"
                  title="Refresh file tree"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsCollapsed(!isCollapsed)}
                className="h-7 w-7 p-0"
                title={isCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
              >
                {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
              </Button>
            </div>
          </div>

          {/* File Tree Content */}
          {!isCollapsed && (
            <>
              {/* Search */}
              <div className="p-2 border-b">
                <FileSearch
                  tree={tree}
                  onFileSelect={handleFileSelect}
                  placeholder="Search files (Ctrl+F)"
                />
              </div>

              {/* Tree */}
              <div className="flex-1 overflow-hidden">
                <div className="h-full max-h-full overflow-y-auto">
                  <div className="p-1">
                    {isLoadingTree && <FileTreeSkeleton count={8} />}
                    
                    {treeError && (
                      <FileTreeError error={treeError} onRetry={refetchTree} />
                    )}
                    
                    {!isLoadingTree && !treeError && !tree && (
                      <EmptyFileTree message="No files in sandbox" />
                    )}
                    
                    {!isLoadingTree && !treeError && tree && (
                      <FileTreeNode
                        node={tree}
                        depth={0}
                        onFileSelect={handleFileSelect}
                      />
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
              <div className="flex items-center justify-between p-3 border-b bg-muted/30">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <FileText className="w-4 h-4 text-green-500 shrink-0" />
                  <span className="text-sm font-medium truncate">{selectedFileName}</span>
                  {language && (
                    <span className="text-xs text-muted-foreground shrink-0">
                      ({language})
                    </span>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopyContent}
                  disabled={!content || isLoadingFile}
                  className="h-7 gap-1.5 shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy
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
