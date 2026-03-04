/**
 * EdgeSidePanel — Details tab content for model edges.
 * Reads from modelStore edges + nodes (for sender/receiver names).
 * Writes via updateModelEdge + markDirty.
 * History policy: text fields (via) → saveToHistory on blur/Enter; select/flip → immediately.
 * No Connections tab for edges.
 */

import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useModelStore } from '../../stores/modelStore';
import { useWorkflowStore } from '../../stores/workflowStore';
import { resolveVisibleSets } from '../../stores/viewDerived';
import { renderHeaderIcon } from '../../utils/nodeIcons';
import type { StatusType, ModelEdge } from '../../types/workflow';
import {
  FieldRow,
  FieldDivider,
  SectionBlock,
  StatusBadge,
  ChipInput,
  LinkInput,
} from './shared';

const DIRECTION_OPTIONS = ['outgoing', 'bidirectional', 'none'] as const;
type Direction = (typeof DIRECTION_OPTIONS)[number];

const DIRECTION_LABELS: Record<Direction, string> = {
  outgoing: 'Outgoing',
  bidirectional: 'Bidirectional',
  none: 'None',
};

export interface EdgeSidePanelProps {
  edgeId: string;
}

export function EdgeSidePanel({ edgeId }: EdgeSidePanelProps) {
  const nodes = useModelStore((s) => s.nodes);
  const edges = useModelStore((s) => s.edges);
  const views = useModelStore((s) => s.views);
  const activeViewId = useModelStore((s) => s.activeViewId);
  const viewConfig = useModelStore((s) => s.viewConfig);
  const updateModelEdge = useModelStore((s) => s.updateModelEdge);
  const setActiveView = useModelStore((s) => s.setActiveView);

  const markDirty = useWorkflowStore((s) => s.markDirty);
  const saveToHistory = useWorkflowStore((s) => s.saveToHistory);
  const rederiveFromModel = useWorkflowStore((s) => s.rederiveFromModel);

  const edge = edges[edgeId];

  if (!edge) {
    return <div className="text-xs text-slate-500 pt-2">Edge not found.</div>;
  }

  const sourceNode = nodes[edge.source.nodeId];
  const destNode = nodes[edge.dest.nodeId];

  const sourceLabel = sourceNode?.data.label ?? edge.source.nodeId;
  const destLabel = destNode?.data.label ?? edge.dest.nodeId;
  const sourceC4Type = sourceNode?.data.c4Type ?? (sourceNode?.data.registryType as string | undefined);

  const via = edge.via ?? '';
  const status = edge.status ?? null;
  const direction: Direction = (edge.direction as Direction) ?? 'outgoing';
  const tags = Array.isArray(edge.tags) ? edge.tags : [];
  const technologies = Array.isArray(edge.technologies) ? edge.technologies : [];
  const links = Array.isArray(edge.links) ? edge.links : [];

  // Diagrams: all views this edge appears in (via resolveVisibleSets for accuracy)
  const edgeViews = Object.values(views).filter((v) => {
    const { edgeIds } = resolveVisibleSets(nodes, edges, v, viewConfig);
    return edgeIds.has(edgeId);
  });

  // ── Mutators ──

  function mutate(updates: Partial<ModelEdge>) {
    updateModelEdge(edgeId, updates);
    markDirty();
  }

  function handleViaBlur(value: string) {
    const trimmed = value.trim();
    if (trimmed !== (edge.via ?? '')) {
      mutate({ via: trimmed || undefined });
      saveToHistory();
    }
  }

  function setStatus(value: StatusType | null) {
    mutate({ status: value ?? undefined });
    saveToHistory();
  }

  function flipDirection() {
    const idx = DIRECTION_OPTIONS.indexOf(direction);
    const next = DIRECTION_OPTIONS[(idx + 1) % DIRECTION_OPTIONS.length];
    mutate({ direction: next });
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
      {/* Sender */}
      <FieldRow label="Sender">
        <span className="inline-flex items-center gap-1.5 text-sm text-slate-300">
          {sourceC4Type && (
            <span className="text-slate-400 shrink-0">
              {renderHeaderIcon(sourceC4Type)}
            </span>
          )}
          {sourceLabel}
        </span>
      </FieldRow>

      {/* Receiver */}
      <FieldRow label="Receiver">
        <span className="text-sm text-slate-300">{destLabel}</span>
      </FieldRow>

      {/* Via */}
      <FieldRow label="Via">
        <ViaInput initialValue={via} onCommit={handleViaBlur} />
      </FieldRow>

      {/* Status — cycling pill badge */}
      <FieldRow label="Status">
        <StatusBadge value={status} onChange={setStatus} />
      </FieldRow>

      {/* Direction */}
      <FieldRow label="Direction">
        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-300">{DIRECTION_LABELS[direction]}</span>
          <button
            onClick={flipDirection}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs border border-white/10 text-slate-500 hover:border-slate-600 hover:text-slate-400 transition-colors"
            title="Cycle direction"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            Flip
          </button>
        </div>
      </FieldRow>

      {/* Diagrams — navigable list of views this edge appears in */}
      <FieldRow label="Diagrams">
        {edgeViews.length === 0 ? (
          <span className="text-sm text-slate-500">Not in any diagram</span>
        ) : (
          <div className="flex flex-col gap-0.5">
            {edgeViews.map((v) => (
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

/** Controlled input for the Via field — commits on blur or Enter */
function ViaInput({ initialValue, onCommit }: { initialValue: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(initialValue);

  return (
    <input
      className="w-full bg-transparent text-sm text-slate-300 placeholder:text-slate-600 outline-none border-b border-transparent focus:border-slate-700 transition-colors pb-0.5"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onCommit(draft)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); onCommit(draft); }
        if (e.key === 'Escape') { e.preventDefault(); setDraft(initialValue); }
      }}
      placeholder="+ Select objects"
    />
  );
}
