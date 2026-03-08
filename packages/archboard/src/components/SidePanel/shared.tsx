/**
 * Shared UI primitives for the SidePanel component family.
 * Design: APP_DESIGN_GUIDE — solid #161616 surface, #333333 borders,
 * monospace uppercase labels, sharp corners throughout.
 */

import { useState } from 'react';
import { ExternalLink, Link2, Plus, X } from 'lucide-react';
import type { StatusType } from '../../types/workflow';

// ── Field row ──────────────────────────────────────────────────────────────

/**
 * Horizontal key-value row matching the design spec:
 * Rows are separated by 1px #333333 gaps on a #333333 bg (space-y-px trick).
 * Each row: bg #161616, p-3, label left / value right.
 */
export function FieldRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="flex justify-between items-center p-3"
      style={{ backgroundColor: '#161616' }}
    >
      <span
        className="text-[11px] uppercase tracking-widest font-bold shrink-0"
        style={{ color: '#888888', fontFamily: "'Inter', sans-serif" }}
      >
        {label}
      </span>
      <div
        className="text-right leading-5 min-w-0"
        style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', color: '#E5E5E5' }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Container that wraps FieldRows with the "space-y-px on a #333333 bg" grid effect.
 * Wrap all FieldRows in this for the bordered key-value table look.
 */
export function FieldGrid({ children }: { children: React.ReactNode }) {
  return (
    <section
      className="space-y-px"
      style={{ backgroundColor: '#333333' }}
    >
      {children}
    </section>
  );
}

/**
 * A subtle hairline divider between sections.
 */
export function FieldDivider() {
  return <div style={{ borderTop: '1px solid #333333', margin: '0' }} />;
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
    <div className="px-4 pt-4 pb-3" style={{ borderBottom: '1px solid #333333' }}>
      <div
        className="text-[11px] uppercase tracking-widest font-bold mb-3"
        style={{ color: '#888888', fontFamily: "'Inter', sans-serif" }}
      >
        {label}
      </div>
      {children}
    </div>
  );
}

// ── Status badge ───────────────────────────────────────────────────────────

const STATUS_OPTIONS: StatusType[] = ['live', 'future', 'deprecated', 'removed'];

// Aligned to APP_DESIGN_GUIDE palette tokens
const STATUS_STYLE: Record<StatusType, { bg: string; color: string; border: string }> = {
  live:       { bg: 'rgba(76,195,138,0.12)',  color: '#4CC38A', border: 'rgba(76,195,138,0.3)'  },
  future:     { bg: 'rgba(59,130,246,0.12)',  color: '#3B82F6', border: 'rgba(59,130,246,0.3)'  },
  deprecated: { bg: 'rgba(255,176,28,0.12)',  color: '#FFB01C', border: 'rgba(255,176,28,0.3)'  },
  removed:    { bg: 'rgba(255,74,74,0.12)',   color: '#FF4A4A', border: 'rgba(255,74,74,0.3)'   },
};

/**
 * Compact status pill matching the design spec badge style.
 * Click cycles through: null → live → future → deprecated → removed → null.
 */
export function StatusBadge({
  value,
  onChange,
}: {
  value: StatusType | null;
  onChange: (value: StatusType | null) => void;
}) {
  function cycle(e: React.MouseEvent) {
    e.stopPropagation();
    if (!value) return onChange('live');
    const idx = STATUS_OPTIONS.indexOf(value);
    const next = idx === STATUS_OPTIONS.length - 1 ? null : STATUS_OPTIONS[idx + 1];
    onChange(next);
  }

  if (!value) {
    return (
      <button
        onClick={cycle}
        className="text-xs transition-colors"
        style={{ color: '#888888', fontFamily: "'JetBrains Mono', monospace" }}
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
      className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-bold uppercase cursor-pointer transition-colors"
      style={{
        backgroundColor: s.bg,
        color: s.color,
        border: `1px solid ${s.border}`,
        fontFamily: "'JetBrains Mono', monospace",
        letterSpacing: '0.05em',
        // pill shape matching spec
        borderRadius: '999px',
      }}
      title="Click to change status"
    >
      {value}
    </button>
  );
}

// ── Chip input ─────────────────────────────────────────────────────────────

/**
 * Tag / technology chip input.
 * Shows existing chips + dashed "+ Add X" button that expands to an input.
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
    <div className="flex flex-col gap-2">
      {/* Existing chips */}
      {values.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {values.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium"
              style={{
                backgroundColor: 'rgba(255,255,255,0.05)',
                border: '1px solid #333333',
                color: '#E5E5E5',
                fontFamily: "'JetBrains Mono', monospace",
              }}
            >
              {v}
              <button
                onClick={() => onRemove(v)}
                className="transition-colors ml-0.5"
                style={{ color: '#888888' }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = '#E5E5E5'; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = '#888888'; }}
                aria-label={`Remove ${v}`}
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Add input or dashed button */}
      {isAdding ? (
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          className="text-xs outline-none px-3 py-2 w-full"
          style={{
            backgroundColor: '#0D0D0D',
            border: '1px solid #333333',
            color: '#E5E5E5',
            fontFamily: "'JetBrains Mono', monospace",
          }}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => { (e.currentTarget as HTMLElement).style.borderColor = '#3B82F6'; }}
          onBlur={(e) => { (e.currentTarget as HTMLElement).style.borderColor = '#333333'; commit(); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { setDraft(''); setIsAdding(false); }
          }}
          placeholder={placeholder}
          aria-label={`Add ${placeholder}`}
        />
      ) : (
        <button
          onClick={() => setIsAdding(true)}
          className="w-full flex items-center justify-center gap-2 py-2 text-xs uppercase tracking-wide transition-colors"
          style={{
            border: '1px dashed #333333',
            color: '#888888',
            fontFamily: "'Inter', sans-serif",
            letterSpacing: '0.05em',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.color = '#E5E5E5';
            (e.currentTarget as HTMLElement).style.borderColor = '#888888';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.color = '#888888';
            (e.currentTarget as HTMLElement).style.borderColor = '#333333';
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          Add {placeholder}
        </button>
      )}
    </div>
  );
}

// ── Technology item ────────────────────────────────────────────────────────

/**
 * Technology chip rendered as a bordered row item with an icon box.
 * Used in the Technology SectionBlock.
 */
export function TechChipInput({
  values,
  placeholder,
  onAdd,
  onRemove,
  icon,
}: {
  values: string[];
  placeholder: string;
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
  icon?: React.ReactNode;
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
    <div className="flex flex-col gap-2">
      {/* Existing tech items as rows */}
      {values.map((v) => (
        <div
          key={v}
          className="flex items-center gap-3 p-2 transition-colors"
          style={{
            backgroundColor: '#0D0D0D',
            border: '1px solid #333333',
          }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = '#141414'; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = '#0D0D0D'; }}
        >
          {icon && (
            <div
              className="w-6 h-6 flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'rgba(19,127,236,0.2)' }}
            >
              <span style={{ color: '#137fec', fontSize: '14px' }}>{icon}</span>
            </div>
          )}
          <span
            className="text-xs flex-1"
            style={{ color: '#E5E5E5', fontFamily: "'JetBrains Mono', monospace" }}
          >
            {v}
          </span>
          <button
            onClick={() => onRemove(v)}
            className="transition-colors"
            style={{ color: '#888888' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = '#E5E5E5'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = '#888888'; }}
            aria-label={`Remove ${v}`}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}

      {/* Add input or dashed button */}
      {isAdding ? (
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          className="text-xs outline-none px-3 py-2 w-full"
          style={{
            backgroundColor: '#0D0D0D',
            border: '1px solid #3B82F6',
            color: '#E5E5E5',
            fontFamily: "'JetBrains Mono', monospace",
          }}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { setDraft(''); setIsAdding(false); }
          }}
          placeholder={placeholder}
          aria-label={`Add ${placeholder}`}
        />
      ) : (
        <button
          onClick={() => setIsAdding(true)}
          className="w-full flex items-center justify-center gap-2 py-2 text-xs uppercase tracking-wide transition-colors"
          style={{
            border: '1px dashed #333333',
            color: '#888888',
            fontFamily: "'Inter', sans-serif",
            letterSpacing: '0.05em',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.color = '#E5E5E5';
            (e.currentTarget as HTMLElement).style.borderColor = '#888888';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.color = '#888888';
            (e.currentTarget as HTMLElement).style.borderColor = '#333333';
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          Add {placeholder}
        </button>
      )}
    </div>
  );
}

// ── Link input ─────────────────────────────────────────────────────────────

/**
 * Link list + paste-link input box matching the design spec.
 * Each saved link renders as a chip; input is a full-width box with link icon.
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
      const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      onAdd({ url });
    }
    setDraft('');
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Saved links */}
      {links.map((l) => (
        <span
          key={l.url}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs max-w-full"
          style={{
            backgroundColor: 'rgba(255,255,255,0.04)',
            border: '1px solid #333333',
            color: '#E5E5E5',
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          <ExternalLink className="h-3 w-3 shrink-0" style={{ color: '#888888' }} />
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate flex-1 transition-colors"
            style={{ color: '#137fec' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'underline'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.textDecoration = 'none'; }}
          >
            {l.label || l.url}
          </a>
          <button
            onClick={() => onRemove(l.url)}
            className="shrink-0 transition-colors"
            style={{ color: '#888888' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = '#E5E5E5'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = '#888888'; }}
            aria-label={`Remove ${l.url}`}
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </span>
      ))}

      {/* Paste-link input box */}
      <div
        className="flex items-center gap-2 px-3 py-2"
        style={{
          backgroundColor: '#0D0D0D',
          border: '1px solid #333333',
        }}
      >
        <Link2 className="h-3.5 w-3.5 shrink-0" style={{ color: '#137fec' }} />
        <input
          className="bg-transparent text-xs outline-none flex-1"
          style={{
            color: '#888888',
            fontFamily: "'JetBrains Mono', monospace",
          }}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => {
            const parent = e.currentTarget.closest('div') as HTMLElement;
            if (parent) parent.style.borderColor = '#3B82F6';
          }}
          onBlur={(e) => {
            const parent = e.currentTarget.closest('div') as HTMLElement;
            if (parent) parent.style.borderColor = '#333333';
            commit();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
          }}
          placeholder="https://resource-url.com"
          aria-label="Paste link"
        />
      </div>
    </div>
  );
}
