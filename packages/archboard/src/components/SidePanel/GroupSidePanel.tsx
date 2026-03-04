/**
 * GroupSidePanel — Details tab content for group nodes.
 * Similar to NodeSidePanel with group-specific differences:
 *   - Type is always "Group" (read-only)
 *   - "In groups" is read-only (parent group name or "—", no attach UI)
 *   - "Contains" shows direct children count (live from modelStore)
 */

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

export interface GroupSidePanelProps {
  nodeId: string;
}

export function GroupSidePanel({ nodeId }: GroupSidePanelProps) {
  const nodes = useModelStore((s) => s.nodes);
  const edges = useModelStore((s) => s.edges);
  const views = useModelStore((s) => s.views);
  const activeViewId = useModelStore((s) => s.activeViewId);
  const viewConfig = useModelStore((s) => s.viewConfig);
  const updateModelNodeData = useModelStore((s) => s.updateModelNodeData);
  const setActiveView = useModelStore((s) => s.setActiveView);

  const markDirty = useWorkflowStore((s) => s.markDirty);
  const saveToHistory = useWorkflowStore((s) => s.saveToHistory);
  const rederiveFromModel = useWorkflowStore((s) => s.rederiveFromModel);

  const node = nodes[nodeId];
  const data = node?.data;

  if (!node || !data) {
    return <div className="text-xs text-slate-500 pt-2">Group not found.</div>;
  }

  // Direct children count: nodes where parentId === nodeId
  const directChildCount = Object.values(nodes).filter(
    (n) => n.parentId === nodeId
  ).length;

  // Parent group (if nested)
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

  // Diagrams: all views this group node appears in (via resolveVisibleSets for accuracy)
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

  return (
    <div className="text-slate-300">
      {/* Type */}
      <FieldRow label="Type">
        <span className="text-sm text-slate-300">Group</span>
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

      {/* Contains — direct children count */}
      <FieldRow label="Contains">
        <span className="text-sm text-slate-400">
          {directChildCount} {directChildCount === 1 ? 'object' : 'objects'}
        </span>
      </FieldRow>

      {/* In groups — read-only */}
      <FieldRow label="In groups">
        <span className="text-sm text-slate-400">{parentLabel ?? '—'}</span>
      </FieldRow>

      {/* Diagrams — navigable list of views this group appears in */}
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
