import type { Node } from '@xyflow/react';
import type { WorkflowStateForGroups } from './types';
import { getAbsolutePosition } from './utils';
import { useModelStore } from '../../modelStore';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createNodeAttachmentActions = (set: any, get?: any) => ({
  detachNodeFromGroup: (nodeId: string) => {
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
    });

    if (get) {
      const currentState = get();
      const detachedNode = currentState.nodes.find((node: Node) => node.id === nodeId);
      if (detachedNode) {
        const model = useModelStore.getState();
        model.setNodeParent(nodeId, undefined);
        model.updateNodePosition(nodeId, detachedNode.position);
      }
      get().syncPositionsToModel();
    }
  },

  attachNodeToGroup: (nodeId: string, groupId: string) => {
    set((state: WorkflowStateForGroups) => {
      const node = state.nodes.find((n: Node) => n.id === nodeId);
      const group = state.nodes.find((n: Node) => n.id === groupId && n.type === 'group');

      if (!node || !group || node.parentId === groupId) return state;

      // Sticky notes are pure annotations — they must never be attached to groups
      if (node.type === 'sticky-note') {
        console.warn(`attachNodeToGroup: refused — sticky notes cannot be attached to groups (nodeId="${nodeId}")`);
        return state;
      }

      // CYCLE PREVENTION: walk groupId's ancestor chain — if we encounter nodeId,
      // attaching nodeId→groupId would create a parentId cycle (A.parent=B, B.parent=A).
      // This is the root cause of the "too much recursion" error.
      const wouldCycle = (() => {
        const visited = new Set<string>();
        let cur: string | undefined = groupId;
        while (cur) {
          if (cur === nodeId) return true;  // nodeId is an ancestor of groupId
          if (visited.has(cur)) return true; // existing cycle in data
          visited.add(cur);
          cur = state.nodes.find((n: Node) => n.id === cur)?.parentId;
        }
        return false;
      })();
      if (wouldCycle) {
        console.error(`🚨 attachNodeToGroup: refused — attaching "${nodeId}" to "${groupId}" would create a parentId cycle`);
        return state;
      }

      // Use absolute positions for both node and group — group.position can be relative
      // when the group is nested, which would produce wrong relative coords if used directly.
      const nodeAbsPos  = getAbsolutePosition(node,  state.nodes);
      const groupAbsPos = getAbsolutePosition(group, state.nodes);
      const relativeX = nodeAbsPos.x - groupAbsPos.x;
      const relativeY = nodeAbsPos.y - groupAbsPos.y;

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
      const currentState = get();
      const attachedNode = currentState.nodes.find((node: Node) => node.id === nodeId);
      if (attachedNode) {
        const model = useModelStore.getState();
        model.setNodeParent(nodeId, groupId);
        model.updateNodePosition(nodeId, attachedNode.position);
      }
      get().updateGroupBoundary(groupId);
      get().syncPositionsToModel();
    }
  },
});