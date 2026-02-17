/**
 * Edge types mapping for ReactFlow.
 * Defined outside component to maintain stable reference.
 */
import WorkflowEdge from './WorkflowEdge';

/**
 * Edge types mapping for ReactFlow.
 * Using the default edge type mapped to WorkflowEdge.
 * Handlers are passed via EdgeContext to avoid recreating edge components.
 */
export const edgeTypes = {
  default: WorkflowEdge,
  LR: WorkflowEdge,
  TB: WorkflowEdge,
} as const;
