/**
 * SidePanel — fixed right-side overlay panel with slide-in-from-right animation.
 * Width: 320px. Does not displace canvas layout.
 *
 * Design: APP_DESIGN_GUIDE § 4.1 — solid #161616 surface, #333333 border,
 * sharp corners (no radius), uppercase tracking header, flat segmented tabs.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { Trash2, X } from 'lucide-react';

export type SidePanelTab = 'details' | 'connections' | 'history';

export interface SidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  /** Icon rendered in the panel header (e.g. from renderHeaderIcon). */
  headerIcon: React.ReactNode;
  /** Primary title shown in the header. */
  title: string;
  /** Called when the user edits the title inline (on blur or Enter). */
  onTitleChange?: (value: string) => void;
  /** Optional editable description field. */
  description?: string;
  /** Called when description changes (on blur or Enter). */
  onDescriptionChange?: (value: string) => void;
  /** Called when the user clicks the delete button in the header. */
  onDelete?: () => void;
  showConnectionsTab?: boolean;
  /** Content rendered in the Details tab body. */
  detailsContent: React.ReactNode;
  /** Content rendered in the Connections tab body. */
  connectionsContent?: React.ReactNode;
  /** When true, skips the CSS slide transition (use when closing due to context switch). */
  instant?: boolean;
}

export function SidePanel({
  isOpen,
  onClose,
  headerIcon,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  onDelete,
  showConnectionsTab = true,
  detailsContent,
  connectionsContent,
  instant = false,
}: SidePanelProps) {
  const [activeTab, setActiveTab] = useState<SidePanelTab>('details');
  const [draftDescription, setDraftDescription] = useState(description ?? '');
  const descriptionRef = useRef<HTMLInputElement>(null);

  // Inline title editing
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);
  const titleInputRef = useRef<HTMLInputElement>(null);

  // Sync draftTitle when the panel switches to a different item
  useEffect(() => {
    setDraftTitle(title);
    setIsEditingTitle(false);
  }, [title, isOpen]);

  const handleTitleCommit = useCallback(() => {
    setIsEditingTitle(false);
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setDraftTitle(title);
      return;
    }
    if (trimmed !== title) onTitleChange?.(trimmed);
  }, [draftTitle, title, onTitleChange]);

  // Keep draft in sync when the panel switches to a different item
  useEffect(() => {
    setDraftDescription(description ?? '');
  }, [description, isOpen]);

  // Reset to Details tab whenever the panel opens on a new item
  useEffect(() => {
    if (isOpen) setActiveTab('details');
  }, [isOpen, title]);

  const handleDescriptionBlur = () => {
    if (onDescriptionChange && draftDescription !== (description ?? '')) {
      onDescriptionChange(draftDescription);
    }
  };

  const handleDescriptionKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      descriptionRef.current?.blur();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setDraftDescription(description ?? '');
      descriptionRef.current?.blur();
    }
  };

  // Tabs to show: always Details + History; Connections only if showConnectionsTab
  const tabs: SidePanelTab[] = showConnectionsTab
    ? ['details', 'connections', 'history']
    : [];

  const TAB_LABELS: Record<SidePanelTab, string> = {
    details: 'Details',
    connections: 'Connections',
    history: 'History',
  };

  return (
    <div
      className={[
        'absolute top-0 right-0 h-full z-[40]',
        'flex flex-col',
        instant ? '' : 'transition-transform duration-300 ease-in-out',
        isOpen ? 'translate-x-0' : 'translate-x-full',
      ].join(' ')}
      style={{
        width: '320px',
        backgroundColor: '#161616',
        borderLeft: '1px solid #333333',
      }}
      aria-label="Detail panel"
      aria-hidden={!isOpen}
    >
      {/* ── Header ── */}
      <header
        className="flex items-center justify-between px-4 py-3 shrink-0"
        style={{ borderBottom: '1px solid #333333', backgroundColor: '#161616' }}
      >
        <div className="flex items-center gap-3">
          {/* Icon */}
          <span className="flex items-center justify-center text-[#137fec]" style={{ fontSize: '20px' }}>
            {headerIcon}
          </span>

          {/* Title — click to edit inline */}
          {isEditingTitle ? (
            <input
              ref={titleInputRef}
              autoFocus
              className="text-sm font-bold tracking-tight uppercase outline-none border-b bg-transparent transition-colors"
              style={{
                color: '#E5E5E5',
                fontFamily: "'Inter', sans-serif",
                borderColor: '#3B82F6',
              }}
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={handleTitleCommit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); titleInputRef.current?.blur(); }
                if (e.key === 'Escape') { e.preventDefault(); setDraftTitle(title); setIsEditingTitle(false); }
              }}
              aria-label="Edit title"
              tabIndex={isOpen ? 0 : -1}
            />
          ) : (
            <h2
              className={[
                'text-sm font-bold tracking-tight uppercase',
                onTitleChange ? 'cursor-text' : '',
              ].join(' ')}
              style={{ color: '#E5E5E5', fontFamily: "'Inter', sans-serif" }}
              title={onTitleChange ? 'Click to edit' : title}
              onClick={() => { if (onTitleChange) setIsEditingTitle(true); }}
            >
              {title}
            </h2>
          )}
        </div>

        <div className="flex items-center gap-1">
          {/* Delete button */}
          {onDelete && (
            <button
              onClick={onDelete}
              className="p-1.5 transition-colors"
              style={{ color: '#888888' }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.08)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
              aria-label="Delete"
              tabIndex={isOpen ? 0 : -1}
              title="Delete"
            >
              <Trash2 className="h-[18px] w-[18px]" />
            </button>
          )}

          {/* Close button */}
          <button
            onClick={onClose}
            className="p-1.5 transition-colors"
            style={{ color: '#888888' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.08)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
            aria-label="Close panel"
            tabIndex={isOpen ? 0 : -1}
          >
            <X className="h-[18px] w-[18px]" />
          </button>
        </div>
      </header>

      {/* ── Tab bar (flat segmented control) ── */}
      {tabs.length > 0 && (
        <nav
          className="px-4 py-3 shrink-0"
          style={{ borderBottom: '1px solid #333333' }}
        >
          <div
            className="flex p-1"
            style={{
              backgroundColor: '#0D0D0D',
              border: '1px solid #333333',
            }}
          >
            {tabs.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className="flex-1 px-3 py-2 text-[11px] font-medium uppercase tracking-wider transition-colors"
                style={{
                  color: activeTab === tab ? '#ffffff' : '#888888',
                  backgroundColor: activeTab === tab ? '#137fec' : 'transparent',
                  fontFamily: "'Inter', sans-serif",
                  letterSpacing: '0.08em',
                }}
                tabIndex={isOpen ? 0 : -1}
              >
                {TAB_LABELS[tab]}
              </button>
            ))}
          </div>
        </nav>
      )}

      {/* ── Tab body (scrollable) ── */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {(tabs.length === 0 || activeTab === 'details') && (
          <div>
            {detailsContent}

            {/* Description field — below detail rows */}
            {(onDescriptionChange !== undefined || description) && (
              <div className="px-4 py-3" style={{ borderTop: '1px solid #333333' }}>
                <div
                  className="text-[11px] uppercase tracking-widest font-bold mb-2"
                  style={{ color: '#888888', fontFamily: "'Inter', sans-serif" }}
                >
                  Description
                </div>
                <input
                  ref={descriptionRef}
                  className="w-full bg-transparent text-xs outline-none border-b transition-colors pb-0.5"
                  style={{
                    color: '#E5E5E5',
                    fontFamily: "'Inter', sans-serif",
                    borderColor: 'transparent',
                    placeholder: '#888888',
                  }}
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  onBlur={handleDescriptionBlur}
                  onKeyDown={handleDescriptionKeyDown}
                  onFocus={(e) => { (e.currentTarget as HTMLElement).style.borderColor = '#333333'; }}
                  placeholder="+ Add brief description"
                  aria-label="Description"
                  tabIndex={isOpen ? 0 : -1}
                />
              </div>
            )}
          </div>
        )}
        {activeTab === 'connections' && showConnectionsTab && (
          <div className="px-4 py-4">{connectionsContent}</div>
        )}
        {activeTab === 'history' && (
          <div
            className="text-xs pt-4 text-center"
            style={{ color: '#888888', fontFamily: "'JetBrains Mono', monospace" }}
          >
            Coming soon
          </div>
        )}
      </div>
    </div>
  );
}
