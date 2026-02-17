/**
 * Debug logging utility that can be disabled in production.
 * Provides structured logging with category prefixes.
 */

// Enable debug logging based on environment or localStorage flag
const isDebugEnabled = (): boolean => {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('debug') === 'true' || process.env.NODE_ENV === 'development';
  }
  return false;
};

type LogCategory = 
  | 'DRAG'
  | 'EXPAND'
  | 'SHRINK'
  | 'ATTACH'
  | 'GROUP'
  | 'IMPORT'
  | 'STORE'
  | 'AUTH'
  | 'API'
  | 'EDGE'
  | 'SELECTION'
  | 'COLLAPSE'
  | 'CONTEXT_MENU';

const categoryEmojis: Record<LogCategory, string> = {
  DRAG: '🎯',
  EXPAND: '🔄',
  SHRINK: '🔍',
  ATTACH: '🔗',
  GROUP: '📦',
  IMPORT: '📥',
  STORE: '🗄️',
  AUTH: '🔐',
  API: '📡',
  EDGE: '↔️',
  SELECTION: '✅',
  COLLAPSE: '📁',
  CONTEXT_MENU: '📋',
};

/**
 * Logs a debug message with a category prefix.
 * Only logs when debug mode is enabled.
 */
export function debugLog(
  category: LogCategory,
  message: string,
  data?: unknown
): void {
  if (!isDebugEnabled()) return;

  const emoji = categoryEmojis[category] || '📝';
  const prefix = `${emoji} ${category}:`;

  if (data !== undefined) {
    console.log(prefix, message, data);
  } else {
    console.log(prefix, message);
  }
}

/**
 * Logs a debug error message with a category prefix.
 * Only logs when debug mode is enabled.
 */
export function debugError(
  category: LogCategory,
  message: string,
  error?: unknown
): void {
  if (!isDebugEnabled()) return;

  const emoji = categoryEmojis[category] || '❌';
  const prefix = `${emoji} ${category} ERROR:`;

  if (error !== undefined) {
    console.error(prefix, message, error);
  } else {
    console.error(prefix, message);
  }
}

/**
 * Logs a debug warning message with a category prefix.
 * Only logs when debug mode is enabled.
 */
export function debugWarn(
  category: LogCategory,
  message: string,
  data?: unknown
): void {
  if (!isDebugEnabled()) return;

  const emoji = categoryEmojis[category] || '⚠️';
  const prefix = `${emoji} ${category} WARN:`;

  if (data !== undefined) {
    console.warn(prefix, message, data);
  } else {
    console.warn(prefix, message);
  }
}

/**
 * Helper to enable/disable debug mode at runtime.
 */
export function setDebugMode(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    if (enabled) {
      localStorage.setItem('debug', 'true');
    } else {
      localStorage.removeItem('debug');
    }
  }
}

// Export a convenience object for runtime control
export const debug = {
  log: debugLog,
  error: debugError,
  warn: debugWarn,
  setEnabled: setDebugMode,
};
