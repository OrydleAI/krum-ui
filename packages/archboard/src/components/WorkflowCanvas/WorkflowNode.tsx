import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Cog, FileCode2, Globe, Group, Package, User } from 'lucide-react';
import { Handle, Position } from '@xyflow/react';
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
        <Handle
          type="target"
          position={Position.Top}
          id="top"
          className={styles.handle}
          aria-label={`Top input handle for ${data.label}`}
        />
        <Handle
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
        <Handle
          type="source"
          position={Position.Right}
          id="right"
          className={styles.handle}
          aria-label={`Right output handle for ${data.label}`}
        />
        <Handle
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
    isGroup ? styles.nodeGroup : '',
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
      aria-label={`${data.label} ${isGroup ? 'group' : 'node'}${data.description ? `: ${data.description}` : ''}`}
      aria-selected={selected}
    >
      <Handle
        type="target"
        position={Position.Top}
        id="top"
        className={styles.handle}
        aria-label={`Top input handle for ${data.label}`}
      />
      <Handle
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
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className={styles.handle}
        aria-label={`Right output handle for ${data.label}`}
      />
      <Handle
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
