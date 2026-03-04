/**
 * SidePanel — fixed right-side overlay panel with slide-in-from-right animation.
 * Width: w-72 (288px). Does not displace canvas layout.
 *
 * Theming follows the same palette token pattern as the node palette in WorkflowCanvas:
 *   backgroundColor: 'rgba(16, 16, 16, 0.5)'
 *   borderColor: 'rgba(38, 38, 38, 0.4)' (left border only)
 *   boxShadow: 'none'
 *   backdrop-blur-md
 *   rounded-2xl (top-left / bottom-left corners; right edge is flush to viewport)
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { Trash2, X } from 'lucide-react';

export type SidePanelTab = 'details' | 'connections' | 'history';

export interface SidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  /** Icon rendered in the panel header icon-box (e.g. from renderHeaderIcon). */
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
        'absolute top-0 right-0 h-full w-72 z-[998]',
        'flex flex-col',
        'border-l rounded-l-2xl',
        'backdrop-blur-md',
        'transition-transform duration-300 ease-in-out',
        isOpen ? 'translate-x-0' : 'translate-x-full',
      ].join(' ')}
      style={{
        backgroundColor: 'rgba(16, 16, 16, 0.5)',
        borderColor: 'rgba(38, 38, 38, 0.4)',
        boxShadow: 'none',
      }}
      aria-label="Detail panel"
      aria-hidden={!isOpen}
    >
      {/* ── Header ── */}
      <div className="flex items-center gap-2.5 px-4 pt-5 pb-3 shrink-0">
        {/* Icon box */}
        <span
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg shrink-0 border text-slate-300"
          style={{ backgroundColor: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.10)' }}
        >
          {headerIcon}
        </span>

        {/* Title — click to edit inline (only when onTitleChange is provided) */}
        {isEditingTitle ? (
          <input
            ref={titleInputRef}
            autoFocus
            className="flex-1 text-sm font-semibold text-slate-200 bg-transparent outline-none border-b border-slate-600 focus:border-slate-400 truncate transition-colors"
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
          <span
            className={[
              'flex-1 text-sm font-semibold text-slate-200 truncate',
              onTitleChange ? 'cursor-text hover:text-white' : '',
            ].join(' ')}
            title={onTitleChange ? 'Click to edit' : title}
            onClick={() => { if (onTitleChange) setIsEditingTitle(true); }}
          >
            {title}
          </span>
        )}

        {/* Delete button */}
        {onDelete && (
          <button
            onClick={onDelete}
            className="p-1 rounded text-slate-500 hover:text-red-400 hover:bg-red-400/10 transition-colors"
            aria-label="Delete"
            tabIndex={isOpen ? 0 : -1}
            title="Delete"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Close button */}
        <button
          onClick={onClose}
          className="p-1 rounded text-slate-500 hover:text-slate-300 hover:bg-white/5 transition-colors"
          aria-label="Close panel"
          tabIndex={isOpen ? 0 : -1}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* ── Description field ── */}
      <div className="px-4 pb-3 shrink-0">
        <div className="text-xs text-slate-500 mb-1">Display description</div>
        <input
          ref={descriptionRef}
          className="w-full bg-transparent text-xs text-slate-400 placeholder:text-slate-600 outline-none border-b border-transparent focus:border-slate-700 transition-colors pb-0.5"
          value={draftDescription}
          onChange={(e) => setDraftDescription(e.target.value)}
          onBlur={handleDescriptionBlur}
          onKeyDown={handleDescriptionKeyDown}
          placeholder="+ Add brief description"
          aria-label="Description"
          tabIndex={isOpen ? 0 : -1}
        />
      </div>

      {/* ── Tab bar (pill/capsule style) ── */}
      {tabs.length > 0 && (
        <div className="px-4 pb-3 shrink-0">
          <div
            className="flex rounded-xl p-0.5"
            style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}
          >
            {tabs.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={[
                  'flex-1 py-1.5 text-xs font-medium rounded-[10px] transition-colors',
                  activeTab === tab
                    ? 'text-slate-200 bg-white/10'
                    : 'text-slate-500 hover:text-slate-400',
                ].join(' ')}
                tabIndex={isOpen ? 0 : -1}
              >
                {TAB_LABELS[tab]}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Tab body (scrollable) ── */}
      <div className="flex-1 overflow-y-auto min-h-0 px-4 py-2">
        {(tabs.length === 0 || activeTab === 'details') && detailsContent}
        {activeTab === 'connections' && showConnectionsTab && connectionsContent}
        {activeTab === 'history' && (
          <div className="text-xs text-slate-500 pt-4 text-center">Coming soon</div>
        )}
      </div>
    </div>
  );
}
