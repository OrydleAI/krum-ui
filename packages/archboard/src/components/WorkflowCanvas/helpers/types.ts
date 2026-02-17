/**
 * Type definitions for WorkflowCanvas helpers
 * 
 * Note: With the Zustand single-source-of-truth refactoring, most helper
 * types (NodesSetter, EdgesSetter, CommandHelperDeps) are no longer needed
 * as all state mutations go through the store.
 */
import type { Node, Edge } from '@xyflow/react';

// Re-export Node and Edge for convenience
export type { Node, Edge };

/**
 * Position type
 */
export interface Position {
  x: number;
  y: number;
}
