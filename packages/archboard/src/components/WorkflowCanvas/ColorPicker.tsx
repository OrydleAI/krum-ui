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
  position 
}) => {
  const handleColorClick = useCallback((color: string) => {
    onColorSelect(color);
    onClose();
  }, [onColorSelect, onClose]);

  const handleOverlayClick = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 bg-black bg-opacity-25 z-[9999]" onClick={handleOverlayClick}>
      <div 
        className="absolute bg-white border border-gray-300 rounded-lg shadow-lg p-3"
        style={{
          left: position.x,
          top: position.y,
        }}
      >
        <div className="grid grid-cols-4 gap-2">
          {colors.map((color) => (
            <button
              key={color}
              className={`w-8 h-8 rounded border-2 transition-all hover:scale-110 ${currentColor === color ? 'border-gray-800 border-4' : 'border-gray-300'}`}
              style={{ backgroundColor: color }}
              onClick={() => handleColorClick(color)}
              title={`Select ${color}`}
              aria-label={`Select color ${color}`}
            >
              {currentColor === color && (
                <div className="text-gray-800 font-bold text-sm">✓</div>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ColorPicker;
