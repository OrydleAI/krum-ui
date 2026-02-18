/**
 * File Tree Cache
 * LRU cache for storing file trees to reduce API calls
 */

import { FileNode } from '@/lib/types/sandbox';

interface CacheEntry {
  tree: FileNode;
  timestamp: number;
  sandboxId: string;
  basePath: string;
}

class FileTreeCache {
  private cache: Map<string, CacheEntry>;
  private maxSize: number;
  private ttl: number; // Time to live in milliseconds

  constructor(maxSize: number = 50, ttlMinutes: number = 5) {
    this.cache = new Map();
    this.maxSize = maxSize;
    this.ttl = ttlMinutes * 60 * 1000;
  }

  /**
   * Generate cache key from sandbox ID and path
   */
  private getCacheKey(sandboxId: string, basePath: string): string {
    return `${sandboxId}:${basePath}`;
  }

  /**
   * Check if cache entry is still valid
   */
  private isValid(entry: CacheEntry): boolean {
    return Date.now() - entry.timestamp < this.ttl;
  }

  /**
   * Get tree from cache
   */
  get(sandboxId: string, basePath: string): FileNode | null {
    const key = this.getCacheKey(sandboxId, basePath);
    const entry = this.cache.get(key);

    if (!entry) {
      return null;
    }

    if (!this.isValid(entry)) {
      this.cache.delete(key);
      return null;
    }

    // Move to end (LRU)
    this.cache.delete(key);
    this.cache.set(key, entry);

    return entry.tree;
  }

  /**
   * Set tree in cache
   */
  set(sandboxId: string, basePath: string, tree: FileNode): void {
    const key = this.getCacheKey(sandboxId, basePath);

    // Remove oldest entry if cache is full
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) {
        this.cache.delete(firstKey);
      }
    }

    this.cache.set(key, {
      tree,
      timestamp: Date.now(),
      sandboxId,
      basePath,
    });
  }

  /**
   * Invalidate cache for specific sandbox
   */
  invalidateSandbox(sandboxId: string): void {
    const keysToDelete: string[] = [];

    for (const [key, entry] of this.cache.entries()) {
      if (entry.sandboxId === sandboxId) {
        keysToDelete.push(key);
      }
    }

    keysToDelete.forEach(key => this.cache.delete(key));
  }

  /**
   * Invalidate specific path in sandbox
   */
  invalidate(sandboxId: string, basePath: string): void {
    const key = this.getCacheKey(sandboxId, basePath);
    this.cache.delete(key);
  }

  /**
   * Clear entire cache
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get cache statistics
   */
  getStats(): {
    size: number;
    maxSize: number;
    ttlMinutes: number;
    entries: { sandboxId: string; basePath: string; age: number }[];
  } {
    const entries = Array.from(this.cache.values()).map(entry => ({
      sandboxId: entry.sandboxId,
      basePath: entry.basePath,
      age: Math.floor((Date.now() - entry.timestamp) / 1000 / 60), // minutes
    }));

    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      ttlMinutes: this.ttl / 1000 / 60,
      entries,
    };
  }

  /**
   * Clean expired entries
   */
  cleanExpired(): number {
    let cleaned = 0;
    const keysToDelete: string[] = [];

    for (const [key, entry] of this.cache.entries()) {
      if (!this.isValid(entry)) {
        keysToDelete.push(key);
      }
    }

    keysToDelete.forEach(key => {
      this.cache.delete(key);
      cleaned++;
    });

    return cleaned;
  }
}

// Export singleton instance
export const fileTreeCache = new FileTreeCache();
const fileTreeInFlight = new Map<string, Promise<FileNode>>();

/**
 * Hook-friendly cache getter with React-Query style interface
 */
export async function getCachedFileTree(
  sandboxId: string,
  basePath: string,
  fetcher: () => Promise<FileNode>
): Promise<FileNode> {
  const cacheKey = `${sandboxId}:${basePath}`;

  // Try cache first
  const cached = fileTreeCache.get(sandboxId, basePath);
  if (cached) {
    return cached;
  }

  // Deduplicate concurrent fetches for the same key
  const existingInFlight = fileTreeInFlight.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  // Fetch from API
  const inFlight = (async () => {
    const tree = await fetcher();
    // Store in cache
    fileTreeCache.set(sandboxId, basePath, tree);
    return tree;
  })();

  fileTreeInFlight.set(cacheKey, inFlight);

  try {
    return await inFlight;
  } finally {
    fileTreeInFlight.delete(cacheKey);
  }
}

/**
 * Prefetch file trees for common paths
 */
export async function prefetchCommonPaths(
  sandboxId: string,
  workDir: string,
  fetcher: (path: string) => Promise<FileNode>
): Promise<void> {
  const commonPaths = [
    workDir,
    `${workDir}/src`,
    `${workDir}/lib`,
    `${workDir}/components`,
    `${workDir}/app`,
  ];

  await Promise.allSettled(
    commonPaths.map(async path => {
      try {
        const tree = await fetcher(path);
        fileTreeCache.set(sandboxId, path, tree);
      } catch (error) {
        // Silently fail for prefetch
        console.debug(`Failed to prefetch ${path}:`, error);
      }
    })
  );
}
