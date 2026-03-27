'use client';

import { useState } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { FileTreeNode } from '@/components/file-system/file-tree-node';
import { ChevronRight, ChevronDown, HardDrive } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PersistentFilesSectionProps {
  nodes: FileNode[];
  sandboxId: string;
  onFileSelect: (node: FileNode) => void;
}

export function PersistentFilesSection({
  nodes,
  sandboxId,
  onFileSelect,
}: PersistentFilesSectionProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  if (nodes.length === 0) return null;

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
        <HardDrive className="w-3 h-3 shrink-0" />
        <span>Persistent</span>
        <span className="ml-auto font-mono text-[10px] opacity-60">{nodes.length}</span>
      </button>
      {isExpanded && (
        <div className="pl-0">
          {nodes.map((node) => (
            <FileTreeNode
              key={node.path}
              node={node}
              sandboxId={sandboxId}
              depth={0}
              onFileSelect={onFileSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}
