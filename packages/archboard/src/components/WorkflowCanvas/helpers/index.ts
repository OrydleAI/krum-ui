/**
 * WorkflowCanvas Helpers
 * 
 * This module exports helper functions organized by category:
 * - nodeHelpers: Node creation and detection
 * - viewportHelpers: Position and coordinate transformations
 * 
 * Note: With the Zustand single-source-of-truth refactoring, many helpers
 * (selection, sync, delete, store operations) are now handled directly
 * by the store actions.
 */

// Node helpers
export {
  isGroupNode,
  getGroupChildren,
  findGroupWithChildren,
  createStickyNote,
} from './nodeHelpers';

// Viewport helpers
export {
  getSnappedCanvasPosition,
  getViewportCenter,
} from './viewportHelpers';

// Connection helpers
export {
  alignConnectionToDragStart,
} from './connectionHelpers';
export type {
  ConnectStartHandle,
} from './connectionHelpers';

// Types (only export what's still needed)
export type {
  Node,
  Edge,
  Position,
} from './types';
