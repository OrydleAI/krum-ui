/**
 * Custom hooks for WorkflowCanvas
 */
export { useDialogState } from './useDialogState';
export type { UseDialogStateReturn } from './useDialogState';

export { useKeyboardShortcuts } from './useKeyboardShortcuts';
export type { 
  UseKeyboardShortcutsOptions, 
  UseKeyboardShortcutsReturn,
  KeyboardShortcutRefs,
  KeyboardShortcutState,
  KeyboardShortcutUI,
  KeyboardShortcutActions,
  KeyboardShortcutConfig,
} from './useKeyboardShortcuts';

export { useContextMenuActions } from './useContextMenuActions';
export type { 
  UseContextMenuActionsOptions, 
  UseContextMenuActionsReturn,
  ContextMenuRefs,
  ContextMenuUI,
  ContextMenuActions,
  ContextMenuDialogs,
} from './useContextMenuActions';

// Re-export existing hooks
export { useConnectionValidation } from './useConnectionValidation';
export { useGroupBoundaries } from './useGroupBoundaries';
