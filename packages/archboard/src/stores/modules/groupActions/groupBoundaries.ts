import type { Node } from '@xyflow/react';
import { GRID_SIZE } from '../../../utils/grid';
import { GROUP_PADDING } from '../../../constants/canvas';
import type { WorkflowStateForGroups } from './types';
import { getNodeSize } from './utils';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createGroupBoundaryActions = (set: any) => ({
  // NEW: Update the group itself (not its ancestors)
  updateGroupBoundary: (groupId: string) =>
    set((state: WorkflowStateForGroups) => {
      const MIN_PADDING = GROUP_PADDING;
      const SHRINK_THRESHOLD = GRID_SIZE;

      const group = state.nodes.find((n: Node) => n.id === groupId && n.type === 'group');
      if (!group) return state;

      const childNodes = state.nodes.filter((n: Node) => n.parentId === groupId && n.type !== 'sticky-note');
      if (childNodes.length === 0) return state;

      const childBounds = childNodes.map((node: Node) => {
        const { width, height } = getNodeSize(node);

        return {
          right: node.position.x + width,
          bottom: node.position.y + height,
        };
      });

      const maxRelX = Math.max(...childBounds.map((b) => b.right));
      const maxRelY = Math.max(...childBounds.map((b) => b.bottom));

      const currentWidth = (group.style?.width as number) || 300;
      const currentHeight = (group.style?.height as number) || 200;

      const requiredWidth = maxRelX + MIN_PADDING;
      const requiredHeight = maxRelY + MIN_PADDING;

      let newWidth = currentWidth;
      let newHeight = currentHeight;

      if (requiredWidth > currentWidth) {
        newWidth = requiredWidth;
      }

      if (requiredHeight > currentHeight) {
        newHeight = requiredHeight;
      }

      const didExpand = newWidth > currentWidth || newHeight > currentHeight;

      if (!didExpand) {
        const excessWidth = currentWidth - requiredWidth;
        if (excessWidth > SHRINK_THRESHOLD) {
          newWidth = requiredWidth;
        }

        const excessHeight = currentHeight - requiredHeight;
        if (excessHeight > SHRINK_THRESHOLD) {
          newHeight = requiredHeight;
        }
      }

      const gridAlignedWidth = Math.ceil(Math.max(newWidth, 150) / GRID_SIZE) * GRID_SIZE;
      const gridAlignedHeight = Math.ceil(Math.max(newHeight, 100) / GRID_SIZE) * GRID_SIZE;

      const hasChanges =
        gridAlignedWidth !== currentWidth ||
        gridAlignedHeight !== currentHeight;

      if (!hasChanges) return state;

      const updatedNodes = state.nodes.map((node: Node) => {
        if (node.id === groupId) {
          return {
            ...node,
            style: {
              ...node.style,
              width: gridAlignedWidth,
              height: gridAlignedHeight,
            },
          };
        }
        return node;
      });

      return { ...state, nodes: updatedNodes, isDirty: true };
    }),

  // EXISTING: Update parent groups (for nested groups)
  updateParentGroupBoundaries: (changedGroupId: string) =>
    set((state: WorkflowStateForGroups) => {
      const MIN_PADDING = GROUP_PADDING;
      const SHRINK_THRESHOLD = GRID_SIZE;

      const ancestorChain: string[] = [];
      let currentNodeId = changedGroupId;

      while (currentNodeId) {
        const node = state.nodes.find((n: Node) => n.id === currentNodeId);
        if (!node?.parentId) break;

        const parent = state.nodes.find((n: Node) => n.id === node.parentId && n.type === 'group');
        if (!parent) break;

        ancestorChain.push(parent.id);
        currentNodeId = parent.id;
      }

      if (ancestorChain.length === 0) return state;

      let updatedNodes = [...state.nodes];

      for (const parentGroupId of ancestorChain) {
        const parentGroup = updatedNodes.find((n: Node) => n.id === parentGroupId);
        if (!parentGroup) continue;

        const childNodes = updatedNodes.filter((n: Node) => n.parentId === parentGroupId && n.type !== 'sticky-note');
        if (childNodes.length === 0) continue;

        const childBounds = childNodes.map((node: Node) => {
          const { width, height } = getNodeSize(node);

          return {
            right: node.position.x + width,
            bottom: node.position.y + height,
          };
        });

        const maxRelX = Math.max(...childBounds.map((b) => b.right));
        const maxRelY = Math.max(...childBounds.map((b) => b.bottom));

        const currentWidth = (parentGroup.style?.width as number) || 300;
        const currentHeight = (parentGroup.style?.height as number) || 200;

        const requiredWidth = maxRelX + MIN_PADDING;
        const requiredHeight = maxRelY + MIN_PADDING;

        let newWidth = currentWidth;
        let newHeight = currentHeight;

        if (requiredWidth > currentWidth) {
          newWidth = requiredWidth;
        }

        if (requiredHeight > currentHeight) {
          newHeight = requiredHeight;
        }

        const didExpand = newWidth > currentWidth || newHeight > currentHeight;

        if (!didExpand) {
          const excessWidth = currentWidth - requiredWidth;
          if (excessWidth > SHRINK_THRESHOLD) {
            newWidth = requiredWidth;
          }

          const excessHeight = currentHeight - requiredHeight;
          if (excessHeight > SHRINK_THRESHOLD) {
            newHeight = requiredHeight;
          }
        }

        const gridAlignedWidth = Math.ceil(Math.max(newWidth, 150) / GRID_SIZE) * GRID_SIZE;
        const gridAlignedHeight = Math.ceil(Math.max(newHeight, 100) / GRID_SIZE) * GRID_SIZE;

        const hasChanges =
          gridAlignedWidth !== currentWidth ||
          gridAlignedHeight !== currentHeight;

        if (hasChanges) {
          updatedNodes = updatedNodes.map((node: Node) => {
            if (node.id === parentGroupId) {
              return {
                ...node,
                style: {
                  ...node.style,
                  width: gridAlignedWidth,
                  height: gridAlignedHeight,
                },
              };
            }
            return node;
          });
        }
      }

      const hasChanges = updatedNodes.some((n, i) => n !== state.nodes[i]);
      if (!hasChanges) return state;

      return { ...state, nodes: updatedNodes, isDirty: true };
    }),

  expandParentForChildGroup: (childGroupId: string) =>
    set((state: WorkflowStateForGroups) => {
      const BOUNDARY_PADDING = GRID_SIZE;

      const expansionChain: Array<{ childId: string; parentId: string }> = [];
      let currentNodeId = childGroupId;

      while (currentNodeId) {
        const node = state.nodes.find((n: Node) => n.id === currentNodeId);
        if (!node?.parentId) break;

        const parent = state.nodes.find((n: Node) => n.id === node.parentId && n.type === 'group');
        if (!parent) break;

        expansionChain.push({ childId: currentNodeId, parentId: parent.id });
        currentNodeId = parent.id;
      }

      if (expansionChain.length === 0) return state;

      let updatedNodes = [...state.nodes];
      let anyChanges = false;

      for (const { childId, parentId } of expansionChain) {
        const childGroup = updatedNodes.find((n: Node) => n.id === childId && n.type === 'group');
        const parentGroup = updatedNodes.find((n: Node) => n.id === parentId);

        if (!childGroup || !parentGroup) continue;

        const parentSize = getNodeSize(parentGroup);
        const childSize = getNodeSize(childGroup);

        let newParentWidth = parentSize.width;
        let newParentHeight = parentSize.height;
        let needsExpansion = false;

        const childRight = childGroup.position.x + childSize.width;
        const childBottom = childGroup.position.y + childSize.height;

        if (childRight + BOUNDARY_PADDING > parentSize.width) {
          newParentWidth = childRight + BOUNDARY_PADDING;
          needsExpansion = true;
        }

        if (childBottom + BOUNDARY_PADDING > parentSize.height) {
          newParentHeight = childBottom + BOUNDARY_PADDING;
          needsExpansion = true;
        }

        if (needsExpansion) {
          anyChanges = true;

          const gridAlignedWidth = Math.ceil(newParentWidth / GRID_SIZE) * GRID_SIZE;
          const gridAlignedHeight = Math.ceil(newParentHeight / GRID_SIZE) * GRID_SIZE;

          updatedNodes = updatedNodes.map((node: Node) => {
            if (node.id === parentId) {
              return {
                ...node,
                style: {
                  ...node.style,
                  width: gridAlignedWidth,
                  height: gridAlignedHeight,
                },
              };
            }

            return node;
          });
        }
      }

      if (!anyChanges) return state;

      return { ...state, nodes: updatedNodes, isDirty: true };
    }),

  constrainChildGroupWithinParent: (childGroupId: string) =>
    set((state: WorkflowStateForGroups) => {
      const BOUNDARY_PADDING = GRID_SIZE;

      const childGroup = state.nodes.find((n: Node) => n.id === childGroupId && n.type === 'group');
      if (!childGroup || !childGroup.parentId) return state;

      const parentGroup = state.nodes.find((n: Node) => n.id === childGroup.parentId && n.type === 'group');
      if (!parentGroup) return state;

      const parentSize = getNodeSize(parentGroup);
      const childSize = getNodeSize(childGroup);

      const maxAllowedWidth = parentSize.width - BOUNDARY_PADDING * 2;
      const maxAllowedHeight = parentSize.height - BOUNDARY_PADDING * 2;

      const childRight = childGroup.position.x + childSize.width;
      const childBottom = childGroup.position.y + childSize.height;
      const parentRight = parentSize.width - BOUNDARY_PADDING;
      const parentBottom = parentSize.height - BOUNDARY_PADDING;

      let newWidth = childSize.width;
      let newHeight = childSize.height;
      let newX = childGroup.position.x;
      let newY = childGroup.position.y;
      let needsUpdate = false;

      if (childSize.width > maxAllowedWidth) {
        newWidth = maxAllowedWidth;
        needsUpdate = true;
      }

      if (childSize.height > maxAllowedHeight) {
        newHeight = maxAllowedHeight;
        needsUpdate = true;
      }

      if (childRight > parentRight) {
        newX = parentRight - newWidth;
        needsUpdate = true;
      }

      if (childBottom > parentBottom) {
        newY = parentBottom - newHeight;
        needsUpdate = true;
      }

      if (newX < BOUNDARY_PADDING) {
        newX = BOUNDARY_PADDING;
        needsUpdate = true;
      }
      if (newY < BOUNDARY_PADDING) {
        newY = BOUNDARY_PADDING;
        needsUpdate = true;
      }

      if (needsUpdate) {
        const updatedNodes = state.nodes.map((node: Node) => {
          if (node.id === childGroupId) {
            return {
              ...node,
              position: { x: newX, y: newY },
              style: {
                ...node.style,
                width: newWidth,
                height: newHeight,
              },
            };
          }
          return node;
        });

        return { ...state, nodes: updatedNodes, isDirty: true };
      }

      return state;
    }),
});