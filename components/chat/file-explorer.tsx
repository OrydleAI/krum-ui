"use client";

import React, { useState, useMemo, useCallback } from "react";
import { FileText, Folder, FolderOpen, ChevronLeft, ChevronRight, Copy, Files } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { MarkdownContent } from "./markdown-content";
import { toast } from "sonner";

interface FileExplorerProps {
  files: Record<string, string>;
  className?: string;
}

interface FileNode {
  name: string;
  path: string;
  type: "file" | "folder";
  children: FileNode[];
  content?: string;
}

/**
 * File Explorer Component following VS Code patterns
 * Side-by-side layout with file tree (20%) and content viewer (80%)
 * Collapsible sidebar with markdown support
 */
export const FileExplorer = React.memo<FileExplorerProps>(({ files, className = "" }) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [selectedContent, setSelectedContent] = useState<string>("");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());

  // Detect if file is markdown
  const isMarkdownFile = useCallback((fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase();
    return ext === 'md' || ext === 'markdown';
  }, []);

  // Detect language from file extension for syntax highlighting
  const getLanguage = useCallback((fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase();
    const languageMap: Record<string, string> = {
      'js': 'javascript',
      'jsx': 'javascript',
      'ts': 'typescript',
      'tsx': 'typescript',
      'py': 'python',
      'json': 'json',
      'md': 'markdown',
      'css': 'css',
      'scss': 'scss',
      'html': 'html',
      'xml': 'xml',
      'yaml': 'yaml',
      'yml': 'yaml',
      'sql': 'sql',
      'sh': 'bash',
      'bash': 'bash',
      'dockerfile': 'dockerfile',
      'txt': 'text'
    };
    return languageMap[ext || ''] || 'text';
  }, []);

  // Build hierarchical file structure from flat file record
  const fileTree = useMemo(() => {
    const root: FileNode = { name: "root", path: "", type: "folder", children: [] };
    
    Object.entries(files).forEach(([filePath, content]) => {
      const parts = filePath.split("/").filter(Boolean);
      let currentNode = root;
      
      // Navigate/create folder structure
      for (let i = 0; i < parts.length - 1; i++) {
        const folderName = parts[i];
        let folder = currentNode.children.find(child => 
          child.name === folderName && child.type === "folder"
        );
        
        if (!folder) {
          folder = {
            name: folderName,
            path: parts.slice(0, i + 1).join("/"),
            type: "folder",
            children: []
          };
          currentNode.children.push(folder);
        }
        currentNode = folder;
      }
      
      // Add file
      const fileName = parts[parts.length - 1];
      if (fileName) {
        currentNode.children.push({
          name: fileName,
          path: filePath,
          type: "file",
          children: [],
          content
        });
      }
    });
    
    // Sort: folders first, then files, alphabetically
    const sortNodes = (nodes: FileNode[]) => {
      nodes.sort((a, b) => {
        if (a.type !== b.type) {
          return a.type === "folder" ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
      nodes.forEach(node => sortNodes(node.children));
    };
    
    sortNodes(root.children);
    return root.children;
  }, [files]);

  const toggleFolder = useCallback((path: string) => {
    setExpandedFolders(prev => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);

  const handleFileSelect = useCallback((node: FileNode) => {
    if (node.type === "file" && node.content !== undefined) {
      setSelectedFile(node.name);
      setSelectedContent(node.content);
    }
  }, []);

  const handleCopyContent = async () => {
    if (selectedContent) {
      try {
        await navigator.clipboard.writeText(selectedContent);
        toast.success("Copied to clipboard!", {
          duration: 2000,
        });
      } catch (error) {
        toast.error("Failed to copy content");
      }
    } else {
      toast.error("No content to copy");
    }
  };

  const renderNode = useCallback((node: FileNode, depth: number = 0) => {
    const isExpanded = expandedFolders.has(node.path);
    const isSelected = selectedFile === node.name;
    
    if (node.type === "folder") {
      return (
        <div key={node.path} className="select-none">
          <Collapsible open={isExpanded} onOpenChange={() => toggleFolder(node.path)}>
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-2 h-7 px-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50"
                style={{ paddingLeft: `${depth * 12 + 8}px` }}
              >
                {isExpanded ? (
                  <FolderOpen size={14} className="text-blue-500" />
                ) : (
                  <Folder size={14} className="text-blue-500" />
                )}
                <span className="truncate">{node.name}</span>
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              {node.children.map(child => renderNode(child, depth + 1))}
            </CollapsibleContent>
          </Collapsible>
        </div>
      );
    }
    
    return (
      <Button
        key={node.path}
        variant="ghost"
        size="sm"
        onClick={() => handleFileSelect(node)}
        className={`w-full justify-start gap-2 h-7 px-2 text-xs hover:bg-muted/50 ${
          isSelected 
            ? "bg-accent text-accent-foreground" 
            : "text-muted-foreground hover:text-foreground"
        }`}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
      >
        <FileText size={14} className="text-green-500" />
        <span className="truncate">{node.name}</span>
      </Button>
    );
  }, [expandedFolders, selectedFile, toggleFolder, handleFileSelect]);

  if (Object.keys(files).length === 0) {
    return (
      <div className={`flex flex-col h-full border rounded-lg bg-card ${className}`}>
        <div className="flex items-center justify-center h-full text-muted-foreground">
          <div className="text-center">
            <Files size={32} className="mx-auto mb-2 opacity-50" />
            <p className="text-sm">No files available</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative h-full border rounded-lg bg-card ${className}`}>
      {/* Fixed height container - like TodoList */}
      <div className="absolute inset-0 flex overflow-hidden">
        {/* File Tree Sidebar */}
        <div className={`flex flex-col border-r bg-muted/20 transition-all duration-300 ${
          isCollapsed ? 'w-10' : 'w-1/5 min-w-[200px]'
        }`}>
          {/* Sidebar Header */}
          <div className="flex items-center justify-between p-2 border-b bg-muted/50">
            {!isCollapsed && (
              <div className="flex items-center gap-2">
                <Files size={16} />
                <span className="text-sm font-medium">Files</span>
              </div>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="h-7 w-7 p-0"
            >
              {isCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
            </Button>
          </div>

          {/* File Tree - using TodoList pattern */}
          {!isCollapsed && (
            <div className="flex-1 overflow-hidden">
              <div className="h-full max-h-full overflow-y-auto">
                <div className="p-1 space-y-0.5">
                  {fileTree.map(node => renderNode(node))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Content Viewer */}
        <div className="flex flex-col flex-1">
          {selectedFile ? (
            <>
              {/* Content Header */}
              <div className="flex items-center justify-between p-3 border-b bg-muted/30">
                <div className="flex items-center gap-2">
                  <FileText size={16} className="text-green-500" />
                  <span className="text-sm font-medium">{selectedFile}</span>
                  <span className="text-xs text-muted-foreground">({getLanguage(selectedFile)})</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopyContent}
                  className="h-7 gap-1.5"
                >
                  <Copy size={14} />
                  Copy
                </Button>
              </div>

              {/* Content Area - using TodoList pattern */}
              <div className="flex-1 overflow-hidden">
                <div className="h-full max-h-full overflow-y-auto">
                  <div className="p-4">
                    {isMarkdownFile(selectedFile) ? (
                      <MarkdownContent content={selectedContent} />
                    ) : (
                      <pre className="text-sm font-mono whitespace-pre-wrap break-all">
                        <code>{selectedContent}</code>
                      </pre>
                    )}
                  </div>
                </div>
              </div>

              {/* Content Footer */}
              <div className="flex items-center justify-between text-xs text-muted-foreground p-2 border-t bg-muted/20">
                <span>{selectedContent.split('\n').length} lines</span>
                <span>{selectedContent.length} characters</span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <div className="text-center">
                <FileText size={32} className="mx-auto mb-2 opacity-50" />
                <p className="text-sm">Select a file to view its content</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

FileExplorer.displayName = "FileExplorer";
