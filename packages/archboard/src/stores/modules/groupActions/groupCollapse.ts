import type { Node } from '@xyflow/react';
import { COLLAPSED_NODE_HEIGHT, COLLAPSED_NODE_WIDTH } from '../../../constants/nodeTheme';
import { GROUP_PADDING } from '../../../constants/canvas';
import type { WorkflowStateForGroups } from './types';
import { getNodeSize } from './utils';
import {
  inferEdgeTypeFromHandleIds,
  normalizeSourceHandleId,
  normalizeTargetHandleId,
} from '../../../utils/edgeHandles';

function inferEdgeAxis(
  sourceHandle?: string | null,
  targetHandle?: string | null,
  edgeType?: unknown
): 'LR' | 'TB' {
  if (edgeType === 'LR' || edgeType === 'TB') return edgeType;
  return inferEdgeTypeFromHandleIds(sourceHandle, targetHandle);
}

function getDefaultSourceHandle(edgeAxis: 'LR' | 'TB'): string {
  return edgeAxis === 'TB' ? 'bottom' : 'right';
}

function getDefaultTargetHandle(edgeAxis: 'LR' | 'TB'): string {
  return edgeAxis === 'TB' ? 'top' : 'left';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createGroupCollapseActions = (set: any, get: any) => ({
  collapseGroup: (groupId: string) =>
    set((state: WorkflowStateForGroups) => {
      const groupNode = state.nodes.find((node: Node) => node.id === groupId && node.type === 'group');
      if (!groupNode || groupNode.data?.isCollapsed) return state;

      const getDescendants = (nodeId: string): string[] => {
        const directChildren = state.nodes
          .filter((node: Node) => node.parentId === nodeId)
          .map((node: Node) => node.id);

        const allDescendants = [...directChildren];
        directChildren.forEach((childId: string) => {
          allDescendants.push(...getDescendants(childId));
        });

        return allDescendants;
      };

      const descendantIds = getDescendants(groupId);
      const descendants = state.nodes.filter((node: Node) => descendantIds.includes(node.id));

      const childPositions: Record<string, { x: number; y: number }> = {};
      descendants.forEach((node: Node) => {
        childPositions[node.id] = {
          x: node.position.x,
          y: node.position.y,
        };
      });

      const collapsedSize = {
        width: COLLAPSED_NODE_WIDTH,
        height: COLLAPSED_NODE_HEIGHT,
      };

      const internalEdges = state.edges.filter((edge: any) => {
        const sourceIsInGroup = descendantIds.includes(edge.source);
        const targetIsInGroup = descendantIds.includes(edge.target);
        return sourceIsInGroup && targetIsInGroup;
      });

      const tunnelEdges = state.edges.filter((edge: any) => {
        const sourceIsInGroup = descendantIds.includes(edge.source);
        const targetIsInGroup = descendantIds.includes(edge.target);
        return sourceIsInGroup !== targetIsInGroup;
      });

      const internalEdgeIds = new Set(internalEdges.map((edge: any) => edge.id));

      const updatedEdges = state.edges
        .map((edge: any) => {
          if (tunnelEdges.includes(edge)) {
            const sourceIsInGroup = descendantIds.includes(edge.source);
            const edgeAxis = inferEdgeAxis(
              edge.sourceHandle,
              edge.targetHandle,
              edge.data?.edgeType
            );
            return {
              ...edge,
              source: sourceIsInGroup ? groupId : edge.source,
              target: sourceIsInGroup ? edge.target : groupId,
              sourceHandle:
                normalizeSourceHandleId(edge.sourceHandle) || getDefaultSourceHandle(edgeAxis),
              targetHandle:
                normalizeTargetHandleId(edge.targetHandle) || getDefaultTargetHandle(edgeAxis),
              selectable: false,
              animated: true,
              style: {
                ...edge.style,
                strokeDasharray: '5,5',
                opacity: 0.7,
              },
              data: {
                ...edge.data,
                originalSource: edge.source,
                originalTarget: edge.target,
                originalSourceHandle: edge.sourceHandle,
                originalTargetHandle: edge.targetHandle,
                originalStyle: edge.style,
                isTunneled: true,
              },
            };
          }
          return edge;
        })
        .filter((edge: any) => !internalEdgeIds.has(edge.id));

      const updatedNodes = state.nodes
        .map((node: Node) => {
          if (node.id === groupId) {
            const currentWidth = (node.style?.width as number) || 300;
            const currentHeight = (node.style?.height as number) || 200;

            const widthReduction = currentWidth - collapsedSize.width;
            const heightReduction = currentHeight - collapsedSize.height;

            const centeredX = node.position.x + widthReduction / 2;
            const centeredY = node.position.y + heightReduction / 2;
            return {
              ...node,
              type: 'custom',
              position: { x: centeredX, y: centeredY },
              data: {
                ...node.data,
                isCollapsed: true,
                originalType: 'group',
                originalPosition: node.position,
                collapsedSize,
                expandedChildren: descendantIds,
                childPositions,
              },
              style: {
                ...node.style,
                width: collapsedSize.width,
                height: collapsedSize.height,
              },
            };
          }
          return node;
        })
        .filter((node: Node) => !descendantIds.includes(node.id));

      const newHiddenNodes = { ...state.hiddenNodes, [groupId]: descendants };
      const newHiddenEdges = { ...state.hiddenEdges, [groupId]: internalEdges };

      const newState = {
        nodes: updatedNodes,
        edges: updatedEdges,
        hiddenNodes: newHiddenNodes,
        hiddenEdges: newHiddenEdges,
        isDirty: true,
      };

      const collapsedGroup = updatedNodes.find((n: Node) => n.id === groupId);
      if (collapsedGroup?.parentId) {
        setTimeout(() => {
          const currentState = get();
          const currentCollapsedGroup = currentState.nodes.find((n: Node) => n.id === groupId);
          if (currentCollapsedGroup?.parentId) {
            get().updateParentGroupBoundaries(groupId);
          }
        }, 10);
      }

      return newState;
    }),

  expandGroup: (groupId: string) =>
    set((state: WorkflowStateForGroups) => {
      const groupNode = state.nodes.find((node: Node) => node.id === groupId && node.data?.isCollapsed === true);
      if (!groupNode) {
        return state;
      }

      const hiddenNodes = state.hiddenNodes[groupId] || [];
      const hiddenEdges = state.hiddenEdges[groupId] || [];

      const storedPositions = groupNode.data?.childPositions as Record<string, { x: number; y: number }> | undefined;
      const originalPosition = groupNode.data?.originalPosition as { x: number; y: number } | undefined;

      const childPositions = hiddenNodes
        .filter((node: Node) => node.parentId === groupId)
        .map((node: Node) => {
          const { width, height } = getNodeSize(node);
          const relativePos = storedPositions?.[node.id] || node.position;

          return {
            x: relativePos.x,
            y: relativePos.y,
            width,
            height,
          };
        });

      let groupWidth = (groupNode.style?.width as number) || 300;
      let groupHeight = (groupNode.style?.height as number) || 200;

      let groupX = originalPosition?.x ?? groupNode.position.x;
      let groupY = originalPosition?.y ?? groupNode.position.y;

      if (childPositions.length > 0) {
        const minX = Math.min(...childPositions.map((p: any) => p.x));
        const minY = Math.min(...childPositions.map((p: any) => p.y));
        const maxX = Math.max(...childPositions.map((p: any) => p.x + p.width));
        const maxY = Math.max(...childPositions.map((p: any) => p.y + p.height));

        const calculatedWidth = maxX - minX + GROUP_PADDING * 2;
        const calculatedHeight = maxY - minY + GROUP_PADDING * 2;

        groupWidth = calculatedWidth;
        groupHeight = calculatedHeight;
      }

      const updatedEdges = state.edges.map((edge: any) => {
        if (edge.data?.isTunneled) {
          return {
            ...edge,
            source: edge.data.originalSource as string,
            target: edge.data.originalTarget as string,
            sourceHandle:
              normalizeSourceHandleId(edge.data.originalSourceHandle as string) ||
              (edge.data.originalSourceHandle as string),
            targetHandle:
              normalizeTargetHandleId(edge.data.originalTargetHandle as string) ||
              (edge.data.originalTargetHandle as string),
            selectable: true,
            animated: false,
            style: edge.data.originalStyle || edge.style,
            data: {
              ...edge.data,
              originalSource: undefined,
              originalTarget: undefined,
              originalSourceHandle: undefined,
              originalTargetHandle: undefined,
              originalStyle: undefined,
              isTunneled: false,
            },
          };
        }
        return edge;
      });

      const currentEdgeIds = new Set(updatedEdges.map((edge: any) => edge.id));
      const uniqueHiddenEdges = hiddenEdges.filter((edge: any) => !currentEdgeIds.has(edge.id));
      const allEdges = [...updatedEdges, ...uniqueHiddenEdges];

      const updatedNodes = state.nodes.map((node: Node) => {
        if (node.id === groupId) {
          const originalType = (node.data?.originalType as string) || 'group';
          return {
            ...node,
            type: originalType,
            position: { x: groupX, y: groupY },
            data: {
              ...node.data,
              isCollapsed: false,
              originalType: undefined,
              originalPosition: undefined,
              collapsedSize: undefined,
              expandedChildren: undefined,
              childPositions: undefined,
            },
            style: {
              ...node.style,
              width: groupWidth,
              height: groupHeight,
            },
          };
        }
        return node;
      });

      const restoredNodes = hiddenNodes.map((hiddenNode: Node) => {
        if (storedPositions && storedPositions[hiddenNode.id]) {
          const restoredPosition = storedPositions[hiddenNode.id];
          return {
            ...hiddenNode,
            position: restoredPosition,
          };
        }
        return hiddenNode;
      });

      const allNodes = [...updatedNodes, ...restoredNodes];

      const newHiddenNodes = { ...state.hiddenNodes };
      const newHiddenEdges = { ...state.hiddenEdges };
      delete newHiddenNodes[groupId];
      delete newHiddenEdges[groupId];

      const newState = {
        nodes: allNodes,
        edges: allEdges,
        hiddenNodes: newHiddenNodes,
        hiddenEdges: newHiddenEdges,
        isDirty: true,
      };

      const expandedGroup = allNodes.find((n: Node) => n.id === groupId);
      if (expandedGroup?.parentId) {
        setTimeout(() => {
          const currentState = get();
          const currentExpandedGroup = currentState.nodes.find((n: Node) => n.id === groupId);
          if (currentExpandedGroup?.parentId) {
            get().updateParentGroupBoundaries(groupId);
            get().expandParentForChildGroup(groupId);
          }
        }, 10);
      }

      return newState;
    }),

  toggleGroupCollapse: (groupId: string) => {
    const state = get();
    const groupNode = state.nodes.find(
      (node: Node) =>
        node.id === groupId &&
        (node.type === 'group' || (node.type === 'custom' && node.data?.originalType === 'group'))
    );
    if (!groupNode) return;

    if (groupNode.data?.isCollapsed) {
      get().expandGroup(groupId);
    } else {
      get().collapseGroup(groupId);
    }
  },

  expandCollapsedNode: (nodeId: string) => {
    const state = get();
    const node = state.nodes.find((n: Node) => n.id === nodeId);

    if (!node || !node.data?.isCollapsed) {
      return;
    }

    if (node.data?.originalType === 'group') {
      get().expandGroup(nodeId);
    }
  },
});
