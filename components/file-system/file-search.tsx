'use client';

/**
 * FileSearch Component
 * Search functionality for file tree
 */

import { useState, useEffect, useMemo } from 'react';
import { FileNode } from '@/lib/types/sandbox';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { searchFileTree, getFileIcon, getFolderIcon, iconComponents } from '@/lib/utils/file-tree';
import { cn } from '@/lib/utils';
import { Search, X, File } from 'lucide-react';

interface FileSearchProps {
  tree: FileNode | null;
  onFileSelect?: (node: FileNode) => void;
  placeholder?: string;
}

export function FileSearch({
  tree,
  onFileSelect,
  placeholder = 'Search files...',
}: FileSearchProps) {
  const [isFocused, setIsFocused] = useState(false);
  const { searchQuery, setSearchQuery, clearSearch } = useFileSystemStore();

  // Search results
  const results = useMemo(() => {
    if (!tree || !searchQuery.trim()) {
      return [];
    }
    return searchFileTree(tree, searchQuery);
  }, [tree, searchQuery]);

  const handleClear = () => {
    setSearchQuery('');
    clearSearch();
  };

  const handleSelectResult = (node: FileNode) => {
    onFileSelect?.(node);
    handleClear();
  };

  useEffect(() => {
    // Clear search on unmount
    return () => {
      clearSearch();
    };
  }, [clearSearch]);

  return (
    <div className="relative">
      {/* Search input */}
      <div
        className={cn(
          'flex items-center gap-2 px-3 py-2 border rounded-lg transition-colors',
          isFocused ? 'border-primary ring-2 ring-primary/20' : 'border-input'
        )}
      >
        <Search className="w-4 h-4 text-muted-foreground shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setTimeout(() => setIsFocused(false), 200)}
          placeholder={placeholder}
          className="flex-1 bg-transparent outline-none text-sm placeholder:text-muted-foreground"
        />
        {searchQuery && (
          <button
            onClick={handleClear}
            className="p-0.5 hover:bg-secondary rounded transition-colors"
            aria-label="Clear search"
          >
            <X className="w-3.5 h-3.5 text-muted-foreground" />
          </button>
        )}
      </div>

      {/* Search results dropdown */}
      {searchQuery && results.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-popover border border-border rounded-lg shadow-lg z-50 max-h-[300px] overflow-y-auto">
          <div className="p-1">
            {results.slice(0, 20).map((result) => (
              <button
                key={result.path}
                onClick={() => handleSelectResult(result)}
                className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-secondary rounded-md text-left transition-colors"
              >
                <span className="shrink-0">
                  {(() => {
                    const iconName = result.type === 'folder'
                      ? getFolderIcon(false)
                      : getFileIcon(result.name);
                    const Icon = iconComponents[iconName] || File;
                    return <Icon className={cn(
                      "w-4 h-4",
                      result.type === 'folder' ? "text-blue-400" : "text-muted-foreground"
                    )} />;
                  })()}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">
                    {result.name}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    {result.path}
                  </div>
                </div>
              </button>
            ))}
            {results.length > 20 && (
              <div className="px-2 py-1.5 text-xs text-muted-foreground text-center">
                +{results.length - 20} more results
              </div>
            )}
          </div>
        </div>
      )}

      {/* No results */}
      {searchQuery && results.length === 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-popover border border-border rounded-lg shadow-lg z-50">
          <div className="px-4 py-3 text-sm text-muted-foreground text-center">
            No files found matching "{searchQuery}"
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Quick search keyboard shortcut indicator
 */
export function SearchShortcut() {
  return (
    <div className="flex items-center gap-1 text-xs text-muted-foreground">
      <kbd className="px-1.5 py-0.5 bg-secondary border border-border rounded text-[10px]">
        Ctrl
      </kbd>
      <span>+</span>
      <kbd className="px-1.5 py-0.5 bg-secondary border border-border rounded text-[10px]">
        F
      </kbd>
    </div>
  );
}
