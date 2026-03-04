/**
 * NodeSidePanel — Details tab content for terminal-system nodes.
 * Reads from modelStore, writes via updateModelNodeData + markDirty.
 * History policy: text fields → saveToHistory on blur/Enter; chips/selects → immediately.
 */

import { Plus } from 'lucide-react';
import { useModelStore } from '../../stores/modelStore';
import { useWorkflowStore } from '../../stores/workflowStore';
import { resolveVisibleSets } from '../../stores/viewDerived';
import { renderHeaderIcon } from '../../utils/nodeIcons';
import type { StatusType } from '../../types/workflow';
import {
  FieldRow,
  FieldDivider,
  SectionBlock,
  StatusBadge,
  ChipInput,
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
      <div className="text-xs text-slate-500 pt-2">Node not found.</div>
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
    belongsToContent = <span className="text-sm text-slate-400 italic">This view's scope</span>;
  } else if (scopeNodeId) {
    const scopeNode = nodes[scopeNodeId];
    const scopeLabel = scopeNode?.data.label ?? scopeNodeId;
    const scopeC4Type = scopeNode?.data.c4Type ?? (scopeNode?.data.registryType as string | undefined);
    const scopeIcon = scopeC4Type ? renderHeaderIcon(scopeC4Type) : null;
    belongsToContent = (
      <span className="inline-flex items-center gap-1.5 text-sm text-slate-300">
        {scopeIcon && <span className="text-slate-400 shrink-0">{scopeIcon}</span>}
        {scopeLabel}
      </span>
    );
  } else {
    belongsToContent = <span className="text-sm text-slate-500">Context</span>;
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

  // Diagrams: all views this node appears in (via resolveVisibleSets for accuracy)
  const nodeViews = Object.values(views).filter((v) => {
    const { nodeIds } = resolveVisibleSets(nodes, edges, v, viewConfig);
    return nodeIds.has(nodeId);
  });

  const scope = data.scope ?? 'internal';
  const status = (data.status ?? 'future') as StatusType;
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const technologies = Array.isArray(data.technologies) ? data.technologies : [];
  const links = Array.isArray(data.links) ? data.links : [];

  // ── Mutators ──

  function mutate(updates: Partial<typeof data>) {
    updateModelNodeData(nodeId, updates);
    markDirty();
  }

  function toggleScope() {
    if (!scope) return mutate({ scope: 'external' }), saveToHistory();
    if (scope === 'external') return mutate({ scope: 'internal' }), saveToHistory();
    mutate({ scope: undefined });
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

  const headerIcon = renderHeaderIcon(c4Type) ?? null;

  return (
    <div className="text-slate-300">
      {/* Type */}
      <FieldRow label="Type">
        <span className="inline-flex items-center gap-1.5 text-sm text-slate-300">
          {headerIcon && (
            <span className="text-slate-400 shrink-0">{headerIcon}</span>
          )}
          {typeLabel}
        </span>
      </FieldRow>

      {/* Scope — plain text toggle */}
      <FieldRow label="Scope">
        {scope ? (
          <button
            onClick={toggleScope}
            className="text-sm text-slate-200 capitalize hover:text-slate-100 transition-colors"
            title="Click to change scope"
          >
            {scope}
          </button>
        ) : (
          <button
            onClick={toggleScope}
            className="text-sm text-slate-500 hover:text-slate-400 transition-colors"
            title="Set scope"
          >
            —
          </button>
        )}
      </FieldRow>

      {/* Belongs to — active view's scope */}
      <FieldRow label="Belongs to">
        {belongsToContent}
      </FieldRow>

      {/* Status — cycling pill badge */}
      <FieldRow label="Status">
        <StatusBadge value={status} onChange={setStatus} />
      </FieldRow>

      {/* Contains — child view node count */}
      <FieldRow label="Contains">
        {childViewId ? (
          <button
            onClick={() => { setActiveView(childViewId); rederiveFromModel(); }}
            className="text-sm text-slate-300 hover:text-slate-100 transition-colors"
          >
            {containsCount} {containsCount === 1 ? 'object' : 'objects'} →
          </button>
        ) : (
          <span className="text-sm text-slate-500">0 objects</span>
        )}
      </FieldRow>

      {/* In groups */}
      <FieldRow label="In groups">
        {parentLabel ? (
          <span className="text-sm text-slate-300">{parentLabel}</span>
        ) : (
          <button className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-400 transition-colors">
            <Plus className="h-3 w-3" />
            Add to group
          </button>
        )}
      </FieldRow>

      {/* Diagrams — navigable list of views this node appears in */}
      <FieldRow label="Diagrams">
        {nodeViews.length === 0 ? (
          <span className="text-sm text-slate-500">Not in any diagram</span>
        ) : (
          <div className="flex flex-col gap-0.5">
            {nodeViews.map((v) => (
              <button
                key={v.id}
                onClick={() => { setActiveView(v.id); rederiveFromModel(); }}
                className={`text-sm text-left transition-colors ${
                  v.id === activeViewId
                    ? 'text-slate-200 font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {v.name}
              </button>
            ))}
          </div>
        )}
      </FieldRow>

      <FieldDivider />

      {/* Tags */}
      <SectionBlock label="Tags">
        <ChipInput
          values={tags}
          placeholder="Add tag"
          onAdd={addTag}
          onRemove={removeTag}
        />
      </SectionBlock>

      {/* Technology */}
      <SectionBlock label="Technology">
        <ChipInput
          values={technologies}
          placeholder="Add technology"
          onAdd={addTech}
          onRemove={removeTech}
        />
      </SectionBlock>

      {/* Links */}
      <SectionBlock label="Links">
        <LinkInput links={links} onAdd={addLink} onRemove={removeLink} />
      </SectionBlock>
    </div>
  );
}
