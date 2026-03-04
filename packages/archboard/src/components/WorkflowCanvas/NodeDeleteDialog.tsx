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
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999]"
      onKeyDown={handleKeyDown}
    >
      <div className="bg-gray-800 border border-gray-600 rounded-lg p-6 min-w-[420px] max-w-[520px] shadow-xl">
        <h3 className="text-lg font-semibold text-white mb-2">Delete {nodeCount === 1 ? 'Node' : 'Nodes'}</h3>
        <p className="text-gray-300 mb-6">
          {nodeCount === 1
            ? `This node also appears in ${viewLabel}.`
            : `These ${nodeCount} nodes also appear in ${viewLabel}.`}{' '}
          Do you want to remove {nodeCount === 1 ? 'it' : 'them'} from this diagram only, or delete{' '}
          {nodeCount === 1 ? 'it' : 'them'} from the model entirely?
        </p>
        <div className="flex flex-col gap-3">
          <button
            onClick={onDeleteFromDiagram}
            className="w-full px-4 py-3 bg-blue-500 hover:bg-blue-600 text-white rounded transition-colors text-left"
          >
            <div className="font-semibold">Remove from this diagram</div>
            <div className="text-sm text-blue-100 mt-1">
              The {itemLabel} will still exist in {viewLabel} and the model
            </div>
          </button>
          <button
            onClick={onDeleteFromModel}
            className="w-full px-4 py-3 bg-red-500 hover:bg-red-600 text-white rounded transition-colors text-left"
          >
            <div className="font-semibold">Delete from model (all diagrams)</div>
            <div className="text-sm text-red-100 mt-1">
              Permanently removes the {itemLabel} from every diagram — this cannot be undone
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
