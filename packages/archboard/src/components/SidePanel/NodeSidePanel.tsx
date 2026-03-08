/**
 * NodeSidePanel — Details tab content for terminal-system nodes.
 * Reads from modelStore, writes via updateModelNodeData + markDirty.
 * History policy: text fields → saveToHistory on blur/Enter; chips/selects → immediately.
 */

import { useModelStore } from '../../stores/modelStore';
import { useWorkflowStore } from '../../stores/workflowStore';
import { resolveVisibleSets } from '../../stores/viewDerived';
import { renderHeaderIcon } from '../../utils/nodeIcons';
import type { StatusType } from '../../types/workflow';
import {
  FieldRow,
  FieldGrid,
  SectionBlock,
  StatusBadge,
  ChipInput,
  TechChipInput,
  LinkInput,
} from './shared';

export interface NodeSidePanelProps {
  nodeId: string;
}

export function NodeSidePanel({ nodeId }: NodeSidePanelProps) {
  const nodes = useModelStore((s) => s.nodes);
  const edges = useModelStore((s) => s.edges);
  const views = useModelStore((s) => s.views);
  const activeViewId = useModelStore((s) => s.activeViewId);
  const nodeToChildView = useModelStore((s) => s.nodeToChildView);
  const viewConfig = useModelStore((s) => s.viewConfig);
  const updateModelNodeData = useModelStore((s) => s.updateModelNodeData);
  const setActiveView = useModelStore((s) => s.setActiveView);

  const markDirty = useWorkflowStore((s) => s.markDirty);
  const saveToHistory = useWorkflowStore((s) => s.saveToHistory);
  const rederiveFromModel = useWorkflowStore((s) => s.rederiveFromModel);

  const node = nodes[nodeId];
  const data = node?.data;

  if (!node || !data) {
    return (
      <div
        className="text-xs pt-4 px-4"
        style={{ color: '#888888', fontFamily: "'JetBrains Mono', monospace" }}
      >
        Node not found.
      </div>
    );
  }

  // Resolved fields
  const c4Type = data.c4Type ?? (data.registryType as string | undefined) ?? (data.c4Level as string | undefined);
  const typeLabel = c4Type
    ? c4Type.charAt(0).toUpperCase() + c4Type.slice(1)
    : 'Node';

  const parentNode = node.parentId ? nodes[node.parentId] : undefined;
  const parentLabel = parentNode?.data.label ?? null;

  // Belongs to: based on active view's scopeNodeId
  const activeView = views[activeViewId];
  const scopeNodeId = activeView?.scopeNodeId ?? null;
  let belongsToContent: React.ReactNode;
  if (scopeNodeId === nodeId) {
    belongsToContent = (
      <span style={{ color: '#888888', fontStyle: 'italic', fontSize: '12px', fontFamily: "'JetBrains Mono', monospace" }}>
        This view&apos;s scope
      </span>
    );
  } else if (scopeNodeId) {
    const scopeNode = nodes[scopeNodeId];
    const scopeLabel = scopeNode?.data.label ?? scopeNodeId;
    const scopeC4Type = scopeNode?.data.c4Type ?? (scopeNode?.data.registryType as string | undefined);
    const scopeIcon = scopeC4Type ? renderHeaderIcon(scopeC4Type) : null;
    belongsToContent = (
      <span className="inline-flex items-center gap-1.5" style={{ color: '#E5E5E5', fontSize: '12px', fontFamily: "'JetBrains Mono', monospace" }}>
        {scopeIcon && <span style={{ color: '#888888' }}>{scopeIcon}</span>}
        {scopeLabel}
      </span>
    );
  } else {
    belongsToContent = (
      <button
        style={{ color: '#137fec', cursor: 'pointer', fontSize: '12px', fontFamily: "'JetBrains Mono', monospace" }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'underline'; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'none'; }}
      >
        Context
      </button>
    );
  }

  // Contains: look up child view via nodeToChildView, count its resolved visible nodes
  const childViewId = nodeToChildView[nodeId];
  let containsCount = 0;
  if (childViewId) {
    const childView = views[childViewId];
    if (childView) {
      containsCount = resolveVisibleSets(nodes, edges, childView, viewConfig).nodeIds.size;
    }
  }

  // Diagrams: all views this node appears in
  const nodeViews = Object.values(views).filter((v) => {
    const { nodeIds } = resolveVisibleSets(nodes, edges, v, viewConfig);
    return nodeIds.has(nodeId);
  });

  const scope = data.scope ?? 'internal';
  const status = (data.status ?? 'live') as StatusType;
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const technologies = Array.isArray(data.technologies) ? data.technologies : [];
  const links = Array.isArray(data.links) ? data.links : [];

  // ── Mutators ──

  function mutate(updates: Partial<typeof data>) {
    updateModelNodeData(nodeId, updates);
    rederiveFromModel();
    markDirty();
  }

  function toggleScope(e: React.MouseEvent) {
    e.stopPropagation();
    const next = scope === 'internal' ? 'external' : 'internal';
    mutate({ scope: next });
    saveToHistory();
  }

  function setStatus(value: StatusType | null) {
    mutate({ status: value ?? undefined });
    saveToHistory();
  }

  function addTag(tag: string) {
    mutate({ tags: [...tags, tag] });
    saveToHistory();
  }

  function removeTag(tag: string) {
    mutate({ tags: tags.filter((t) => t !== tag) });
    saveToHistory();
  }

  function addTech(tech: string) {
    mutate({ technologies: [...technologies, tech] });
    saveToHistory();
  }

  function removeTech(tech: string) {
    mutate({ technologies: technologies.filter((t) => t !== tech) });
    saveToHistory();
  }

  function addLink(link: { url: string; label?: string }) {
    mutate({ links: [...links, link] });
    saveToHistory();
  }

  function removeLink(url: string) {
    mutate({ links: links.filter((l) => l.url !== url) });
    saveToHistory();
  }

  // Shared value text style
  const valueStyle: React.CSSProperties = {
    color: '#E5E5E5',
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: '12px',
  };

  const mutedStyle: React.CSSProperties = {
    color: '#888888',
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: '12px',
  };

  const primaryStyle: React.CSSProperties = {
    color: '#137fec',
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: '12px',
    cursor: 'pointer',
  };

  return (
    <div>
      {/* ── Key-Value section ── */}
      <FieldGrid>
        {/* Type */}
        <FieldRow label="Type">
          <span style={valueStyle}>{typeLabel}</span>
        </FieldRow>

        {/* Scope — binary toggle: Internal ↔ External */}
        <FieldRow label="Scope">
          <button
            onClick={toggleScope}
            className="capitalize transition-colors"
            style={valueStyle}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = '#ffffff'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = '#E5E5E5'; }}
            title="Click to toggle scope"
          >
            {scope}
          </button>
        </FieldRow>

        {/* Belongs to */}
        <FieldRow label="Belongs to">
          {belongsToContent}
        </FieldRow>

        {/* In groups — shows the visual parent group this node is nested inside */}
        {parentLabel !== null && (
          <FieldRow label="In groups">
            <span style={valueStyle}>{parentLabel}</span>
          </FieldRow>
        )}

        {/* Status */}
        <FieldRow label="Status">
          <StatusBadge value={status} onChange={setStatus} />
        </FieldRow>

        {/* Contains */}
        <FieldRow label="Contains">
          {childViewId ? (
            <button
              onClick={() => { setActiveView(childViewId); rederiveFromModel(); }}
              className="transition-colors"
              style={primaryStyle}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'underline'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'none'; }}
            >
              {containsCount} {containsCount === 1 ? 'object' : 'objects'}
            </button>
          ) : (
            <span style={mutedStyle}>0 objects</span>
          )}
        </FieldRow>

        {/* Diagrams */}
        <FieldRow label="Diagrams">
          {nodeViews.length === 0 ? (
            <span style={mutedStyle}>—</span>
          ) : (
            <div className="flex flex-col gap-0.5 items-end">
              {nodeViews.map((v) => (
                <button
                  key={v.id}
                  onClick={() => { setActiveView(v.id); rederiveFromModel(); }}
                  className="transition-colors text-right"
                  style={
                    v.id === activeViewId
                      ? { ...valueStyle, color: '#E5E5E5' }
                      : { ...mutedStyle }
                  }
                  onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = '#E5E5E5'; }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLElement).style.color =
                      v.id === activeViewId ? '#E5E5E5' : '#888888';
                  }}
                >
                  {v.name}
                </button>
              ))}
            </div>
          )}
        </FieldRow>
      </FieldGrid>

      {/* ── Tags ── */}
      <SectionBlock label="Tags">
        <ChipInput
          values={tags}
          placeholder="tag"
          onAdd={addTag}
          onRemove={removeTag}
        />
      </SectionBlock>

      {/* ── Technology ── */}
      <SectionBlock label="Technology">
        <TechChipInput
          values={technologies}
          placeholder="technology"
          onAdd={addTech}
          onRemove={removeTech}
        />
      </SectionBlock>

      {/* ── Links ── */}
      <SectionBlock label="Links">
        <LinkInput links={links} onAdd={addLink} onRemove={removeLink} />
      </SectionBlock>
    </div>
  );
}
