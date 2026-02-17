import React from 'react';

interface RenameDialogProps {
  isOpen: boolean;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

/**
 * Modal dialog for renaming nodes.
 */
export function RenameDialog({
  isOpen,
  value,
  onChange,
  onSubmit,
  onCancel,
}: RenameDialogProps): React.ReactElement | null {
  if (!isOpen) return null;

  function handleKeyDown(event: React.KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      onSubmit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>): void {
    onChange(event.target.value);
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999]">
      <div className="bg-gray-800 border border-gray-600 rounded-lg p-6 min-w-[300px] shadow-xl">
        <h3 className="text-lg font-semibold text-white mb-4">Rename Node</h3>
        <input
          type="text"
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          autoFocus
          placeholder="Enter new name..."
          className="w-full px-3 py-2 bg-gray-600 border border-gray-500 rounded text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
        />
        <div className="flex justify-end gap-2 mt-4">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onSubmit}
            className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            disabled={!value.trim()}
          >
            Rename
          </button>
        </div>
      </div>
    </div>
  );
}
