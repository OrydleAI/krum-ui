import type { Node } from '@xyflow/react';
import { GROUP_PADDING, GROUP_TOP_CLEARANCE } from '../../../constants/canvas';
import type { WorkflowStateForGroups } from './types';
import { getAbsolutePosition, getNodeSize, sortNodesByHierarchy } from './utils';
import { useModelStore } from '../../modelStore';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createGroupLifecycleActions = (set: any, get?: any) => ({
  groupSelectedNodes: () => {
    let newGroupId: string | null = null;
    
    set((state: WorkflowStateForGroups) => {
      // Sticky notes are pure annotations — exclude them from group formation.
      // They remain where they are; only workflow nodes join the new group.
      const eligibleNodes = state.nodes.filter((node: Node) =>
        state.selectedNodes.includes(node.id) && node.type !== 'sticky-note'
      );

      if (eligibleNodes.length < 2) {
        return state;
      }

      const positions = eligibleNodes.map((node: Node) => {
        const { width, height } = getNodeSize(node);
        const absolutePos = getAbsolutePosition(node, state.nodes);

        return {
          x: absolutePos.x,
          y: absolutePos.y,
          width,
          height,
        };
      });

      const minX = Math.min(...positions.map((p: any) => p.x));
      const minY = Math.min(...positions.map((p: any) => p.y));
      const maxX = Math.max(...positions.map((p: any) => p.x + p.width));
      const maxY = Math.max(...positions.map((p: any) => p.y + p.height));

      const groupX = minX - GROUP_PADDING;
      const groupY = minY - GROUP_PADDING - GROUP_TOP_CLEARANCE;
      const groupWidth = maxX - minX + GROUP_PADDING * 2;
      const groupHeight = maxY - minY + GROUP_PADDING * 2 + GROUP_TOP_CLEARANCE;

      const groupId = `group_${Date.now()}`;
      newGroupId = groupId; // Capture for later use

      // Read the active view's scopeNodeId so new groups in scoped (app/component)
      // views get a C4 semantic parent. This is stored in data.c4ParentId and is
      // separate from `parentId` (visual ReactFlow group nesting).
      const ms = useModelStore.getState();
      const activeView = ms.views[ms.activeViewId];
      const scopeNodeId = activeView?.scopeNodeId ?? null;

      const groupNode: Node & { c4ParentId?: string } = {
        id: groupId,
        type: 'group',
        position: { x: groupX, y: groupY },
        ...(scopeNodeId ? { c4ParentId: scopeNodeId } : {}),
        data: {
          label: `Group ${state.nodes.filter((n: Node) => n.type === 'group').length + 1}`,
        },
        style: {
          width: groupWidth,
          height: groupHeight,
        },
      };

      const eligibleNodeIds = new Set(eligibleNodes.map((n: Node) => n.id));

      const isDescendantOfSelectedNode = (node: Node): boolean => {
        let currentParentId = node.parentId;
        while (currentParentId) {
          if (eligibleNodeIds.has(currentParentId)) {
            return true;
          }
          const parentNode = state.nodes.find((n: Node) => n.id === currentParentId);
          currentParentId = parentNode?.parentId;
        }
        return false;
      };

      const updatedNodes = state.nodes.map((node: Node) => {
        if (isDescendantOfSelectedNode(node)) {
          return node;
        }

        // Only re-parent eligible workflow nodes — sticky notes are excluded
        if (eligibleNodeIds.has(node.id)) {
          const absolutePos = getAbsolutePosition(node, state.nodes);

          return {
            ...node,
            parentId: groupId,
            position: {
              x: absolutePos.x - groupX,
              y: absolutePos.y - groupY,
            },
            extent: 'parent' as const,
            draggable: true,
          };
        }
        return node;
      });

      const allNodes = [groupNode, ...updatedNodes];
      const sortedNodes = sortNodesByHierarchy(allNodes);

      return {
        nodes: sortedNodes,
        selectedNodes: [groupId],
        isDirty: true,
        _lastCreatedGroupId: groupId,

      };
    });

    // CRITICAL FIX: Update boundaries after grouping
    if (newGroupId && get) {
      const model = useModelStore.getState();
      const groupedState = get();
      const groupNode = groupedState.nodes.find((node: Node) => node.id === newGroupId);

      if (groupNode) {
        model.addModelNode(
          {
            id: groupNode.id,
            type: 'group',
            data: { ...(groupNode.data || {}) },
          },
          groupNode.position
        );
        if (groupNode.style) {
          model.updateGroupStyle(groupNode.id, groupNode.style as Record<string, unknown>);
        }

        groupedState.nodes.forEach((node: Node) => {
          if (node.parentId === newGroupId) {
            model.setNodeParent(node.id, newGroupId);
            model.updateNodePosition(node.id, node.position);
          }
        });
      }

      get().updateGroupBoundary(newGroupId);
      get().syncPositionsToModel();
    }
  },

  ungroupNode: (groupId: string) => {
    const beforeState = get?.();
    const previousGroupChildren = beforeState
      ? beforeState.nodes
          .filter((node: Node) => node.parentId === groupId)
          .map((node: Node) => node.id)
      : [];

    set((state: WorkflowStateForGroups) => {
      const groupNode = state.nodes.find((node: Node) => node.id === groupId && node.type === 'group');
      if (!groupNode) return state;

      const childNodes = state.nodes.filter((node: Node) => node.parentId === groupId);
      const groupAbsolutePosition = getAbsolutePosition(groupNode, state.nodes);
      const newParentId = groupNode.parentId;

      const updatedNodes = state.nodes
        .filter((node: Node) => node.id !== groupId)
        .map((node: Node) => {
          if (node.parentId === groupId) {
            const childAbsoluteX = groupAbsolutePosition.x + node.position.x;
            const childAbsoluteY = groupAbsolutePosition.y + node.position.y;

            let newPosition = { x: childAbsoluteX, y: childAbsoluteY };

            if (newParentId) {
              const newParent = state.nodes.find((n: Node) => n.id === newParentId);
              if (newParent) {
                const newParentAbsolute = getAbsolutePosition(newParent, state.nodes);
                newPosition = {
                  x: childAbsoluteX - newParentAbsolute.x,
                  y: childAbsoluteY - newParentAbsolute.y,
                };
              }
            }

            return {
              ...node,
              parentId: newParentId,
              position: newPosition,
              extent: newParentId ? 'parent' as const : undefined,
            };
          }
          return node;
        });

      return {
        nodes: updatedNodes,
        selectedNodes: childNodes.map((node: Node) => node.id),
        isDirty: true,
      };
    });

    if (get) {
      const model = useModelStore.getState();
      const currentState = get();
      model.removeModelNode(groupId);
      previousGroupChildren.forEach((childId: string) => {
        const child = currentState.nodes.find((node: Node) => node.id === childId);
        if (!child) return;
        model.setNodeParent(childId, child.parentId || undefined);
        model.updateNodePosition(childId, child.position);
      });
      get().syncPositionsToModel();
    }
  },
});
