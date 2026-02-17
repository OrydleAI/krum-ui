import { TerminalSystemNode } from './TerminalSystemNode';
import StickyNoteNode from './StickyNoteNode';

/**
 * Node types mapping for ReactFlow.
 * Defined as a static object literal to avoid module-load execution issues.
 * Groups are handled by ReactFlow's built-in group type automatically.
 */
export const nodeTypes = {
  workflow: TerminalSystemNode,
  'terminal-system': TerminalSystemNode,
  'sticky-note': StickyNoteNode,
} as const;
