/**
 * NodeSidePanel — Details tab content for terminal-system nodes.
 * Reads from modelStore, writes via updateModelNodeData + markDirty.
 * History policy: text fields → saveToHistory on blur/Enter; chips/selects → immediately.
 */

import { Plus } from 'lucide-react';
import { useModelStore } from '../../stores/modelStore';
import { useWorkflowStore } from '../../stores/workflowStore';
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
  const views = useModelStore((s) => s.views);
  const updateModelNodeData = useModelStore((s) => s.updateModelNodeData);

  const markDirty = useWorkflowStore((s) => s.markDirty);
  const saveToHistory = useWorkflowStore((s) => s.saveToHistory);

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

  // Diagrams count: views where this node appears
  const diagramCount = Object.values(views).filter((v) =>
    Array.isArray(v.nodeIds) && v.nodeIds.includes(nodeId)
  ).length;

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

      {/* Belongs to (Phase 9 placeholder) */}
      <FieldRow label="Belongs to">
        <span className="text-sm text-slate-500">—</span>
      </FieldRow>

      {/* Status — cycling pill badge */}
      <FieldRow label="Status">
        <StatusBadge value={status} onChange={setStatus} />
      </FieldRow>

      {/* Contains (Phase 9 placeholder) */}
      <FieldRow label="Contains">
        <span className="text-sm text-slate-500">0 objects</span>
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

      {/* Diagrams */}
      <FieldRow label="Diagrams">
        <span className="text-sm text-slate-400">
          In{' '}
          <span className="text-slate-200 font-medium">
            {diagramCount} diagram{diagramCount !== 1 ? 's' : ''}
          </span>{' '}
          →
        </span>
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
