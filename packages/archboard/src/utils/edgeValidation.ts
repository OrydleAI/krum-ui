import type { Edge } from '@xyflow/react';
import type { WorkflowJSON, AppNode } from '../types/workflow';

/**
 * Valid handle IDs for all node types.
 * All nodes have exactly these 4 handles with fixed positions.
 */
const VALID_HANDLE_IDS = new Set(['top', 'left', 'right', 'bottom']);

/**
 * Valid handle types for source/target validation.
 */
const SOURCE_HANDLES = new Set(['right', 'bottom']);
const TARGET_HANDLES = new Set(['top', 'left']);

/**
 * Validates that an edge's handles exist on the referenced nodes.
 * 
 * @param edge - The edge to validate
 * @param nodes - All nodes in the workflow
 * @returns true if edge is valid, false otherwise
 */
function isEdgeValid(edge: Edge, nodes: AppNode[]): boolean {
  const sourceNode = nodes.find(n => n.id === edge.source);
  const targetNode = nodes.find(n => n.id === edge.target);

  // Edge must reference existing nodes
  if (!sourceNode || !targetNode) {
    console.warn(`❌ Invalid edge ${edge.id}: source or target node not found`, {
      source: edge.source,
      target: edge.target,
      sourceExists: !!sourceNode,
      targetExists: !!targetNode,
    });
    return false;
  }

  // Validate sourceHandle
  if (edge.sourceHandle && !VALID_HANDLE_IDS.has(edge.sourceHandle)) {
    console.warn(`❌ Invalid edge ${edge.id}: invalid sourceHandle "${edge.sourceHandle}"`, {
      validHandles: Array.from(VALID_HANDLE_IDS),
    });
    return false;
  }

  // Validate targetHandle
  if (edge.targetHandle && !VALID_HANDLE_IDS.has(edge.targetHandle)) {
    console.warn(`❌ Invalid edge ${edge.id}: invalid targetHandle "${edge.targetHandle}"`, {
      validHandles: Array.from(VALID_HANDLE_IDS),
    });
    return false;
  }

  // Validate handle types (sources must be right/bottom, targets must be top/left)
  if (edge.sourceHandle && !SOURCE_HANDLES.has(edge.sourceHandle)) {
    console.warn(`❌ Invalid edge ${edge.id}: sourceHandle must be "right" or "bottom"`, {
      sourceHandle: edge.sourceHandle,
    });
    return false;
  }

  if (edge.targetHandle && !TARGET_HANDLES.has(edge.targetHandle)) {
    console.warn(`❌ Invalid edge ${edge.id}: targetHandle must be "top" or "left"`, {
      targetHandle: edge.targetHandle,
    });
    return false;
  }

  return true;
}

/**
 * Sanitizes edges during workflow import by removing any edges
 * that reference invalid handles or non-existent nodes.
 * 
 * This prevents XYFlow from auto-attaching edges to fallback handles
 * during hydration, ensuring deterministic graph integrity.
 * 
 * @param edges - Array of edges to validate
 * @param nodes - Array of nodes in the workflow
 * @returns Filtered array of valid edges only
 */
export function sanitizeEdges(edges: Edge[], nodes: AppNode[]): Edge[] {
  const validEdges = edges.filter(edge => isEdgeValid(edge, nodes));
  
  const removedCount = edges.length - validEdges.length;
  if (removedCount > 0) {
    console.warn(`🧹 Removed ${removedCount} invalid edge(s) during import`, {
      totalEdges: edges.length,
      validEdges: validEdges.length,
    });
  }

  return validEdges;
}

/**
 * Validates and sanitizes a complete workflow before import.
 * Ensures all edges have valid handle references and all nodes are properly formed.
 * 
 * Note: This function is currently not used but is kept for potential future use.
 * Edge validation happens in workflowActions.ts after edges are reconstructed
 * from the ConnectionsMap format.
 * 
 * @param workflow - The workflow JSON to validate
 * @returns Sanitized workflow with only valid edges
 */
export function sanitizeWorkflow(workflow: WorkflowJSON): WorkflowJSON {
  // For now, return workflow as-is since validation happens after
  // ConnectionsMap -> Edges conversion in workflowActions.ts
  // This function can be enhanced later to validate connections directly
  return workflow;
}
