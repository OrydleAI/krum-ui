import React, { memo, useState, useCallback, useRef, useEffect } from 'react';
import { NodeResizer, type NodeProps, useReactFlow } from '@xyflow/react';
import { useWorkflowStore } from '../../stores/workflowStore';
import { DEFAULT_STICKY_NOTE_COLOR } from '../../constants/colors';
import { NODE_MAX_WIDTH, NODE_MIN_WIDTH } from '../../constants/nodeTheme';
import { GRID_SIZE } from '../../utils/grid';

const StickyNoteNode = memo(function StickyNoteNode({ 
  id, 
  data, 
  selected
}: NodeProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [currentText, setCurrentText] = useState((data as Record<string, unknown>)?.text as string || 'New sticky note');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const nodeRef = useRef<HTMLDivElement>(null);
  
  
  const { updateNode, removeNode, saveToHistory, openMenu } = useWorkflowStore();
  const { getNode } = useReactFlow();

  const stickyData = data as Record<string, unknown>;
  const width = Math.min(Math.max((stickyData?.width as number) || 200, NODE_MIN_WIDTH), NODE_MAX_WIDTH);
  const height = (stickyData?.height as number) || 150;
  const color = (stickyData?.color as string) || DEFAULT_STICKY_NOTE_COLOR;

  // Handle text changes
  const handleTextChange = useCallback((newText: string) => {
    setCurrentText(newText);
    updateNode(id, { 
      data: { 
        ...stickyData,
        label: '',
        text: newText 
      } 
    });
  }, [id, stickyData, updateNode]);

  // Handle text blur (finish editing)
  const handleTextBlur = useCallback(() => {
    setIsEditing(false);
    handleTextChange(currentText);
    saveToHistory();
  }, [currentText, handleTextChange, saveToHistory]);

  // Handle double click to start editing
  const handleDoubleClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setIsEditing(true);
  }, []);

  const handleResizeStart = useCallback(() => {
    updateNode(id, { draggable: false });
  }, [id, updateNode]);

  const handleResize = useCallback((_: unknown, params: { width: number; height: number; x: number; y: number; direction?: number[] }) => {
    const node = getNode(id);
    if (!node) return;
    const newWidth = Math.max(NODE_MIN_WIDTH, Math.min(params.width, NODE_MAX_WIDTH));
    const newHeight = Math.max(100, params.height);
    const shouldMoveX = params.direction?.[0] === -1;
    const shouldMoveY = params.direction?.[1] === -1;

    updateNode(id, {
      position: {
        x: shouldMoveX ? params.x : node.position.x,
        y: shouldMoveY ? params.y : node.position.y,
      },
      data: {
        label: '',
        text: currentText,
        color: color,
        width: Math.round(newWidth / GRID_SIZE) * GRID_SIZE,
        height: Math.round(newHeight / GRID_SIZE) * GRID_SIZE,
      },
    });
  }, [color, currentText, getNode, id, updateNode]);

  const handleResizeEnd = useCallback((_: unknown, params: { width: number; height: number; x: number; y: number; direction?: number[] }) => {
    const node = getNode(id);
    if (!node) return;
    const newWidth = Math.max(NODE_MIN_WIDTH, Math.min(params.width, NODE_MAX_WIDTH));
    const newHeight = Math.max(100, params.height);
    const shouldMoveX = params.direction?.[0] === -1;
    const shouldMoveY = params.direction?.[1] === -1;

    updateNode(id, {
      position: {
        x: shouldMoveX ? params.x : node.position.x,
        y: shouldMoveY ? params.y : node.position.y,
      },
      data: {
        label: '',
        text: currentText,
        color: color,
        width: Math.round(newWidth / GRID_SIZE) * GRID_SIZE,
        height: Math.round(newHeight / GRID_SIZE) * GRID_SIZE,
      },
    });

    updateNode(id, { draggable: true });
    saveToHistory();
  }, [color, currentText, getNode, id, saveToHistory, updateNode]);

  // Focus textarea when editing starts
  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
    }
  }, [isEditing]);

  // Handle context menu
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu('selection', { x: e.clientX, y: e.clientY });
  }, [openMenu]);

  // Handle keyboard events
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (isEditing) {
      e.stopPropagation(); // Prevent canvas keyboard shortcuts when editing
      if (e.key === 'Escape') {
        setIsEditing(false);
        setCurrentText((stickyData.text as string) || '');
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        handleTextBlur();
      }
    } else {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.stopPropagation();
        removeNode(id);
        saveToHistory();
      }
    }
  }, [isEditing, stickyData.text, handleTextBlur, removeNode, id, saveToHistory]);

  return (
    <div
      ref={nodeRef}
      className={`relative rounded-lg shadow-md cursor-pointer transition-all duration-200 z-10 ${selected ? 'ring-2 ring-workflow-accent ring-opacity-50' : ''}`}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: color,
      }}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      {isEditing ? (
        <textarea
          ref={textareaRef}
          className="nodrag w-full h-full bg-transparent border-none outline-none resize-none p-3 text-sm leading-normal font-inherit text-inherit"
          value={currentText}
          onChange={(e) => setCurrentText(e.target.value)}
          onBlur={handleTextBlur}
          onKeyDown={handleKeyDown}
        />
      ) : (
        <div className="nodrag p-3 text-sm leading-normal text-gray-800 whitespace-pre-wrap overflow-hidden">
          {currentText || 'Double-click to edit'}
        </div>
      )}
      
      <NodeResizer
        isVisible={selected}
        minWidth={NODE_MIN_WIDTH}
        minHeight={100}
        maxWidth={NODE_MAX_WIDTH}
        onResize={handleResize}
        onResizeStart={handleResizeStart}
        onResizeEnd={handleResizeEnd}
        handleClassName="!bg-black/30 !border-black/30"
        lineClassName="!border-black/30"
      />
    </div>
  );
});

StickyNoteNode.displayName = 'StickyNoteNode';

export default StickyNoteNode;
