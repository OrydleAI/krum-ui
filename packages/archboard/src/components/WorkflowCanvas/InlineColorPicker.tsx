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

  return (
    <div 
      className="fixed inset-0 z-[10000] bg-black bg-opacity-10" 
      onClick={handleOverlayClick}
    >
      <div 
        className="absolute bg-white border border-gray-300 rounded-lg p-3 shadow-lg z-[10001]"
        style={{
          left: position.x,
          top: position.y,
        }}
      >
        <div className="flex gap-2">
          {STICKY_NOTE_COLORS.map((color) => (
            <button
              key={color}
              className={`w-8 h-8 rounded border-2 cursor-pointer flex items-center justify-center transition-all hover:scale-110 ${currentColor === color ? 'border-blue-500 border-3' : 'border-gray-300'}`}
              style={{ 
                backgroundColor: color,
              }}
              onClick={() => handleColorClick(color)}
              title={`Select ${color}`}
              aria-label={`Select color ${color}`}
            >
              {currentColor === color && (
                <div className="text-blue-500 font-bold">✓</div>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default InlineColorPicker;
