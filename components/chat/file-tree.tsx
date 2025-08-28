"use client";

import React, { useState, useMemo, useCallback } from "react";
import { FileText, Folder, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

interface FileTreeProps {
  files: Record<string, string>;
  onFileSelect: (fileName: string, content: string) => void;
  selectedFile?: string;
}

interface FileNode {
  name: string;
  path: string;
  type: "file" | "folder";
  children: FileNode[];
  content?: string;
}

/**
 * File Tree Component following Deep Agents patterns
 * Displays files from agent memory state with hierarchical structure
 * Real-time updates from LangGraph stream via handleUpdateEvent
 */
export const FileTree = React.memo<FileTreeProps>(({ files, onFileSelect, selectedFile }) => {
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());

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

  const handleFileClick = useCallback((node: FileNode) => {
    if (node.type === "file" && node.content !== undefined) {
      onFileSelect(node.name, node.content);
    }
  }, [onFileSelect]);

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
                className={`w-full justify-start gap-2 h-8 px-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50`}
                style={{ paddingLeft: `${depth * 16 + 8}px` }}
              >
                {isExpanded ? (
                  <FolderOpen size={16} className="text-blue-500" />
                ) : (
                  <Folder size={16} className="text-blue-500" />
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
        onClick={() => handleFileClick(node)}
        className={`w-full justify-start gap-2 h-8 px-2 text-sm hover:bg-muted/50 ${
          isSelected 
            ? "bg-accent text-accent-foreground" 
            : "text-muted-foreground hover:text-foreground"
        }`}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
      >
        <FileText size={16} className="text-green-500" />
        <span className="truncate">{node.name}</span>
      </Button>
    );
  }, [expandedFolders, selectedFile, toggleFolder, handleFileClick]);

  if (Object.keys(files).length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-32 text-muted-foreground">
        <FileText size={24} className="mb-2 opacity-50" />
        <p className="text-sm">No files generated yet</p>
      </div>
    );
  }

  return (
    <ScrollArea className="flex-1">
      <div className="p-2 space-y-1">
        {fileTree.map(node => renderNode(node))}
      </div>
    </ScrollArea>
  );
});

FileTree.displayName = "FileTree";
