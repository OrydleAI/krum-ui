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
      className="fixed inset-0 flex items-center justify-center z-[9999]"
      style={{ background: 'rgba(0,0,0,0.25)', backdropFilter: 'blur(10px)' }}
      onKeyDown={handleKeyDown}
    >
      <div
        className="bg-[#171717] border border-[#333333] rounded-none p-8 min-w-[400px] max-w-[480px]"
        style={{ boxShadow: '0 8px 48px rgba(0,0,0,0.5)' }}
      >
        <h3 className="text-base font-semibold text-[#E5E5E5] mb-1">Delete Group</h3>
        <p className="text-sm text-[#888888] mb-6 leading-relaxed">
          This group contains {childCount} {childCount === 1 ? 'item' : 'items'}.
          Choose what to do with {childCount === 1 ? 'it' : 'them'}.
        </p>
        <div className="flex flex-col gap-2">
          <button
            onClick={onDeleteGroupOnly}
            className="w-full px-4 py-3 bg-[#1F1F1F] border border-[#333333] rounded-none text-left transition-colors hover:border-[#404040] hover:bg-[#262626]"
          >
            <div className="text-sm font-medium text-[#E5E5E5]">Delete group only</div>
            <div className="text-xs text-[#888888] mt-0.5">
              Keep the {childCount} {childCount === 1 ? 'item' : 'items'} and remove them from the group
            </div>
          </button>
          <button
            onClick={onDeleteWithChildren}
            className="w-full px-4 py-3 bg-transparent border border-[rgba(255,74,74,0.25)] rounded-none text-left transition-colors hover:bg-[rgba(255,74,74,0.08)] hover:border-[rgba(255,74,74,0.45)]"
          >
            <div className="text-sm font-medium text-[#FF4A4A]">Delete group and all contents</div>
            <div className="text-xs text-[#888888] mt-0.5">
              Permanently delete the group and all {childCount} {childCount === 1 ? 'item' : 'items'} inside it
            </div>
          </button>
          <button
            onClick={onCancel}
            className="w-full px-4 py-2 text-sm text-[#888888] hover:text-[#E5E5E5] transition-colors mt-1"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
