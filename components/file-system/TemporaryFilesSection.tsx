'use client';

import { useState } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { FileTreeNode } from '@/components/file-system/file-tree-node';
import { ChevronRight, ChevronDown, Lock, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TemporaryFilesSectionProps {
  nodes: FileNode[];
  sandboxId: string;
  onFileSelect: (node: FileNode) => void;
}

export function TemporaryFilesSection({
  nodes,
  sandboxId,
  onFileSelect,
}: TemporaryFilesSectionProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const promotingPaths = useFileSystemStore((s) => s.promotingPaths);

  if (nodes.length === 0) return null;

  const promotingCount = nodes.filter((n) => promotingPaths.has(n.path)).length;

  return (
    <div>
      <button
        onClick={() => setIsExpanded((v) => !v)}
        className={cn(
          'flex items-center gap-1.5 w-full px-2 py-1 text-[11px] font-semibold uppercase tracking-wider',
          'text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors',
        )}
      >
        {isExpanded ? (
          <ChevronDown className="w-3 h-3 shrink-0" />
        ) : (
          <ChevronRight className="w-3 h-3 shrink-0" />
        )}
        <Lock className="w-3 h-3 shrink-0" />
        <span>Temporary</span>
        {promotingCount > 0 && (
          <Loader2 className="w-3 h-3 shrink-0 animate-spin text-yellow-500" />
        )}
        <span className="ml-auto font-mono text-[10px] opacity-60">{nodes.length}</span>
      </button>
      {isExpanded && (
        <div className="pl-0">
          {nodes.map((node) => {
            const isPromoting = promotingPaths.has(node.path);
            return (
              <div key={node.path} className="relative">
                {isPromoting && (
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 z-10">
                    <Loader2 className="w-3 h-3 animate-spin text-yellow-500" />
                  </div>
                )}
                <FileTreeNode
                  node={node}
                  sandboxId={sandboxId}
                  depth={0}
                  onFileSelect={onFileSelect}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
