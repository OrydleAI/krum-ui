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
    <div
      className="fixed inset-0 flex items-center justify-center z-[9999]"
      style={{ background: 'rgba(0,0,0,0.25)', backdropFilter: 'blur(10px)' }}
    >
      <div
        className="bg-[#171717] border border-[#333333] rounded-none p-8 min-w-[320px] max-w-[420px] w-full"
        style={{ boxShadow: '0 8px 48px rgba(0,0,0,0.5)' }}
      >
        <h3 className="text-base font-semibold text-[#E5E5E5] mb-4">Rename node</h3>
        <input
          type="text"
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          autoFocus
          placeholder="Enter new name…"
          className="w-full px-3 py-2 bg-[#1F1F1F] border border-[#333333] rounded-none text-sm text-[#E5E5E5] placeholder-[#888888] focus:outline-none focus:border-[#3B82F6] transition-colors"
          style={{ boxShadow: 'none' }}
        />
        <div className="flex justify-end gap-2 mt-5">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm text-[#888888] hover:text-[#E5E5E5] border border-[#333333] rounded-none transition-colors hover:border-[#404040]"
          >
            Cancel
          </button>
          <button
            onClick={onSubmit}
            disabled={!value.trim()}
            className="px-4 py-2 text-sm font-medium text-white bg-[#3B82F6] rounded-none transition-colors hover:bg-[#137fec] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Rename
          </button>
        </div>
      </div>
    </div>
  );
}
