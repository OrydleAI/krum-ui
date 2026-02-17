import React from 'react';

interface GroupDeleteDialogProps {
  isOpen: boolean;
  childCount: number;
  onDeleteGroupOnly: () => void;
  onDeleteWithChildren: () => void;
  onCancel: () => void;
}

/**
 * Modal dialog for confirming group deletion with options to keep or delete children.
 */
export function GroupDeleteDialog({
  isOpen,
  childCount,
  onDeleteGroupOnly,
  onDeleteWithChildren,
  onCancel,
}: GroupDeleteDialogProps): React.ReactElement | null {
  if (!isOpen) return null;

  function handleKeyDown(event: React.KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  }

  return (
    <div 
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999]"
      onKeyDown={handleKeyDown}
    >
      <div className="bg-gray-800 border border-gray-600 rounded-lg p-6 min-w-[400px] shadow-xl">
        <h3 className="text-lg font-semibold text-white mb-4">Delete Group</h3>
        <p className="text-gray-300 mb-6">
          This group contains {childCount} {childCount === 1 ? 'item' : 'items'}. 
          What would you like to do?
        </p>
        <div className="flex flex-col gap-3">
          <button
            onClick={onDeleteGroupOnly}
            className="w-full px-4 py-3 bg-blue-500 hover:bg-blue-600 text-white rounded transition-colors text-left"
          >
            <div className="font-semibold">Delete Group Only</div>
            <div className="text-sm text-blue-100 mt-1">
              Keep the {childCount} {childCount === 1 ? 'item' : 'items'} and remove them from the group
            </div>
          </button>
          <button
            onClick={onDeleteWithChildren}
            className="w-full px-4 py-3 bg-red-500 hover:bg-red-600 text-white rounded transition-colors text-left"
          >
            <div className="font-semibold">Delete Group and All Contents</div>
            <div className="text-sm text-red-100 mt-1">
              Permanently delete the group and all {childCount} {childCount === 1 ? 'item' : 'items'} inside it
            </div>
          </button>
          <button
            onClick={onCancel}
            className="w-full px-4 py-2 text-gray-400 hover:text-white transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
