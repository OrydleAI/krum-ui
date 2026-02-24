import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Cog, FileCode2, Globe, Group, Package, User } from 'lucide-react';
import { Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { useWorkflowStore } from '../../stores/workflowStore';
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
  [key: string]: unknown;
}

// Node background color (slate-950 with 80% opacity)
const nodeColor = 'rgb(2 6 23 / 0.8)';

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
  const { setSelectedNodes, expandCollapsedNode, updateNode, saveToHistory } = useWorkflowStore();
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

    const BORDER = 4;
    const TOP = 10;

    const isInterior = (e: MouseEvent) => {
      const rect = dom.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const w = rect.width;
      const h = rect.height;
      return (
        x > BORDER &&
        x < w - BORDER &&
        y > TOP &&
        y < h - BORDER
      );
    };

    const guardMouseDown = (e: MouseEvent) => {
      if (isInterior(e)) {
        e.stopImmediatePropagation();
      }
    };

    const guardClick = (e: MouseEvent) => {
      if (isInterior(e)) {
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

  const startEditing = useCallback((event: React.MouseEvent) => {
    event.stopPropagation();
    setDraftLabel('');
    setIsEditing(true);
  }, [data.label]);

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

  if (isCollapsed) {
    const collapsedWidth = data.collapsedSize?.width ?? COLLAPSED_NODE_WIDTH;
    const collapsedHeight = data.collapsedSize?.height ?? COLLAPSED_NODE_HEIGHT;

    return (
      <div
        className={`${styles.node} ${selected ? styles.nodeSelected : ''}`}
        style={{
          backgroundColor: nodeColor,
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
  if (isGroup) {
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
      >
        {/* Group label — re-enable pointer events so label is clickable/editable */}
        <div
          className={styles.nodeContent}
          style={{ position: 'relative', pointerEvents: 'all' }}
          onClick={handleNodeClick}
        >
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
              aria-label="Edit group name"
            />
          ) : (
            <span
              className={styles.nodeLabel}
              onDoubleClick={startEditing}
              role="button"
              tabIndex={0}
              aria-label="Edit group name"
            >
              {data.label}
            </span>
          )}
        </div>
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

  // Regular node
  const nodeClasses = [
    styles.node,
    selected ? styles.nodeSelected : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={nodeClasses}
      style={{
        backgroundColor: nodeColor,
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
