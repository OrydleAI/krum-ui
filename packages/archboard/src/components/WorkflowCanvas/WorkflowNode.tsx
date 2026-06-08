import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Cog, FileCode2, Globe, Group, Package, User, ZoomIn, ZoomOut } from 'lucide-react';
import { NodeResizer, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { useWorkflowStore } from '../../stores/workflowStore';
import { useModelStore } from '../../stores/modelStore';
import { getNodeType } from '../../utils/nodeRegistry';
import {
  NODE_MIN_WIDTH,
  NODE_MAX_WIDTH,
  COLLAPSED_NODE_WIDTH,
  COLLAPSED_NODE_HEIGHT,

} from '../../constants/nodeTheme';
import styles from './WorkflowNode.module.css';
import { MagneticHandle } from './MagneticHandle';

interface WorkflowNodeData {
  label: string;
  icon?: string;
  description?: string;
  isCollapsed?: boolean;
  originalType?: string;
  originalPosition?: { x: number; y: number };
  collapsedSize?: { width: number; height: number };
  registryType?: string;
  c4Level?: 'context' | 'container' | 'component' | 'code';
  collapsed?: boolean;
  children?: string[];
  metadata?: Record<string, unknown>;
  scope?: 'internal' | 'external';
  [key: string]: unknown;
}

/** Map a c4Type / iconKey to the CSS modifier class for the top-border strip. */
function getTopBorderClass(
  data: WorkflowNodeData,
  type: string | undefined,
  styles: Record<string, string>,
): string {
  const c4Type = (data.c4Type as string | undefined) ?? (data.registryType as string | undefined) ?? type ?? '';
  const key = c4Type.trim().toLowerCase();
  if (key === 'person') return styles.nodeTopPerson ?? '';
  if (key === 'container' || key === 'store') return styles.nodeTopContainer ?? '';
  if (key === 'component') return styles.nodeTopComponent ?? '';
  // system / context / code / default → blue (::before default in CSS)
  return '';
}

export interface WorkflowNodeProps extends NodeProps {
  data: WorkflowNodeData;
}

const C4_LEVEL_ICON_KEYS: Record<string, string> = {
  context: 'context',
  container: 'container',
  component: 'component',
  code: 'code',
};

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

function resolveNodeIconKey(data: WorkflowNodeData, type: string | undefined, isGroup: boolean): string | undefined {
  const explicitIcon = normalizeIconKey(data.icon);
  if (explicitIcon) return explicitIcon;

  const lookupType = data.registryType || type;
  const nodeTypeInfo = lookupType ? getNodeType(lookupType) : undefined;
  const registryIcon = normalizeIconKey(nodeTypeInfo?.icon);
  if (registryIcon) return registryIcon;

  if (isGroup) return 'group';
  if (data.c4Level) return C4_LEVEL_ICON_KEYS[data.c4Level] || undefined;

  return undefined;
}

function renderNodeIcon(iconKey: string | undefined): React.JSX.Element | null {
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

const WorkflowNode = memo(function WorkflowNode({ id, data, selected, type }: WorkflowNodeProps) {
  const { setSelectedNodes, expandCollapsedNode, updateNode, saveToHistory, goToParentView, navigateTo, rederiveFromModel, pendingInlineEditNodeId, clearPendingInlineEditNodeId } = useWorkflowStore();
  const openChildView = useModelStore((s) => s.openChildView);
  const [isEditing, setIsEditing] = useState(false);
  const [draftLabel, setDraftLabel] = useState(data.label);
  const inputRef = useRef<HTMLInputElement>(null);

  const isGroup = type === 'group' || data.originalType === 'group';
  const isCollapsed = data.isCollapsed === true && isGroup;
  const nodeIconKey = resolveNodeIconKey(data, type, isGroup);
  const nodeIconElement = renderNodeIcon(nodeIconKey);
  const childCount = data.children?.length ?? 0;

  /**
   * Border-zone guard for expanded group nodes.
   *
   * d3-drag (used by ReactFlow internally) attaches via:
   *   d3Selection.on("mousedown.drag", ...)  → bubble-phase mousedown
   * ReactFlow node selection fires via React's synthetic onClick on NodeWrapper.
   *
   * We attach CAPTURE-phase native listeners for BOTH events on the RF wrapper.
   * Capture fires before bubble, so stopImmediatePropagation() kills them before
   * d3-drag or RF's onClick handler ever sees the event.
   *
   * Allowed hit zones:  4 px inside each border side, 10 px at the top.
   * Everything else (interior) is blocked.
   */
  useEffect(() => {
    if (!isGroup || isCollapsed) return;

    const dom = document.querySelector<HTMLElement>(
      `.archboard-scope .react-flow__node[data-id="${id}"]`,
    );
    if (!dom) return;

    const isInterior = (e: MouseEvent) => {
      const rect = dom.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const w = rect.width;
      const h = rect.height;
      const scaleX = w / dom.offsetWidth;
      const scaleY = h / dom.offsetHeight;
      const BORDER_X = 4 * scaleX;
      const BORDER_Y = 4 * scaleY;
      // TOP covers the label area (top: 6px + ~20px icon/text height + 10px buffer = ~36px).
      const TOP = 36 * scaleY;
      
      return (
        x > BORDER_X &&
        x < w - BORDER_X &&
        y > TOP &&
        y < h - BORDER_Y
      );
    };

    // Returns true if the event's target belongs to a child React Flow node inside this group.
    // In that case we must NOT stop propagation — the child node's own click handler should fire.
    const targetIsChildNode = (e: MouseEvent): boolean => {
      const targetEl = e.target as HTMLElement | null;
      if (!targetEl) return false;
      const closestNode = targetEl.closest<HTMLElement>('.react-flow__node');
      // If the closest RF node wrapper is NOT this group's wrapper, it is a child node.
      return !!closestNode && closestNode.dataset.id !== id;
    };

    // Explicitly allow interacting with buttons or inputs (e.g. the drill-out button)
    const targetIsExempt = (e: MouseEvent): boolean => {
      const targetEl = e.target as HTMLElement | null;
      if (!targetEl) return false;
      return !!targetEl.closest('button') || !!targetEl.closest('input');
    };

    const guardMouseDown = (e: MouseEvent) => {
      if (isInterior(e) && !targetIsChildNode(e) && !targetIsExempt(e)) {
        e.stopImmediatePropagation();
      }
    };

    const guardClick = (e: MouseEvent) => {
      if (isInterior(e) && !targetIsChildNode(e) && !targetIsExempt(e)) {
        e.stopImmediatePropagation();
      }
    };

    dom.addEventListener('mousedown', guardMouseDown, { capture: true });
    dom.addEventListener('click', guardClick, { capture: true });
    return () => {
      dom.removeEventListener('mousedown', guardMouseDown, { capture: true });
      dom.removeEventListener('click', guardClick, { capture: true });
    };
  }, [id, isGroup, isCollapsed]);

  function handleNodeClick(): void {
    setSelectedNodes([id]);
  }

  function handleDoubleClick(): void {
    if (isCollapsed) {
      expandCollapsedNode(id);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleNodeClick();
    }
  }

  const startEditing = useCallback((event?: React.MouseEvent) => {
    event?.stopPropagation();
    setDraftLabel('');
    setIsEditing(true);
  }, []);

  const cancelEditing = useCallback(() => {
    setIsEditing(false);
    setDraftLabel(data.label);
  }, [data.label]);

  const commitEditing = useCallback(() => {
    const trimmed = draftLabel.trim();
    const nextLabel = trimmed || data.label;

    if (nextLabel !== data.label) {
      updateNode(id, {
        data: {
          ...data,
          label: nextLabel,
        },
      });
      saveToHistory();
    }

    setIsEditing(false);
  }, [data, draftLabel, id, saveToHistory, updateNode]);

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

  useEffect(() => {
    if (!isEditing) {
      setDraftLabel(data.label);
    }
  }, [data.label, isEditing]);

  // Respond to context-menu rename: activate inline edit immediately
  useEffect(() => {
    if (pendingInlineEditNodeId === id) {
      startEditing();
      clearPendingInlineEditNodeId();
    }
  }, [pendingInlineEditNodeId, id, startEditing, clearPendingInlineEditNodeId]);

  if (isCollapsed) {
    const collapsedWidth = data.collapsedSize?.width ?? COLLAPSED_NODE_WIDTH;
    const collapsedHeight = data.collapsedSize?.height ?? COLLAPSED_NODE_HEIGHT;
    const topBorderClass = getTopBorderClass(data, type, styles);

    return (
      <div
        className={[styles.node, topBorderClass, selected ? styles.nodeSelected : ''].filter(Boolean).join(' ')}
        style={{
          width: collapsedWidth,
          height: collapsedHeight,
          minWidth: COLLAPSED_NODE_WIDTH,
          maxWidth: NODE_MAX_WIDTH,
        }}
        onClick={handleNodeClick}
        onKeyDown={handleKeyDown}
        onDoubleClick={handleDoubleClick}
        role="button"
        tabIndex={0}
        aria-label={`Collapsed ${data.c4Level || 'group'} ${data.label} with ${childCount} children (double-click to expand)`}
        aria-selected={selected}
      >
      <MagneticHandle
        type="source"
        position={Position.Top}
        id="top-source"
        className={styles.handle}
        aria-label={`Top output handle for ${data.label}`}
      />
      <MagneticHandle
        type="target"
        position={Position.Top}
        id="top"
        className={styles.handle}
        aria-label={`Top input handle for ${data.label}`}
      />
      <MagneticHandle
        type="source"
        position={Position.Left}
        id="left-source"
        className={styles.handle}
        aria-label={`Left output handle for ${data.label}`}
      />
      <MagneticHandle
        type="target"
        position={Position.Left}
        id="left"
        className={styles.handle}
        aria-label={`Left input handle for ${data.label}`}
      />
      {(data.technologies as string[] | undefined)?.[0] && (
        <span className={styles.nodeTechBadge} aria-hidden="true">
          {(data.technologies as string[])[0]}
        </span>
      )}
      <div className={styles.nodeContent}>
          {nodeIconElement ? <span className={styles.nodeIcon} aria-hidden="true">{nodeIconElement}</span> : null}
          {isEditing ? (
            <input
              ref={inputRef}
              className="nodrag w-full bg-transparent text-center text-sm font-semibold text-slate-200 outline-none placeholder:text-slate-400 underline underline-offset-4 decoration-slate-500/70"
              value={draftLabel}
              onChange={(event) => setDraftLabel(event.target.value)}
              onBlur={commitEditing}
              onKeyDown={handleInputKeyDown}
              placeholder={data.label}
              aria-label="Edit node name"
            />
          ) : (
            <span
              className={styles.nodeLabel}
              onDoubleClick={startEditing}
              role="button"
              tabIndex={0}
              aria-label="Edit node name"
            >
              {data.label}
            </span>
          )}
          {childCount > 0 && (
            <span className={styles.nodeBadge}>
              {childCount}
            </span>
          )}
        </div>
        <MagneticHandle
          type="target"
          position={Position.Right}
          id="right-target"
          className={styles.handle}
          aria-label={`Right input handle for ${data.label}`}
        />
        <MagneticHandle
          type="source"
          position={Position.Right}
          id="right"
          className={styles.handle}
          aria-label={`Right output handle for ${data.label}`}
        />
        <MagneticHandle
          type="target"
          position={Position.Bottom}
          id="bottom-target"
          className={styles.handle}
          aria-label={`Bottom input handle for ${data.label}`}
        />
        <MagneticHandle
          type="source"
          position={Position.Bottom}
          id="bottom"
          className={styles.handle}
          aria-label={`Bottom output handle for ${data.label}`}
        />
      </div>
    );
  }

  // Group node (non-collapsed)
  // Selection zone enforcement is handled at the canvas level (WorkflowCanvas onNodeClick).
  // Groups have NO connection handles — they are containers, not connectable nodes.
  if (isGroup) {
    const isScopeGroup = data.isScopeGroup === true;

    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          pointerEvents: 'none', // let the RF wrapper get all pointer events
        }}
        role="group"
        aria-label={`${data.label} group${data.description ? `: ${data.description}` : ''}`}
        aria-selected={selected}
        {...(isScopeGroup ? { 'data-scope-group': 'true' } : {})}
      >
        {/* NodeResizer removed — group size is derived from children */}
        {/* Drag zones — border edges + header strip. Enables drag, grab cursor, and
            hover border highlight via CSS :has([data-drag-zone]:hover).
            The interior (where children live) is left uncovered so events pass through. */}
        <div data-drag-zone="true" style={{ position: 'absolute', top: -4, left: -4, right: -4, height: 40, pointerEvents: 'all', cursor: 'grab' }} onClick={handleNodeClick} />
        <div data-drag-zone="true" style={{ position: 'absolute', top: 36, left: -4, width: 8, bottom: -4, pointerEvents: 'all', cursor: 'grab' }} />
        <div data-drag-zone="true" style={{ position: 'absolute', top: 36, right: -4, width: 8, bottom: -4, pointerEvents: 'all', cursor: 'grab' }} />
        <div data-drag-zone="true" style={{ position: 'absolute', bottom: -4, left: -4, right: -4, height: 8, pointerEvents: 'all', cursor: 'grab' }} />
        {/* Group label — absolutely pinned to top-left; re-enable pointer events so label is clickable/editable */}
        <div
          style={{ position: 'absolute', top: 6, left: 10, pointerEvents: 'all', display: 'flex', alignItems: 'center', gap: 4, cursor: 'grab' }}
          onClick={handleNodeClick}
        >
          {nodeIconElement ? <span className="text-slate-400" aria-hidden="true">{nodeIconElement}</span> : null}
          {isEditing ? (
            <input
              ref={inputRef}
              className="nodrag bg-transparent text-left text-sm font-semibold text-slate-200 outline-none placeholder:text-slate-400 underline underline-offset-4 decoration-slate-500/70"
              value={draftLabel}
              onChange={(event) => setDraftLabel(event.target.value)}
              onBlur={commitEditing}
              onKeyDown={handleInputKeyDown}
              placeholder={data.label}
              aria-label="Edit group name"
            />
          ) : (
            <span
              className="text-sm font-semibold text-slate-200 select-none"
              onDoubleClick={startEditing}
              role="button"
              tabIndex={0}
              aria-label="Edit group name"
            >
              {data.label}
            </span>
          )}
        </div>
        {/* Drill button — exactly one per scope-group node, always at top-right.
            isMainScopeNode = you are currently inside this node's view → show drill-out.
            Other scope-groups = intermediate containers with a child view → show drill-in. */}
        {data.isMainScopeNode ? (
          <button
            className="nodrag absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded transition-colors hover:bg-slate-700/60 group/drill"
            style={{ pointerEvents: 'all' }}
            onClick={(e) => { e.stopPropagation(); goToParentView(); }}
            title="Drill out to parent view"
            aria-label="Drill out to parent view"
          >
            <ZoomOut className="h-4 w-4 text-slate-400 transition-transform group-hover/drill:scale-110 group-hover/drill:text-blue-400" />
          </button>
        ) : isScopeGroup ? (
          <button
            className="nodrag absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded transition-colors hover:bg-slate-700/60 group/drill-in"
            style={{ pointerEvents: 'all' }}
            onClick={(e) => {
              e.stopPropagation();
              const childViewId = openChildView(id);
              if (childViewId) {
                navigateTo(childViewId);
              } else {
                rederiveFromModel();
              }
            }}
            title="Drill into"
            aria-label="Drill into"
          >
            <ZoomIn className="h-4 w-4 text-slate-400 transition-transform group-hover/drill-in:scale-110 group-hover/drill-in:text-blue-400" />
          </button>
        ) : null}
        {/* Scope + type footer — pinned to bottom-left */}
        <div
          style={{
            position: 'absolute',
            bottom: 6,
            left: 10,
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          {data.scope && (
            <span className="text-xs font-medium text-slate-500" style={{ textTransform: 'capitalize' }}>
              {data.scope}
            </span>
          )}
          <span className="text-xs font-medium text-slate-500">
            {isScopeGroup && data.c4Type
              ? data.c4Type.charAt(0).toUpperCase() + data.c4Type.slice(1)
              : 'Group'}
          </span>
        </div>
      </div>
    );
  }

  // Regular node
  const topBorderClass = getTopBorderClass(data, type, styles);
  const nodeClasses = [
    styles.node,
    topBorderClass,
    selected ? styles.nodeSelected : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={nodeClasses}
      style={{
        minWidth: NODE_MIN_WIDTH,
        maxWidth: NODE_MAX_WIDTH,
      }}
      onClick={handleNodeClick}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-label={`${data.label} node${data.description ? `: ${data.description}` : ''}`}
      aria-selected={selected}
    >
      <MagneticHandle
        type="source"
        position={Position.Top}
        id="top-source"
        className={styles.handle}
        aria-label={`Top output handle for ${data.label}`}
      />
      <MagneticHandle
        type="target"
        position={Position.Top}
        id="top"
        className={styles.handle}
        aria-label={`Top input handle for ${data.label}`}
      />
      <MagneticHandle
        type="source"
        position={Position.Left}
        id="left-source"
        className={styles.handle}
        aria-label={`Left output handle for ${data.label}`}
      />
      <MagneticHandle
        type="target"
        position={Position.Left}
        id="left"
        className={styles.handle}
        aria-label={`Left input handle for ${data.label}`}
      />
      {(data.technologies as string[] | undefined)?.[0] && (
        <span className={styles.nodeTechBadge} aria-hidden="true">
          {(data.technologies as string[])[0]}
        </span>
      )}
      <div className={styles.nodeContent}>
        {nodeIconElement ? <span className={styles.nodeIcon} aria-hidden="true">{nodeIconElement}</span> : null}
        {isEditing ? (
          <input
            ref={inputRef}
            className="nodrag w-full bg-transparent text-center text-sm font-semibold text-slate-200 outline-none placeholder:text-slate-400 underline underline-offset-4 decoration-slate-500/70"
            value={draftLabel}
            onChange={(event) => setDraftLabel(event.target.value)}
            onBlur={commitEditing}
            onKeyDown={handleInputKeyDown}
            placeholder={data.label}
            aria-label="Edit node name"
          />
        ) : (
          <span
            className={styles.nodeLabel}
            onDoubleClick={startEditing}
            role="button"
            tabIndex={0}
            aria-label="Edit node name"
          >
            {data.label}
          </span>
        )}
      </div>
      <MagneticHandle
        type="target"
        position={Position.Right}
        id="right-target"
        className={styles.handle}
        aria-label={`Right input handle for ${data.label}`}
      />
      <MagneticHandle
        type="source"
        position={Position.Right}
        id="right"
        className={styles.handle}
        aria-label={`Right output handle for ${data.label}`}
      />
      <MagneticHandle
        type="target"
        position={Position.Bottom}
        id="bottom-target"
        className={styles.handle}
        aria-label={`Bottom input handle for ${data.label}`}
      />
      <MagneticHandle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className={styles.handle}
        aria-label={`Bottom output handle for ${data.label}`}
      />
    </div>
  );
});

WorkflowNode.displayName = 'WorkflowNode';

export default WorkflowNode;
