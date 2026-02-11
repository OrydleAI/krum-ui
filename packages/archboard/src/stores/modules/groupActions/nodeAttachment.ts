import type { Node } from '@xyflow/react';
import type { WorkflowStateForGroups } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createNodeAttachmentActions = (set: any, get?: any) => ({
  detachNodeFromGroup: (nodeId: string) =>
    set((state: WorkflowStateForGroups) => {
      const node = state.nodes.find((n: Node) => n.id === nodeId);
      if (!node || !node.parentId) return state;

      const parentGroup = state.nodes.find((n: Node) => n.id === node.parentId && n.type === 'group');
      if (!parentGroup) return state;

      const absoluteX = parentGroup.position.x + node.position.x;
      const absoluteY = parentGroup.position.y + node.position.y;

      const updatedNodes = state.nodes.map((n: Node) => {
        if (n.id === nodeId) {
          return {
            ...n,
            parentId: undefined,
            position: {
              x: absoluteX,
              y: absoluteY,
            },
            extent: undefined,
          };
        }
        return n;
      });

      return {
        nodes: updatedNodes,
        isDirty: true,
      };
    }),

  attachNodeToGroup: (nodeId: string, groupId: string) => {
    set((state: WorkflowStateForGroups) => {
      const node = state.nodes.find((n: Node) => n.id === nodeId);
      const group = state.nodes.find((n: Node) => n.id === groupId && n.type === 'group');

      if (!node || !group || node.parentId === groupId) return state;

      const relativeX = node.position.x - group.position.x;
      const relativeY = node.position.y - group.position.y;

      const updatedNodes = state.nodes.map((n: Node) => {
        if (n.id === nodeId) {
          return {
            ...n,
            parentId: groupId,
            position: {
              x: relativeX,
              y: relativeY,
            },
            extent: 'parent' as const,
            draggable: true,
          };
        }
        return n;
      });

      return {
        nodes: updatedNodes,
        isDirty: true,
      };
    });

    // CRITICAL FIX: Update boundaries after attaching
    if (get) {
      get().updateGroupBoundary(groupId);
    }
  },
});