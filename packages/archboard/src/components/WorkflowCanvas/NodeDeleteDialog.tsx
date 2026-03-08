import React from 'react';

interface NodeDeleteDialogProps {
  isOpen: boolean;
  /** Number of selected non-group nodes that exist in other diagrams. */
  nodeCount: number;
  /** Total number of diagrams (views) that will be affected by model deletion. */
  otherViewCount: number;
  onDeleteFromDiagram: () => void;
  onDeleteFromModel: () => void;
  onCancel: () => void;
}

/**
 * Modal dialog shown when deleting a node that exists in more than one diagram.
 *
 * Offers two choices:
 *   1. Remove from this diagram only — node stays in the model and other views.
 *   2. Delete from model — permanently removes from every diagram.
 */
export function NodeDeleteDialog({
  isOpen,
  nodeCount,
  otherViewCount,
  onDeleteFromDiagram,
  onDeleteFromModel,
  onCancel,
}: NodeDeleteDialogProps): React.ReactElement | null {
  if (!isOpen) return null;

  function handleKeyDown(event: React.KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  }

  const itemLabel = nodeCount === 1 ? 'node' : 'nodes';
  const viewLabel = otherViewCount === 1 ? '1 other diagram' : `${otherViewCount} other diagrams`;

  return (
    <div
      className="fixed inset-0 flex items-center justify-center z-[9999]"
      style={{ background: 'rgba(0,0,0,0.25)', backdropFilter: 'blur(10px)' }}
      onKeyDown={handleKeyDown}
    >
      <div
        className="bg-[#171717] border border-[#333333] rounded-none p-8 min-w-[420px] max-w-[520px]"
        style={{ boxShadow: '0 8px 48px rgba(0,0,0,0.5)' }}
      >
        <h3 className="text-base font-semibold text-[#E5E5E5] mb-1">
          Delete {nodeCount === 1 ? 'Node' : 'Nodes'}
        </h3>
        <p className="text-sm text-[#888888] mb-6 leading-relaxed">
          {nodeCount === 1
            ? `This node also appears in ${viewLabel}.`
            : `These ${nodeCount} nodes also appear in ${viewLabel}.`}{' '}
          Choose how to remove {nodeCount === 1 ? 'it' : 'them'}.
        </p>
        <div className="flex flex-col gap-2">
          <button
            onClick={onDeleteFromDiagram}
            className="w-full px-4 py-3 bg-[#1F1F1F] border border-[#333333] rounded-none text-left transition-colors hover:border-[#404040] hover:bg-[#262626] group"
          >
            <div className="text-sm font-medium text-[#E5E5E5]">Remove from this diagram</div>
            <div className="text-xs text-[#888888] mt-0.5">
              The {itemLabel} will still exist in {viewLabel} and the model
            </div>
          </button>
          <button
            onClick={onDeleteFromModel}
            className="w-full px-4 py-3 bg-transparent border border-[rgba(255,74,74,0.25)] rounded-none text-left transition-colors hover:bg-[rgba(255,74,74,0.08)] hover:border-[rgba(255,74,74,0.45)]"
          >
            <div className="text-sm font-medium text-[#FF4A4A]">Delete from model (all diagrams)</div>
            <div className="text-xs text-[#888888] mt-0.5">
              Permanently removes the {itemLabel} from every diagram — cannot be undone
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
