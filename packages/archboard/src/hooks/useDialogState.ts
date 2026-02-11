/**
 * Dialog state management hook
 * Consolidates rename, group delete, and color picker dialog state
 */
import { useState, useCallback } from 'react';

export interface UseDialogStateReturn {
  // Rename dialog
  showRenameDialog: boolean;
  renameValue: string;
  renamingNodeId: string | null;
  openRenameDialog: (nodeId: string, currentValue: string) => void;
  closeRenameDialog: () => void;
  setRenameValue: (value: string) => void;
  
  // Group delete dialog
  showGroupDeleteDialog: boolean;
  groupToDelete: { id: string; childCount: number } | null;
  openGroupDeleteDialog: (groupId: string, childCount: number) => void;
  closeGroupDeleteDialog: () => void;
  
  // Color picker dialog
  showColorPicker: boolean;
  colorPickerNodeIds: string[];
  colorPickerCurrentColor: string;
  colorPickerPosition: { x: number; y: number };
  openColorPicker: (nodeIds: string[], currentColor: string, position: { x: number; y: number }) => void;
  closeColorPicker: () => void;
}

/**
 * Hook for managing all dialog state in WorkflowCanvas
 */
export function useDialogState(): UseDialogStateReturn {
  // Rename dialog state
  const [showRenameDialog, setShowRenameDialog] = useState(false);
  const [renameValue, setRenameValueState] = useState('');
  const [renamingNodeId, setRenamingNodeId] = useState<string | null>(null);

  // Group delete dialog state
  const [showGroupDeleteDialog, setShowGroupDeleteDialog] = useState(false);
  const [groupToDelete, setGroupToDelete] = useState<{ id: string; childCount: number } | null>(null);

  // Color picker dialog state
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [colorPickerNodeIds, setColorPickerNodeIds] = useState<string[]>([]);
  const [colorPickerCurrentColor, setColorPickerCurrentColor] = useState('');
  const [colorPickerPosition, setColorPickerPosition] = useState({ x: 0, y: 0 });

  // Rename dialog actions
  const openRenameDialog = useCallback((nodeId: string, currentValue: string) => {
    setRenamingNodeId(nodeId);
    setRenameValueState(currentValue);
    setShowRenameDialog(true);
  }, []);

  const closeRenameDialog = useCallback(() => {
    setShowRenameDialog(false);
    setRenamingNodeId(null);
    setRenameValueState('');
  }, []);

  const setRenameValue = useCallback((value: string) => {
    setRenameValueState(value);
  }, []);

  // Group delete dialog actions
  const openGroupDeleteDialog = useCallback((groupId: string, childCount: number) => {
    setGroupToDelete({ id: groupId, childCount });
    setShowGroupDeleteDialog(true);
  }, []);

  const closeGroupDeleteDialog = useCallback(() => {
    setShowGroupDeleteDialog(false);
    setGroupToDelete(null);
  }, []);

  // Color picker dialog actions
  const openColorPicker = useCallback((nodeIds: string[], currentColor: string, position: { x: number; y: number }) => {
    setColorPickerNodeIds(nodeIds);
    setColorPickerCurrentColor(currentColor);
    setColorPickerPosition(position);
    setShowColorPicker(true);
  }, []);

  const closeColorPicker = useCallback(() => {
    setShowColorPicker(false);
    setColorPickerNodeIds([]);
    setColorPickerCurrentColor('');
  }, []);

  return {
    showRenameDialog,
    renameValue,
    renamingNodeId,
    openRenameDialog,
    closeRenameDialog,
    setRenameValue,
    showGroupDeleteDialog,
    groupToDelete,
    openGroupDeleteDialog,
    closeGroupDeleteDialog,
    showColorPicker,
    colorPickerNodeIds,
    colorPickerCurrentColor,
    colorPickerPosition,
    openColorPicker,
    closeColorPicker,
  };
}
