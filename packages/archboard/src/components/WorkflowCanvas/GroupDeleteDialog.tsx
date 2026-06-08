import React from 'react';

interface GroupDeleteDialogProps {
  isOpen: boolean;
  /** Whether the group exists in multiple views — controls "Remove from this view" option */
  isMultiView: boolean;
  onDeleteFromView: () => void;
  onDeleteFromModel: () => void;
  onCancel: () => void;
}

/**
 * Modal dialog for confirming group deletion.
 * - Multi-view groups: offers "Remove from this view" + "Delete from model"
 * - Single-view groups (with children): offers only "Delete from model"
 * - Single-view empty groups: handled at call site (direct delete, no dialog)
 */
export function GroupDeleteDialog({
  isOpen,
  isMultiView,
  onDeleteFromView,
  onDeleteFromModel,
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
          Choose how to remove this group.
        </p>
        <div className="flex flex-col gap-2">
          {isMultiView && (
            <button
              onClick={onDeleteFromView}
              className="w-full px-4 py-3 bg-[#1F1F1F] border border-[#333333] rounded-none text-left transition-colors hover:border-[#404040] hover:bg-[#262626]"
            >
              <div className="text-sm font-medium text-[#E5E5E5]">Remove from this view</div>
              <div className="text-xs text-[#888888] mt-0.5">
                Hide the group from this diagram — it remains in other views and the model
              </div>
            </button>
          )}
          <button
            onClick={onDeleteFromModel}
            className="w-full px-4 py-3 bg-transparent border border-[rgba(255,74,74,0.25)] rounded-none text-left transition-colors hover:bg-[rgba(255,74,74,0.08)] hover:border-[rgba(255,74,74,0.45)]"
          >
            <div className="text-sm font-medium text-[#FF4A4A]">Delete from model</div>
            <div className="text-xs text-[#888888] mt-0.5">
              Permanently remove the group from all views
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
