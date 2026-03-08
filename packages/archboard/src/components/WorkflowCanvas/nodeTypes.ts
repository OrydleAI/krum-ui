import { TerminalSystemNode } from './TerminalSystemNode';
import StickyNoteNode from './StickyNoteNode';
import WorkflowNode from './WorkflowNode';
import { CollapsedGroupNode } from './CollapsedGroupNode';

/**
 * Node types mapping for ReactFlow.
 * Defined as a static object literal to avoid module-load execution issues.
 * 'group' is registered with WorkflowNode so the label is rendered at top-left.
 * 'collapsed-group' is registered with CollapsedGroupNode for compact collapsed group cards.
 */
export const nodeTypes = {
  workflow: TerminalSystemNode,
  'terminal-system': TerminalSystemNode,
  'sticky-note': StickyNoteNode,
  group: WorkflowNode,
  'collapsed-group': CollapsedGroupNode,
} as const;
