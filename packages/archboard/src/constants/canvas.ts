/**
 * Canvas-related constants used throughout the workflow canvas components.
 * Centralizes magic numbers for maintainability and consistency.
 */

/** Boundary and padding constants for group resizing */
export const GROUP_PADDING = 25;
export const BOUNDARY_THRESHOLD = GROUP_PADDING;
export const PADDING = GROUP_PADDING;

/**
 * Extra top clearance added when creating groups so child nodes spawn
 * below the group label area (label ~6px offset + ~20px height + buffer).
 * Total top inset for children = GROUP_PADDING + GROUP_TOP_CLEARANCE = 45px.
 */
export const GROUP_TOP_CLEARANCE = 20;

/** Default node dimensions when measured values are unavailable */
export const DEFAULT_NODE_WIDTH = 150;
export const DEFAULT_NODE_HEIGHT = 50;

/** Default group dimensions */
export const DEFAULT_GROUP_WIDTH = 300;
export const DEFAULT_GROUP_HEIGHT = 200;

/** Default sticky note dimensions */
export const DEFAULT_STICKY_NOTE_WIDTH = 200;
export const DEFAULT_STICKY_NOTE_HEIGHT = 150;

/** Shrink threshold multiplier (prevents fighting between expand/shrink) */
export const SHRINK_THRESHOLD_MULTIPLIER = 2;

/** Autosave timing configuration */
export const AUTOSAVE_DEBOUNCE_MS = 3000;
export const SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;

/** Error message display duration */
export const ERROR_MESSAGE_DURATION_MS = 3000;
export const SUCCESS_MESSAGE_DURATION_MS = 3000;

/** Fit view configuration */
export const FIT_VIEW_PADDING = 0.1;
export const FIT_VIEW_MIN_ZOOM = 0.1;
export const FIT_VIEW_MAX_ZOOM = 2;

/** Imperative API fit view configuration (slightly different padding) */
export const IMPERATIVE_FIT_VIEW_PADDING = 0.15;

/** Delay for fitting view after workflow import */
export const FIT_VIEW_DELAY_MS = 100;

/** Delay for viewport restoration after import */
export const VIEWPORT_RESTORE_DELAY_MS = 100;

/** Delay for clearing selection after deletion */
export const SELECTION_CLEAR_DELAY_MS = 100;

/** Delay for parent group expansion */
export const PARENT_EXPAND_DELAY_MS = 10;
export const CHILD_GROUP_EXPAND_DELAY_MS = 15;
