import type { Node } from '@xyflow/react';

export interface GroupActionsInterface {
  // Grouping actions
  groupSelectedNodes: () => void;
  ungroupNode: (groupId: string) => void;

  // Group collapse/expand actions
  collapseGroup: (groupId: string) => void;
  expandGroup: (groupId: string) => void;
  toggleGroupCollapse: (groupId: string) => void;
  expandCollapsedNode: (nodeId: string) => void;

  // Node attachment/detachment actions
  detachNodeFromGroup: (nodeId: string) => void;
  attachNodeToGroup: (nodeId: string, groupId: string) => void;

  // Group boundary management
  updateParentGroupBoundaries: (changedGroupId: string) => void;
  constrainChildGroupWithinParent: (childGroupId: string) => void;
  expandParentForChildGroup: (childGroupId: string) => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface WorkflowStateForGroups {
  nodes: Node[];
  edges: any[];
  selectedNodes: string[];
  selectedEdges: string[];
  hiddenNodes: Record<string, Node[]>;
  hiddenEdges: Record<string, any[]>;
  isDirty: boolean;
}
