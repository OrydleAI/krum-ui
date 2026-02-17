/**
 * Sticky note color palette
 */
export const STICKY_NOTE_COLORS = [
  '#d2b48c', // Tan (default)
  '#fed7aa', // Light orange
  '#fecaca', // Light red/pink
  '#bbf7d0', // Light green
  '#bfdbfe', // Light blue
  '#c7d2fe', // Light indigo
  '#e9d5ff', // Light purple
] as const;

export type StickyNoteColor = typeof STICKY_NOTE_COLORS[number];

export const DEFAULT_STICKY_NOTE_COLOR: StickyNoteColor = STICKY_NOTE_COLORS[0];
