/**
 * File Tree Prefetch Utilities
 * Background prefetching of folders and file contents
 */

import { FileNode } from '@/lib/types/sandbox';
import { useFileSystemStore } from '@/lib/stores/file-system-store';
import { isHeavyDirectory, shouldPrefetchFile, PREFETCH_CONFIG } from '@/lib/constants/file-tree';

/**
 * Prefetch direct subfolders in the background
 * Skips heavy directories to avoid unnecessary API calls
 */
export async function prefetchSubfolders(sandboxId: string, children: FileNode[] | undefined) {
  if (!children || children.length === 0) return;

  const { inFlightByPath, setInFlight, updateNodeChildren } = useFileSystemStore.getState();

  // Filter to only folders, skip heavy directories
  const foldersToPreload = children.filter(
    child => child.type === 'folder' && !isHeavyDirectory(child.name)
  );

  // Limit concurrency to avoid overwhelming the API
  const MAX_CONCURRENT_PREFETCH = 3;
  
  for (let i = 0; i < foldersToPreload.length; i += MAX_CONCURRENT_PREFETCH) {
    const batch = foldersToPreload.slice(i, i + MAX_CONCURRENT_PREFETCH);
    
    // Fetch batch in parallel
    await Promise.all(
      batch.map(async (folder) => {
        // Skip if already has children or already in-flight
        if (folder.children?.length || inFlightByPath.has(folder.path)) {
          return;
        }

        try {
          setInFlight(folder.path, true);
          
          const response = await fetch(
            `/api/sandbox/${sandboxId}/files/tree?path=${encodeURIComponent(folder.path)}`
          );

          if (response.ok) {
            const data = await response.json();
            if (data.success && data.tree) {
              updateNodeChildren(sandboxId, folder.path, data.tree);
              
              // Recursively prefetch file contents for this folder
              prefetchFileContents(sandboxId, data.tree);
            }
          }
        } catch (error) {
          // Silent fail for prefetch
        } finally {
          setInFlight(folder.path, false);
        }
      })
    );
  }
}

/**
 * Prefetch file contents for small text/code files
 * Only prefetches files that match criteria (size, type)
 */
export async function prefetchFileContents(sandboxId: string, children: FileNode[] | undefined) {
  if (!children || children.length === 0) return;

  const { inFlightFilesByPath, setFileInFlight, openFiles, setFileContent } = useFileSystemStore.getState();

  // Filter to files that should be prefetched
  const filesToPrefetch = children
    .filter(child => 
      child.type === 'file' &&
      shouldPrefetchFile(child.name, child.size) &&
      !openFiles.has(child.path) && // Skip already cached
      !inFlightFilesByPath.has(child.path) // Skip in-flight
    )
    .slice(0, PREFETCH_CONFIG.MAX_FILES_PER_FOLDER); // Limit per folder

  if (filesToPrefetch.length === 0) return;

  // Prefetch files in parallel (max 4 concurrent)
  const MAX_CONCURRENT_FILE_PREFETCH = 4;
  
  for (let i = 0; i < filesToPrefetch.length; i += MAX_CONCURRENT_FILE_PREFETCH) {
    const batch = filesToPrefetch.slice(i, i + MAX_CONCURRENT_FILE_PREFETCH);
    
    await Promise.all(
      batch.map(async (file) => {
        try {
          setFileInFlight(file.path, true);
          
          const response = await fetch(
            `/api/sandbox/${sandboxId}/files/read?path=${encodeURIComponent(file.path)}`
          );

          if (response.ok) {
            const data = await response.json();
            
            if (data.success) {
              // Store in cache for instant open
              setFileContent(file.path, {
                path: file.path,
                content: data.content,
                fileType: data.fileType,
                language: data.language,
                size: data.size,
              });
            }
          }
        } catch (error) {
          // Silent fail for prefetch
        } finally {
          setFileInFlight(file.path, false);
        }
      })
    );
  }
}
