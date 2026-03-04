/**
 * Shared UI primitives for the SidePanel component family.
 * Extracted to avoid duplication across NodeSidePanel, GroupSidePanel, EdgeSidePanel.
 */

import { useState } from 'react';
import { ExternalLink, Link2, Plus, X } from 'lucide-react';
import type { StatusType } from '../../types/workflow';

// ── Field row ──────────────────────────────────────────────────────────────

/**
 * Two-column horizontal field row.
 * Left: muted label (~88px fixed); Right: value content.
 */
export function FieldRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[88px_1fr] items-start gap-2 py-2.5">
      <span className="text-sm text-slate-500 pt-px leading-5 shrink-0">{label}</span>
      <div className="min-w-0 leading-5">{children}</div>
    </div>
  );
}

/**
 * A subtle hairline divider between the data rows and section blocks.
 */
export function FieldDivider() {
  return <div className="border-t mt-1 mb-0" style={{ borderColor: 'rgba(38,38,38,0.7)' }} />;
}

/**
 * Section block (Tags / Technology / Links).
 * Full-width layout: label on top, content below.
 */
export function SectionBlock({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="pt-3 pb-2">
      <div className="text-sm text-slate-500 mb-2">{label}</div>
      {children}
    </div>
  );
}

// ── Status badge ───────────────────────────────────────────────────────────

const STATUS_OPTIONS: StatusType[] = ['live', 'future', 'deprecated', 'removed'];

const STATUS_STYLE: Record<StatusType, { dot: string; text: string; ring: string }> = {
  live:       { dot: 'bg-emerald-400', text: 'text-emerald-300', ring: 'border-emerald-500/25 bg-emerald-500/10' },
  future:     { dot: 'bg-blue-400',    text: 'text-blue-300',    ring: 'border-blue-500/25 bg-blue-500/10' },
  deprecated: { dot: 'bg-amber-400',   text: 'text-amber-300',   ring: 'border-amber-500/25 bg-amber-500/10' },
  removed:    { dot: 'bg-red-400',     text: 'text-red-300',     ring: 'border-red-500/25 bg-red-500/10' },
};

/**
 * Compact status pill. Click cycles through: null → live → future → deprecated → removed → null.
 */
export function StatusBadge({
  value,
  onChange,
}: {
  value: StatusType | null;
  onChange: (value: StatusType | null) => void;
}) {
  function cycle() {
    if (!value) return onChange('live');
    const idx = STATUS_OPTIONS.indexOf(value);
    const next = idx === STATUS_OPTIONS.length - 1 ? null : STATUS_OPTIONS[idx + 1];
    onChange(next);
  }

  if (!value) {
    return (
      <button
        onClick={cycle}
        className="text-sm text-slate-500 hover:text-slate-400 transition-colors"
        title="Set status"
      >
        —
      </button>
    );
  }

  const s = STATUS_STYLE[value];
  return (
    <button
      onClick={cycle}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs border transition-colors cursor-pointer ${s.ring} ${s.text}`}
      title="Click to change status"
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.dot}`} />
      <span className="capitalize">{value}</span>
    </button>
  );
}

// ── Chip input ─────────────────────────────────────────────────────────────

/**
 * Tag / technology chip input.
 * Shows existing chips + a "+ Add X" pill button that expands to an input.
 */
export function ChipInput({
  values,
  placeholder,
  onAdd,
  onRemove,
}: {
  values: string[];
  placeholder: string;
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [draft, setDraft] = useState('');

  function commit() {
    const trimmed = draft.trim();
    if (trimmed && !values.includes(trimmed)) onAdd(trimmed);
    setDraft('');
    setIsAdding(false);
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((v) => (
        <span
          key={v}
          className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-0.5 rounded-lg text-xs bg-white/[0.06] border border-white/10 text-slate-300"
        >
          {v}
          <button
            onClick={() => onRemove(v)}
            className="text-slate-500 hover:text-slate-300 transition-colors"
            aria-label={`Remove ${v}`}
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </span>
      ))}

      {isAdding ? (
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          className="bg-white/5 border border-white/15 rounded-lg px-2.5 py-0.5 text-xs text-slate-300 placeholder:text-slate-600 outline-none w-28"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { setDraft(''); setIsAdding(false); }
          }}
          onBlur={commit}
          placeholder={placeholder}
          aria-label={`Add ${placeholder}`}
        />
      ) : (
        <button
          onClick={() => setIsAdding(true)}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border border-white/10 text-xs text-slate-500 hover:text-slate-400 hover:border-white/20 transition-colors"
        >
          <Plus className="h-2.5 w-2.5" />
          {placeholder}
        </button>
      )}
    </div>
  );
}

// ── Link input ─────────────────────────────────────────────────────────────

/**
 * Link list + paste-link input box.
 * Each saved link renders as a chip with external-link icon + remove button.
 * The input area is a full-width rounded box with a link icon inside.
 */
export function LinkInput({
  links,
  onAdd,
  onRemove,
}: {
  links: Array<{ url: string; label?: string }>;
  onAdd: (link: { url: string; label?: string }) => void;
  onRemove: (url: string) => void;
}) {
  const [draft, setDraft] = useState('');

  function commit() {
    const trimmed = draft.trim();
    if (trimmed && !links.find((l) => l.url === trimmed)) {
      // Ensure the URL is absolute so it opens to the real site, not a relative path
      const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      onAdd({ url });
    }
    setDraft('');
  }

  return (
    <div className="flex flex-col gap-1.5">
      {links.map((l) => (
        <span
          key={l.url}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-white/10 bg-white/[0.04] text-xs text-slate-300 max-w-full"
        >
          <ExternalLink className="h-3 w-3 shrink-0 text-slate-500" />
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate hover:text-slate-100 flex-1 transition-colors"
          >
            {l.label || l.url}
          </a>
          <button
            onClick={() => onRemove(l.url)}
            className="text-slate-500 hover:text-slate-300 shrink-0 transition-colors"
            aria-label={`Remove ${l.url}`}
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </span>
      ))}

      {/* Paste-link input box */}
      <div
        className="flex items-center gap-2 px-3 py-2 rounded-xl border border-white/10"
        style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}
      >
        <Link2 className="h-3.5 w-3.5 text-slate-600 shrink-0" />
        <input
          className="bg-transparent text-xs text-slate-400 placeholder:text-slate-600 outline-none flex-1"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
          }}
          onBlur={commit}
          placeholder="Paste link"
          aria-label="Paste link"
        />
      </div>
    </div>
  );
}
