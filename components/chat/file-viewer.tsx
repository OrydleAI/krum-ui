"use client";

import React, { useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileText, X, Copy } from "lucide-react";
import { toast } from "sonner";

interface FileViewerProps {
  fileName: string;
  content: string;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * File Viewer Component following Deep Agents patterns
 * Modal dialog displaying file content with syntax highlighting
 * Triggered from file tree clicks on agent-generated files
 */
export const FileViewer = React.memo<FileViewerProps>(({ 
  fileName, 
  content, 
  isOpen, 
  onClose 
}) => {
  // Detect language from file extension for syntax highlighting context
  const language = useMemo(() => {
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
  }, [fileName]);

  const handleCopyContent = async () => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success("Content copied to clipboard");
    } catch (error) {
      toast.error("Failed to copy content");
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[80vh] flex flex-col">
        <DialogHeader className="flex-row items-center justify-between space-y-0 pb-4">
          <div className="flex items-center gap-2">
            <FileText size={20} className="text-green-500" />
            <DialogTitle className="text-lg font-semibold">{fileName}</DialogTitle>
            <span className="text-sm text-muted-foreground">({language})</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyContent}
              className="gap-2"
            >
              <Copy size={16} />
              Copy
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X size={20} />
            </Button>
          </div>
        </DialogHeader>
        
        <ScrollArea className="flex-1 rounded-md border">
          <div className="p-4">
            {/* For now using pre tag, can be enhanced with react-syntax-highlighter later */}
            <pre className="text-sm font-mono whitespace-pre-wrap break-all">
              <code>{content}</code>
            </pre>
          </div>
        </ScrollArea>

        <div className="flex items-center justify-between text-sm text-muted-foreground pt-2">
          <span>{content.split('\n').length} lines</span>
          <span>{content.length} characters</span>
        </div>
      </DialogContent>
    </Dialog>
  );
});

FileViewer.displayName = "FileViewer";
