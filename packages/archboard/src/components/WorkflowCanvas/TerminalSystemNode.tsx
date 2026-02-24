import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { NodeResizer, Position, useReactFlow } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { Cog, FileCode2, Globe, Group, Package, User } from 'lucide-react';
import { useWorkflowStore } from '../../stores/workflowStore';
import { MagneticHandle } from './MagneticHandle';

export interface TerminalSystemNodeData extends Record<string, unknown> {
  label?: string;
  title?: string;
  subtitle?: string;
  c4Type?: 'system' | 'person' | 'container' | 'component';
  registryType?: string;
  c4Level?: 'context' | 'container' | 'component' | 'code';
  headerIcon?: ReactNode;
  footerIcon?: ReactNode;
  width?: number;
  height?: number;
  icon?: string;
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

const DefaultHeaderIcon = () => (
  <svg
    viewBox="0 0 20 20"
    className="h-4 w-4 text-slate-300"
    aria-hidden="true"
    fill="currentColor"
  >
    <path
      fillRule="evenodd"
      d="M12.9 14.32a7 7 0 1 1 1.41-1.41l3.19 3.2a1 1 0 0 1-1.42 1.4l-3.18-3.19Zm-1.9-1.32a5 5 0 1 0-7.07-7.07A5 5 0 0 0 11 13Z"
      clipRule="evenodd"
    />
  </svg>
);

// Improved footer icon - slightly larger for better visibility
const DefaultFooterIcon = () => (
  <span className="inline-flex h-2.5 w-2.5 rounded-full bg-fuchsia-500/80" aria-hidden="true" />
);

const SUPPORTED_ICON_KEYS = new Set([
  'system',
  'context',
  'person',
  'container',
  'component',
  'code',
  'group',
]);

function normalizeIconKey(icon: string | undefined): string | undefined {
  if (!icon) return undefined;
  const normalized = icon.trim().toLowerCase();
  return SUPPORTED_ICON_KEYS.has(normalized) ? normalized : undefined;
}

function renderHeaderIcon(icon: string | undefined): React.JSX.Element | null {
  const iconKey = normalizeIconKey(icon);
  if (!iconKey) return null;

  const iconClass = 'h-4 w-4';
  switch (iconKey) {
    case 'system':
    case 'context':
      return <Globe className={iconClass} />;
    case 'person':
      return <User className={iconClass} />;
    case 'container':
      return <Package className={iconClass} />;
    case 'component':
      return <Cog className={iconClass} />;
    case 'code':
      return <FileCode2 className={iconClass} />;
    case 'group':
      return <Group className={iconClass} />;
    default:
      return null;
  }
}

export function TerminalSystemNode({ data, id, selected }: NodeProps) {
  const { setNodes } = useReactFlow();
  const { updateNode, saveToHistory } = useWorkflowStore();
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const nodeData = data as TerminalSystemNodeData;

  const mappedHeaderIcon = renderHeaderIcon(
    nodeData.icon ?? nodeData.c4Type ?? nodeData.registryType ?? nodeData.c4Level
  );
  const headerIcon = nodeData.headerIcon ?? mappedHeaderIcon ?? <DefaultHeaderIcon />;
  const footerIcon = nodeData.footerIcon ?? <DefaultFooterIcon />;
  const label = nodeData.label ?? '1';
  const title = nodeData.title ?? nodeData.label ?? 'System';
  const resolvedTypeLabel = formatTypeLabel(
    nodeData.c4Type ?? nodeData.registryType ?? nodeData.c4Level
  );
  const subtitle = nodeData.subtitle ?? resolvedTypeLabel ?? 'System';

  // All handles are always interactive for XYFlow (no conditional pointer-events).
  // Visual feedback (show/hide) is purely CSS-driven via reactflow-overrides.css
  const handleClasses = HANDLE_BASE_CLASSES;

  const handleResizeStart = useCallback(() => {
    setNodes((nodes) =>
      nodes.map((n) => (n.id === id ? { ...n, draggable: false } : n))
    );
  }, [id, setNodes]);

  const handleResizeEnd = useCallback(() => {
    setNodes((nodes) =>
      nodes.map((n) => (n.id === id ? { ...n, draggable: true } : n))
    );
  }, [id, setNodes]);

  const handleResize = useCallback(
    (_: unknown, params: { width: number; height: number; x: number; y: number; direction?: number[] }) => {
      const newWidth = Math.max(MIN_WIDTH, params.width);
      const newHeight = Math.max(MIN_HEIGHT, params.height);
      const shouldMoveX = params.direction?.[0] === -1;
      const shouldMoveY = params.direction?.[1] === -1;

      setNodes((nodes) =>
        nodes.map((n) => {
          if (n.id !== id) return n;

          return {
            ...n,
            position: {
              x: shouldMoveX ? params.x : n.position.x,
              y: shouldMoveY ? params.y : n.position.y,
            },
            style: {
              ...n.style,
              width: newWidth,
              height: newHeight,
            },
            data: { ...n.data, width: newWidth, height: newHeight },
          };
        })
      );
    },
    [id, setNodes]
  );

  const startEditing = useCallback((event: React.MouseEvent) => {
    event.stopPropagation();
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

  return (
    <div
      className={[
        'group relative flex h-full w-full flex-col rounded-lg border bg-black/35 text-slate-100 shadow-lg',
        'opacity-95 transition-all duration-150 hover:opacity-100',
        selected
          ? 'border-cyan-400/60 ring-2 ring-cyan-400/30 shadow-cyan-500/20'
          : 'border-slate-700/50 hover:border-cyan-400/60',
      ].join(' ')}
      style={{
        width: nodeData.width ?? DEFAULT_WIDTH,
        height: nodeData.height ?? DEFAULT_HEIGHT,
      }}
      role="button"
      tabIndex={0}
      aria-label={`${title} terminal node`}
      aria-selected={selected}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={MIN_WIDTH}
        minHeight={MIN_HEIGHT}
        onResize={handleResize}
        onResizeStart={handleResizeStart}
        onResizeEnd={handleResizeEnd}
        handleClassName="!bg-cyan-500/40 !border-cyan-400/60"
        lineClassName="!border-cyan-400/40"
        keepAspectRatio={false}
      />

      {/* Connection Handles — MagneticHandle adds CirclePlus icon on connection drag */}
      <MagneticHandle type="source" position={Position.Top} id="top-source" className={handleClasses} aria-label="Top output handle" />
      <MagneticHandle type="target" position={Position.Top} id="top" className={handleClasses} aria-label="Top input handle" />
      <MagneticHandle type="source" position={Position.Left} id="left-source" className={handleClasses} aria-label="Left output handle" />
      <MagneticHandle type="target" position={Position.Left} id="left" className={handleClasses} aria-label="Left input handle" />
      <MagneticHandle type="target" position={Position.Bottom} id="bottom-target" className={handleClasses} aria-label="Bottom input handle" />
      <MagneticHandle type="source" position={Position.Bottom} id="bottom" className={handleClasses} aria-label="Bottom output handle" />
      <MagneticHandle type="target" position={Position.Right} id="right-target" className={handleClasses} aria-label="Right input handle" />
      <MagneticHandle type="source" position={Position.Right} id="right" className={handleClasses} aria-label="Right output handle" />

      {/* Header Section */}
      <div className="flex items-center gap-2 px-4 py-3">
        <span className="inline-flex items-center text-slate-300">{headerIcon}</span>
        <span className="text-sm font-semibold text-slate-200">{label}</span>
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
      <div className="flex items-center gap-2 px-4 py-3 text-xs text-slate-500">
        {footerIcon}
        <span className="font-medium">{subtitle}</span>
      </div>
    </div>
  );
}
