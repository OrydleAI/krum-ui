import React, { useCallback } from 'react';
import { createPortal } from 'react-dom';

interface ColorPickerProps {
  currentColor?: string;
  onColorSelect: (color: string) => void;
  onClose: () => void;
  position: { x: number; y: number };
}

const colors = [
  '#fef9c3', // Light yellow (default)
  '#fed7aa', // Light orange
  '#fecaca', // Light red/pink
  '#bbf7d0', // Light green
  '#bfdbfe', // Light blue
  '#c7d2fe', // Light indigo
  '#e9d5ff', // Light purple
];

const ColorPicker: React.FC<ColorPickerProps> = ({
  currentColor,
  onColorSelect,
  onClose,
  position,
}) => {
  const handleColorClick = useCallback(
    (color: string) => {
      onColorSelect(color);
      onClose();
    },
    [onColorSelect, onClose],
  );

  const handleOverlayClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) {
        onClose();
      }
    },
    [onClose],
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[9999]"
      style={{ background: 'rgba(0,0,0,0.15)', backdropFilter: 'blur(4px)' }}
      onClick={handleOverlayClick}
    >
      <div
        className="absolute bg-[#1F1F1F] border border-[#333333] rounded-none p-3"
        style={{
          left: position.x,
          top: position.y,
          boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
        }}
      >
        <div className="grid grid-cols-4 gap-2">
          {colors.map((color) => (
            <button
              key={color}
              className={`w-8 h-8 rounded-none border-2 transition-all hover:scale-110 cursor-pointer ${
                currentColor === color ? 'border-[#3B82F6]' : 'border-[#333333] hover:border-[#404040]'
              }`}
              style={{ backgroundColor: color }}
              onClick={() => handleColorClick(color)}
              title={`Select ${color}`}
              aria-label={`Select color ${color}`}
            >
              {currentColor === color && (
                <span className="text-[#3B82F6] font-bold text-xs flex items-center justify-center w-full h-full">
                  ✓
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ColorPicker;
