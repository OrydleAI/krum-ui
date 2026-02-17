/**
 * Node styling and layout constants
 * Centralized configuration for consistent node appearance across the application
 */

// Default dimensions
export const NODE_DEFAULTS = {
  MIN_WIDTH: 200,
  MAX_WIDTH: 600,
  DEFAULT_WIDTH: 320,
  MIN_HEIGHT: 120,
  MAX_HEIGHT: 480,
  DEFAULT_HEIGHT: 160,
} as const;

// Legacy exports for backward compatibility
export const NODE_MIN_WIDTH = 200; // px
export const NODE_MIN_HEIGHT = 80; // px
export const NODE_MAX_WIDTH = 400; // px
export const COLLAPSED_NODE_WIDTH = 200; // px
export const COLLAPSED_NODE_HEIGHT = 80; // px
export const HANDLE_SIZE = 12; // px (w-3 h-3)
export const NODE_PADDING_X = 16; // px
export const NODE_PADDING_Y = 8; // px

// Color palette for terminal nodes
export const TERMINAL_COLORS = {
  // Background colors
  bg: {
    primary: 'bg-slate-950/80',
    hover: 'hover:bg-slate-900/90',
    selected: 'selected:bg-slate-900/95',
  },
  // Border colors
  border: {
    default: 'border-slate-700/50',
    hover: 'hover:border-slate-600/60',
    selected: 'border-cyan-400/60',
  },
  // Ring/glow effects
  ring: {
    selected: 'ring-2 ring-cyan-400/30 shadow-cyan-500/20',
  },
  // Text colors
  text: {
    primary: 'text-slate-100',
    secondary: 'text-slate-500',
    header: 'text-cyan-300',
    headerIcon: 'text-cyan-400',
    footer: 'text-slate-500',
    footerIcon: 'text-fuchsia-500/80',
    title: 'text-slate-50',
  },
  // Handle colors
  handle: {
    border: 'border-cyan-300/40',
    bg: 'bg-cyan-500/50',
  },
} as const;

// Typography settings
export const TYPOGRAPHY = {
  header: {
    size: 'text-sm',
    weight: 'font-semibold',
  },
  title: {
    size: 'text-2xl',
    weight: 'font-bold',
  },
  subtitle: {
    size: 'text-xs',
    weight: 'font-medium',
  },
} as const;

// Spacing constants
export const SPACING = {
  padding: {
    x: 'px-4',
    y: 'py-3',
  },
  gap: 'gap-2',
  borderRadius: 'rounded-lg',
} as const;

// Animation and transition settings
export const ANIMATIONS = {
  default: 'transition-all duration-150',
  hover: 'hover:opacity-100',
  opacity: 'opacity-95',
} as const;

// Icon sizes
export const ICON_SIZES = {
  header: 'h-4 w-4',
  footer: 'h-2.5 w-2.5',
  resize: 'h-full w-full',
} as const;
