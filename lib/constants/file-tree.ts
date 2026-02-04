/**
 * File Tree Constants
 */

/**
 * Heavy directories that should not be auto-fetched
 * These directories are shown in the UI but only fetched when explicitly expanded
 */
export const HEAVY_DIRECTORIES = [
  'node_modules',
  'venv',
  '.venv',
  '.git',
  '.next',
  '.turbo',
  'dist',
  'build',
  '.cache',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
] as const;

/**
 * File content prefetch configuration
 */
export const PREFETCH_CONFIG = {
  /** Maximum file size to prefetch (64KB) */
  MAX_FILE_SIZE: 64 * 1024,
  /** Maximum number of files to prefetch per folder */
  MAX_FILES_PER_FOLDER: 8,
  /** File extensions to prefetch */
  PREFETCH_EXTENSIONS: [
    '.txt', '.md', '.markdown',
    '.js', '.jsx', '.ts', '.tsx',
    '.py', '.java', '.c', '.cpp', '.h',
    '.css', '.scss', '.sass',
    '.json', '.yaml', '.yml', '.toml',
    '.sh', '.bash',
    '.env', '.env.example',
    '.gitignore', '.dockerignore',
    'README', 'LICENSE',
  ] as const,
} as const;

/**
 * Check if a directory name is in the heavy directories list
 */
export function isHeavyDirectory(name: string): boolean {
  return HEAVY_DIRECTORIES.includes(name as any);
}

/**
 * Check if a file should be prefetched based on extension and size
 */
export function shouldPrefetchFile(fileName: string, size?: number): boolean {
  // Check size limit if provided
  if (size !== undefined && size > PREFETCH_CONFIG.MAX_FILE_SIZE) {
    return false;
  }
  
  const lowerName = fileName.toLowerCase();
  
  // Check if file matches prefetch extensions
  return PREFETCH_CONFIG.PREFETCH_EXTENSIONS.some(ext => 
    lowerName.endsWith(ext.toLowerCase())
  );
}
