import { useCallback, useEffect, useRef, useState } from 'react';
import { NodeResizer, Position, useReactFlow } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { ChevronDown } from 'lucide-react';
import { useWorkflowStore } from '../../stores/workflowStore';
import { MagneticHandle } from './MagneticHandle';

export interface CollapsedGroupNodeData extends Record<string, unknown> {
  label?: string;
  /** Number of children hidden inside the collapsed group */
  childCount?: number;
  /** Optional accent color for the top strip (hex or CSS color string) */
  groupColor?: string;
  width?: number;
  height?: number;
}

const DEFAULT_WIDTH = 220;
const DEFAULT_HEIGHT = 80;
const MIN_WIDTH = 160;
const MIN_HEIGHT = 60;
const DEFAULT_GROUP_COLOR = '#3b82f6'; // blue-500

/**
 * Connection handle base classes.
 * Consistent with TerminalSystemNode — visual feedback is CSS-driven.
 */
const HANDLE_BASE_CLASSES = 'react-flow__handle h-3 w-3 rounded-full';

/**
 * CollapsedGroupNode — compact card shown when a group is collapsed.
 *
 * Rendered when `node.type === 'collapsed-group'`.
 * Right-click is handled externally by `handleNodeContextMenu` (emits 'collapsed-group' menu).
 */
export function CollapsedGroupNode({ data, id, selected }: NodeProps) {
  const { getNode } = useReactFlow();
  const {
    expandCollapsedNode,
    updateNode,
    saveToHistory,
    pendingInlineEditNodeId,
    clearPendingInlineEditNodeId,
  } = useWorkflowStore();

  const nodeData = data as CollapsedGroupNodeData;
  const label = nodeData.label ?? 'Group';
  const childCount = nodeData.childCount ?? 0;
  const accentColor = nodeData.groupColor ?? DEFAULT_GROUP_COLOR;

  // Inline rename state
  const [isEditing, setIsEditing] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when editing starts
  useEffect(() => {
    if (!isEditing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [isEditing]);

  // Sync draft with current label when not editing
  useEffect(() => {
    if (!isEditing) {
      setDraftLabel(label);
    }
  }, [label, isEditing]);

  // Respond to store-driven inline edit trigger (e.g. from context menu 'rename')
  useEffect(() => {
    if (pendingInlineEditNodeId === id) {
      startEditing();
      clearPendingInlineEditNodeId();
    }
  }, [pendingInlineEditNodeId, id]); // startEditing / clearPendingInlineEditNodeId are stable

  const startEditing = useCallback((event?: React.MouseEvent) => {
    event?.stopPropagation();
    setDraftLabel(label);
    setIsEditing(true);
  }, [label]);

  const cancelEditing = useCallback(() => {
    setIsEditing(false);
    setDraftLabel(label);
  }, [label]);

  const commitEditing = useCallback(() => {
    const trimmed = draftLabel.trim();
    const nextLabel = trimmed || label;
    if (nextLabel !== label) {
      updateNode(id, {
        data: { ...nodeData, label: nextLabel },
      });
      saveToHistory();
    }
    setIsEditing(false);
  }, [draftLabel, id, label, nodeData, saveToHistory, updateNode]);

  const handleInputKeyDown = useCallback((event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitEditing();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelEditing();
    }
  }, [cancelEditing, commitEditing]);

  const handleExpand = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    expandCollapsedNode(id);
    saveToHistory();
  }, [expandCollapsedNode, id, saveToHistory]);

  // Resize handlers — disable dragging during resize to avoid position conflicts
  const handleResizeStart = useCallback(() => {
    updateNode(id, { draggable: false });
  }, [id, updateNode]);

  const handleResizeEnd = useCallback(() => {
    updateNode(id, { draggable: true });
    saveToHistory();
  }, [id, saveToHistory, updateNode]);

  const handleResize = useCallback(
    (_: unknown, params: { width: number; height: number; x: number; y: number; direction?: number[] }) => {
      const currentNode = getNode(id);
      if (!currentNode) return;
      const newWidth = Math.max(MIN_WIDTH, params.width);
      const newHeight = Math.max(MIN_HEIGHT, params.height);
      const shouldMoveX = params.direction?.[0] === -1;
      const shouldMoveY = params.direction?.[1] === -1;
      updateNode(id, {
        position: {
          x: shouldMoveX ? params.x : currentNode.position.x,
          y: shouldMoveY ? params.y : currentNode.position.y,
        },
        style: { width: newWidth, height: newHeight },
        data: { ...nodeData, label: nodeData.label || 'Group', width: newWidth, height: newHeight },
      });
    },
    [getNode, id, nodeData, updateNode]
  );

  return (
    <div
      className={[
        'group relative flex flex-col border text-slate-100 shadow-lg',
        'transition-all duration-150',
        selected
          ? 'border-blue-400/60 ring-2 ring-blue-400/30 shadow-blue-500/20'
          : 'border-[#262626] hover:border-blue-400/40',
      ].join(' ')}
      style={{
        backgroundColor: '#161616',
        borderRadius: 0,
        width: nodeData.width ?? DEFAULT_WIDTH,
        height: nodeData.height ?? DEFAULT_HEIGHT,
        minWidth: MIN_WIDTH,
        minHeight: MIN_HEIGHT,
      }}
      role="button"
      tabIndex={0}
      aria-label={`${label} collapsed group`}
      aria-selected={selected}
    >
      {/* Accent color top strip */}
      <div
        style={{ height: 3, backgroundColor: accentColor, flexShrink: 0 }}
        aria-hidden="true"
      />

      <NodeResizer
        isVisible={selected}
        minWidth={MIN_WIDTH}
        minHeight={MIN_HEIGHT}
        onResize={handleResize}
        onResizeStart={handleResizeStart}
        onResizeEnd={handleResizeEnd}
        handleClassName="!bg-blue-500/40 !border-blue-400/60"
        lineClassName="!border-blue-400/40"
        keepAspectRatio={false}
      />

      {/* Connection Handles — full MagneticHandle set */}
      <MagneticHandle type="source" position={Position.Top}    id="top-source"     className={HANDLE_BASE_CLASSES} aria-label="Top output handle" />
      <MagneticHandle type="target" position={Position.Top}    id="top"            className={HANDLE_BASE_CLASSES} aria-label="Top input handle" />
      <MagneticHandle type="source" position={Position.Left}   id="left-source"    className={HANDLE_BASE_CLASSES} aria-label="Left output handle" />
      <MagneticHandle type="target" position={Position.Left}   id="left"           className={HANDLE_BASE_CLASSES} aria-label="Left input handle" />
      <MagneticHandle type="target" position={Position.Bottom} id="bottom-target"  className={HANDLE_BASE_CLASSES} aria-label="Bottom input handle" />
      <MagneticHandle type="source" position={Position.Bottom} id="bottom"         className={HANDLE_BASE_CLASSES} aria-label="Bottom output handle" />
      <MagneticHandle type="target" position={Position.Right}  id="right-target"   className={HANDLE_BASE_CLASSES} aria-label="Right input handle" />
      <MagneticHandle type="source" position={Position.Right}  id="right"          className={HANDLE_BASE_CLASSES} aria-label="Right output handle" />

      {/* Main content — centered group name + child count badge */}
      <div className="flex flex-1 items-center justify-center gap-2 px-3">
        {/* Group name — inline-editable on double-click */}
        {isEditing ? (
          <input
            ref={inputRef}
            className="nodrag w-full bg-transparent text-center text-sm font-semibold text-slate-200 outline-none placeholder:text-slate-400 underline underline-offset-2 decoration-slate-500/70"
            value={draftLabel}
            onChange={(e) => setDraftLabel(e.target.value)}
            onBlur={commitEditing}
            onKeyDown={handleInputKeyDown}
            placeholder={label}
            aria-label="Edit group name"
          />
        ) : (
          <span
            className="truncate text-sm font-semibold text-slate-200 select-none"
            onDoubleClick={startEditing}
            title={label}
          >
            {label}
          </span>
        )}

        {/* Child count badge */}
        {childCount > 0 && !isEditing && (
          <span
            className="flex-shrink-0 rounded-full bg-slate-700 px-1.5 py-0.5 text-[10px] font-medium text-slate-400"
            title={`${childCount} node${childCount === 1 ? '' : 's'} inside`}
            aria-label={`${childCount} children`}
          >
            {childCount}
          </span>
        )}
      </div>

      {/* Expand button — always visible, bottom-right corner */}
      <button
        className={[
          'nodrag absolute bottom-1 right-1 z-10',
          'flex h-6 w-6 items-center justify-center rounded',
          'text-slate-400 hover:text-slate-200 hover:bg-slate-700/60',
          'transition-colors duration-150',
        ].join(' ')}
        onClick={handleExpand}
        title="Expand group"
        aria-label="Expand group"
      >
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
