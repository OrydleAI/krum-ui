import React, { useCallback } from 'react';
import { STICKY_NOTE_COLORS } from '../../constants/colors';

interface InlineColorPickerProps {
  currentColor?: string;
  onColorSelect: (color: string) => void;
  onClose: () => void;
  position: { x: number; y: number };
}

const InlineColorPicker: React.FC<InlineColorPickerProps> = ({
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

  return (
    <div
      className="fixed inset-0 z-[10000]"
      style={{ background: 'rgba(0,0,0,0.15)', backdropFilter: 'blur(4px)' }}
      onClick={handleOverlayClick}
    >
      <div
        className="absolute bg-[#1F1F1F] border border-[#333333] rounded-none p-3 z-[10001]"
        style={{
          left: position.x,
          top: position.y,
          boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
        }}
      >
        <div className="flex gap-2">
          {STICKY_NOTE_COLORS.map((color) => (
            <button
              key={color}
              className={`w-8 h-8 rounded-none border-2 cursor-pointer flex items-center justify-center transition-all hover:scale-110 ${
                currentColor === color ? 'border-[#3B82F6]' : 'border-[#333333] hover:border-[#404040]'
              }`}
              style={{ backgroundColor: color }}
              onClick={() => handleColorClick(color)}
              title={`Select ${color}`}
              aria-label={`Select color ${color}`}
            >
              {currentColor === color && (
                <span className="text-[#3B82F6] font-bold text-xs">✓</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default InlineColorPicker;
