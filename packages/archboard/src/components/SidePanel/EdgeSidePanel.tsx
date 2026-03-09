/**
 * EdgeSidePanel — Details tab content for model edges.
 * Reads from modelStore edges + nodes (for sender/receiver names).
 * Writes via updateModelEdge + markDirty.
 * History policy: text fields (via) → saveToHistory on blur/Enter; select/flip → immediately.
 * No Connections tab for edges.
 */

import { useState, useEffect } from 'react';
import { RotateCcw } from 'lucide-react';
import { useModelStore } from '../../stores/modelStore';
import { useWorkflowStore } from '../../stores/workflowStore';
import { resolveVisibleSets } from '../../stores/viewDerived';
import { renderHeaderIcon } from '../../utils/nodeIcons';
import type { StatusType, ModelEdge } from '../../types/workflow';
import {
  FieldRow,
  FieldGrid,
  SectionBlock,
  StatusBadge,
  ChipInput,
  TechChipInput,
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
  /** Called when the user clicks the Sender or Receiver to select that node on the canvas. */
  onSelectNode?: (nodeId: string) => void;
}

export function EdgeSidePanel({ edgeId, onSelectNode }: EdgeSidePanelProps) {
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
    return (
      <div
        className="text-xs pt-4 px-4"
        style={{ color: '#888888', fontFamily: "'JetBrains Mono', monospace" }}
      >
        Edge not found.
      </div>
    );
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
    rederiveFromModel();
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
    <div>
      {/* Key-value details grid */}
      <FieldGrid>
        {/* Sender */}
        <FieldRow label="Sender">
          <button
            onClick={() => onSelectNode?.(edge.source.nodeId)}
            className="inline-flex items-center gap-1.5 transition-colors"
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '12px',
              color: onSelectNode ? '#137fec' : '#E5E5E5',
              cursor: onSelectNode ? 'pointer' : 'default',
              background: 'none',
              border: 'none',
              padding: 0,
            }}
            onMouseEnter={(e) => { if (onSelectNode) (e.currentTarget as HTMLElement).style.textDecoration = 'underline'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'none'; }}
            title={onSelectNode ? 'Select on canvas' : undefined}
          >
            {sourceC4Type && (
              <span className="shrink-0" style={{ color: '#888888' }}>
                {renderHeaderIcon(sourceC4Type)}
              </span>
            )}
            {sourceLabel}
          </button>
        </FieldRow>

        {/* Receiver */}
        <FieldRow label="Receiver">
          <button
            onClick={() => onSelectNode?.(edge.dest.nodeId)}
            className="transition-colors"
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '12px',
              color: onSelectNode ? '#137fec' : '#E5E5E5',
              cursor: onSelectNode ? 'pointer' : 'default',
              background: 'none',
              border: 'none',
              padding: 0,
            }}
            onMouseEnter={(e) => { if (onSelectNode) (e.currentTarget as HTMLElement).style.textDecoration = 'underline'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'none'; }}
            title={onSelectNode ? 'Select on canvas' : undefined}
          >
            {destLabel}
          </button>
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
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', color: '#E5E5E5' }}>
              {DIRECTION_LABELS[direction]}
            </span>
            <button
              onClick={flipDirection}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-xs transition-colors"
              style={{
                border: '1px solid #333333',
                color: '#888888',
                fontFamily: "'Inter', sans-serif",
                backgroundColor: 'transparent',
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.borderColor = '#888888';
                (e.currentTarget as HTMLElement).style.color = '#E5E5E5';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.borderColor = '#333333';
                (e.currentTarget as HTMLElement).style.color = '#888888';
              }}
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
            <span style={{ color: '#888888', fontFamily: "'JetBrains Mono', monospace", fontSize: '12px' }}>
              —
            </span>
          ) : (
            <div className="flex flex-col gap-0.5 items-end">
              {edgeViews.map((v) => (
                <button
                  key={v.id}
                  onClick={() => { setActiveView(v.id); rederiveFromModel(); }}
                  className="text-sm text-left transition-colors"
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '12px',
                    color: v.id === activeViewId ? '#E5E5E5' : '#137fec',
                    fontWeight: v.id === activeViewId ? 600 : 400,
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => {
                    if (v.id !== activeViewId) {
                      (e.currentTarget as HTMLElement).style.textDecoration = 'underline';
                    }
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLElement).style.textDecoration = 'none';
                  }}
                >
                  {v.name}
                </button>
              ))}
            </div>
          )}
        </FieldRow>
      </FieldGrid>

      {/* Sections */}
      <SectionBlock label="Tags">
        <ChipInput
          values={tags}
          placeholder="Add tag"
          onAdd={addTag}
          onRemove={removeTag}
        />
      </SectionBlock>

      <SectionBlock label="Technology">
        <TechChipInput
          values={technologies}
          placeholder="Add technology"
          onAdd={addTech}
          onRemove={removeTech}
        />
      </SectionBlock>

      <SectionBlock label="Links">
        <LinkInput links={links} onAdd={addLink} onRemove={removeLink} />
      </SectionBlock>
    </div>
  );
}

/** Controlled input for the Via field — commits on blur or Enter */
function ViaInput({ initialValue, onCommit }: { initialValue: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(initialValue);
  
  useEffect(() => {
    setDraft(initialValue);
  }, [initialValue]);

  return (
    <input
      className="w-full outline-none transition-colors"
      style={{
        backgroundColor: 'transparent',
        border: 'none',
        borderBottom: '1px solid transparent',
        color: '#E5E5E5',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: '12px',
        paddingBottom: '2px',
      }}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => { (e.currentTarget as HTMLInputElement).style.borderBottomColor = '#333333'; }}
      onBlur={(e) => {
        (e.currentTarget as HTMLInputElement).style.borderBottomColor = 'transparent';
        onCommit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); onCommit(draft); }
        if (e.key === 'Escape') { e.preventDefault(); setDraft(initialValue); }
      }}
      placeholder="+ Select objects"
    />
  );
}
