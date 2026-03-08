import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { NodeResizer, Position, useReactFlow } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { ZoomIn } from 'lucide-react';
import { useWorkflowStore } from '../../stores/workflowStore';
import { useModelStore } from '../../stores/modelStore';
import { MagneticHandle } from './MagneticHandle';

export interface TerminalSystemNodeData extends Record<string, unknown> {
  label?: string;
  title?: string;
  subtitle?: string;
  c4Type?: 'system' | 'person' | 'container' | 'component' | 'store';
  registryType?: string;
  c4Level?: 'context' | 'container' | 'component' | 'code';
  headerIcon?: ReactNode;
  footerIcon?: ReactNode;
  width?: number;
  height?: number;
  icon?: string;
  scope?: 'external' | 'internal';
  technologies?: string[];
}

const C4_TOP_COLORS: Record<string, string> = {
  person: '#7c3aed',
  container: '#10b981',
  store: '#10b981',
  component: '#f59e0b',
};

function getTopBorderColor(c4Type?: string, c4Level?: string): string {
  const key = (c4Type ?? c4Level ?? '').trim().toLowerCase();
  return C4_TOP_COLORS[key] ?? '#c8956a';
}

const DEFAULT_WIDTH = 280;
const DEFAULT_HEIGHT = 140;
const MIN_WIDTH = 200;
const MIN_HEIGHT = 120;

/**
 * Connection handle base classes.
 * Note: Colors/borders/opacity are controlled by CSS in reactflow-overrides.css
 * to ensure consistent theming across all nodes.
 *
 * CRITICAL: Never conditionally disable handles with pointer-events.
 * XYFlow needs handles to be consistently resolvable during hydration.
 * Visual feedback (opacity, cursor) is controlled via CSS only.
 */
const HANDLE_BASE_CLASSES = 'react-flow__handle h-3 w-3 rounded-full';

const C4_LABELS: Record<string, string> = {
  system: 'System',
  person: 'Person',
  container: 'Container',
  component: 'Component',
  store: 'Data Store',
  context: 'System',
  code: 'Component',
};

const formatTypeLabel = (raw?: string) => {
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (C4_LABELS[normalized]) return C4_LABELS[normalized];
  return normalized
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (match) => match.toUpperCase());
};

export function TerminalSystemNode({ data, id, selected }: NodeProps) {
  const { getNode } = useReactFlow();
  const { updateNode, saveToHistory, navigateTo, rederiveFromModel, pendingInlineEditNodeId, clearPendingInlineEditNodeId } = useWorkflowStore();
  const nodeToChildView = useModelStore((s) => s.nodeToChildView);
  const openChildView = useModelStore((s) => s.openChildView);
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const nodeData = data as TerminalSystemNodeData;

  // Drill-down support — only for system, container, store (not person, not group)
  const isDrillable = (
    nodeData.c4Type === 'system' ||
    nodeData.c4Type === 'container' ||
    nodeData.c4Type === 'store'
  );
  const hasChildView = Boolean(nodeToChildView[id]);

  const handleDrill = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    // openChildView creates or retrieves the child view and sets activeViewId internally.
    // navigateTo records it in nav history + calls setActiveView (idempotent) + rederives.
    const childViewId = openChildView(id);
    if (childViewId) {
      navigateTo(childViewId);
    } else {
      // Fallback: openChildView returned undefined — re-derive to keep canvas consistent.
      rederiveFromModel();
    }
  }, [id, navigateTo, openChildView, rederiveFromModel]);

  const title = nodeData.title ?? nodeData.label ?? 'System';
  const resolvedTypeLabel = formatTypeLabel(
    nodeData.c4Type ?? nodeData.registryType ?? nodeData.c4Level
  );
  const typeLabel = nodeData.subtitle ?? resolvedTypeLabel ?? 'System';
  const scopeLabel = nodeData.scope
    ? nodeData.scope.charAt(0).toUpperCase() + nodeData.scope.slice(1)
    : null;
  const isPerson = nodeData.c4Type === 'person';
  const technology = !isPerson ? (nodeData.technologies?.[0] ?? null) : null;

  // All handles are always interactive for XYFlow (no conditional pointer-events).
  // Visual feedback (show/hide) is purely CSS-driven via reactflow-overrides.css
  const handleClasses = HANDLE_BASE_CLASSES;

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
      if (!currentNode) {
        return;
      }
      const newWidth = Math.max(MIN_WIDTH, params.width);
      const newHeight = Math.max(MIN_HEIGHT, params.height);
      const shouldMoveX = params.direction?.[0] === -1;
      const shouldMoveY = params.direction?.[1] === -1;

      updateNode(id, {
        position: {
          x: shouldMoveX ? params.x : currentNode.position.x,
          y: shouldMoveY ? params.y : currentNode.position.y,
        },
        style: {
          width: newWidth,
          height: newHeight,
        },
        data: { ...nodeData, width: newWidth, height: newHeight },
      });
    },
    [getNode, id, nodeData, updateNode]
  );

  const startEditing = useCallback((event?: React.MouseEvent) => {
    event?.stopPropagation();
    setDraftTitle('');
    setIsEditing(true);
  }, [title]);

  const cancelEditing = useCallback(() => {
    setIsEditing(false);
    setDraftTitle('');
  }, []);

  const commitEditing = useCallback(() => {
    const trimmed = draftTitle.trim();
    const nextTitle = trimmed || title;

    if (nextTitle !== title) {
      updateNode(id, {
        data: {
          ...nodeData,
          label: nextTitle,
          title: nextTitle,
        },
      });
      saveToHistory();
    }

    setIsEditing(false);
  }, [draftTitle, id, nodeData, saveToHistory, title, updateNode]);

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

  useEffect(() => {
    if (!isEditing) return;
    inputRef.current?.focus();
  }, [isEditing]);

  // Respond to context-menu rename: activate inline edit immediately
  useEffect(() => {
    if (pendingInlineEditNodeId === id) {
      startEditing();
      clearPendingInlineEditNodeId();
    }
  }, [pendingInlineEditNodeId, id, startEditing, clearPendingInlineEditNodeId]);

  return (
    <div
      className={[
        'group relative flex h-full w-full flex-col border text-slate-100 shadow-lg',
        'opacity-95 transition-all duration-150 hover:opacity-100',
        selected
          ? 'border-blue-400/60 ring-2 ring-blue-400/30 shadow-blue-500/20'
          : 'border-[#262626] hover:border-blue-400/60',
      ].join(' ')}
      style={{
        backgroundColor: '#161616',
        borderRadius: 0,
        width: nodeData.width ?? DEFAULT_WIDTH,
        height: nodeData.height ?? DEFAULT_HEIGHT,
      }}
      role="button"
      tabIndex={0}
      aria-label={`${title} terminal node`}
      aria-selected={selected}
    >
      {/* C4 type top-border strip */}
      <div
        style={{
          height: 4,
          backgroundColor: getTopBorderColor(nodeData.c4Type, nodeData.c4Level),
          flexShrink: 0,
        }}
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

      {/* Drill-down button — top-right, visible on hover or when child view exists */}
      {isDrillable && (
        <button
          className={[
            'group/drill nodrag absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded',
            'transition-colors duration-150',
            hasChildView
              ? 'text-blue-400 hover:text-blue-300'
              : 'text-slate-500 hover:text-slate-300',
          ].join(' ')}
          title={hasChildView ? 'Open diagram' : `Create ${nodeData.c4Type === 'system' ? 'app' : 'component'} diagram`}
          aria-label={hasChildView ? 'Open diagram' : 'Create diagram'}
          onClick={handleDrill}
        >
          <ZoomIn className="h-3.5 w-3.5 transition-transform duration-150 group-hover/drill:scale-125" />
        </button>
      )}

      {/* Connection Handles — MagneticHandle adds CirclePlus icon on connection drag */}
      <MagneticHandle type="source" position={Position.Top} id="top-source" className={handleClasses} aria-label="Top output handle" />
      <MagneticHandle type="target" position={Position.Top} id="top" className={handleClasses} aria-label="Top input handle" />
      <MagneticHandle type="source" position={Position.Left} id="left-source" className={handleClasses} aria-label="Left output handle" />
      <MagneticHandle type="target" position={Position.Left} id="left" className={handleClasses} aria-label="Left input handle" />
      <MagneticHandle type="target" position={Position.Bottom} id="bottom-target" className={handleClasses} aria-label="Bottom input handle" />
      <MagneticHandle type="source" position={Position.Bottom} id="bottom" className={handleClasses} aria-label="Bottom output handle" />
      <MagneticHandle type="target" position={Position.Right} id="right-target" className={handleClasses} aria-label="Right input handle" />
      <MagneticHandle type="source" position={Position.Right} id="right" className={handleClasses} aria-label="Right output handle" />

      {/* Header — fixed 32px height so content centers identically with or without technology */}
      <div className="h-8 flex items-center px-4">
        {technology && <span className="text-xs font-medium text-slate-500">{technology}</span>}
      </div>

      {/* Main Content Section */}
      <div className="flex flex-1 items-center justify-center px-4 text-center">
        {isEditing ? (
          <input
            ref={inputRef}
            className="nodrag w-full bg-transparent text-center text-2xl font-bold text-slate-200 outline-none placeholder:text-slate-400 underline underline-offset-4 decoration-slate-500/70"
            value={draftTitle}
            onChange={(event) => setDraftTitle(event.target.value)}
            onBlur={commitEditing}
            onKeyDown={handleInputKeyDown}
            placeholder={title}
            aria-label="Edit node name"
          />
        ) : (
          <span
            className="text-2xl font-bold text-slate-50"
            onDoubleClick={startEditing}
            role="button"
            tabIndex={0}
            aria-label="Edit node name"
          >
            {title}
          </span>
        )}
      </div>

      {/* Footer Section */}
      <div className="flex items-center gap-1.5 px-4 py-3 text-xs text-slate-500">
        {scopeLabel && (
          <span className="font-medium">{scopeLabel}</span>
        )}
        <span className="font-medium">{typeLabel}</span>
      </div>
    </div>
  );
}
