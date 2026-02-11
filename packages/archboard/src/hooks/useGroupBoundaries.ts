import { useCallback } from 'react';
import type { Node } from '@xyflow/react';
import { useWorkflowStore } from '../stores/workflowStore';
import { getNodeDimensions, getGroupDimensions } from '../utils/nodeDimensions';
import { debugLog } from '../utils/debugLog';
import { GRID_SIZE } from '../utils/grid';
import {
  BOUNDARY_THRESHOLD,
  PADDING,
  SHRINK_THRESHOLD_MULTIPLIER,
  PARENT_EXPAND_DELAY_MS,
  CHILD_GROUP_EXPAND_DELAY_MS,
} from '../constants/canvas';

interface PositionChange {
  id: string;
  position?: { x: number; y: number };
  dragging?: boolean;
}

/**
 * Hook for managing automatic group boundary expansion and shrinking.
 * Handles dynamic resizing of groups when child nodes are dragged near edges.
 */
export function useGroupBoundaries() {
  /**
   * Expands group boundaries when child nodes are dragged near or outside edges.
   */
  const expandGroupBoundariesIfNeeded = useCallback(
    (
      nodes: Node[],
      positionChanges: PositionChange[]
    ): Node[] => {
      let modifiedNodes = [...nodes];

      positionChanges.forEach((change) => {
        const movingNode = nodes.find((n) => n.id === change.id);
        if (!movingNode || !movingNode.parentId || !change.position) return;

        const parentGroup = nodes.find(
          (n) => n.id === movingNode.parentId && n.type === 'group'
        );
        if (!parentGroup) return;

        const { width: groupWidth, height: groupHeight } = getGroupDimensions(parentGroup);
        const { width: nodeWidth, height: nodeHeight } = getNodeDimensions(movingNode);

        debugLog('EXPAND', 'Node dimensions', {
          nodeId: movingNode.id,
          nodeType: movingNode.type,
          width: nodeWidth,
          height: nodeHeight,
          position: change.position,
        });

        // Calculate node boundaries
        const nodeRight = change.position.x + nodeWidth;
        const nodeBottom = change.position.y + nodeHeight;
        const nodeLeft = change.position.x;
        const nodeTop = change.position.y;

        let newWidth = groupWidth;
        let newHeight = groupHeight;
        const positionAdjustment = { x: 0, y: 0 };

        // Check right boundary
        if (nodeRight > groupWidth - BOUNDARY_THRESHOLD) {
          newWidth = Math.max(groupWidth, nodeRight + PADDING);
          newWidth = Math.ceil(newWidth / GRID_SIZE) * GRID_SIZE;
          debugLog('EXPAND', 'Expanding right boundary', {
            nodeId: movingNode.id,
            oldGroupWidth: groupWidth,
            newGroupWidth: newWidth,
          });
        }

        // Check bottom boundary
        if (nodeBottom > groupHeight - BOUNDARY_THRESHOLD) {
          newHeight = Math.max(groupHeight, nodeBottom + PADDING);
          newHeight = Math.ceil(newHeight / GRID_SIZE) * GRID_SIZE;
          debugLog('EXPAND', 'Expanding bottom boundary', {
            nodeId: movingNode.id,
            oldGroupHeight: groupHeight,
            newGroupHeight: newHeight,
          });
        }

        // Check left boundary
        if (nodeLeft < BOUNDARY_THRESHOLD) {
          const expansion = BOUNDARY_THRESHOLD - nodeLeft;
          const gridExpansion = Math.ceil(expansion / GRID_SIZE) * GRID_SIZE;
          newWidth += gridExpansion;
          positionAdjustment.x = -gridExpansion;

          // Update all child positions
          modifiedNodes = modifiedNodes.map((node) => {
            if (node.parentId === parentGroup.id) {
              return {
                ...node,
                position: {
                  x: node.position.x + gridExpansion,
                  y: node.position.y,
                },
              };
            }
            return node;
          });
        }

        // Check top boundary
        if (nodeTop < BOUNDARY_THRESHOLD) {
          const expansion = BOUNDARY_THRESHOLD - nodeTop;
          const gridExpansion = Math.ceil(expansion / GRID_SIZE) * GRID_SIZE;
          newHeight += gridExpansion;
          positionAdjustment.y = -gridExpansion;

          // Update all child positions
          modifiedNodes = modifiedNodes.map((node) => {
            if (node.parentId === parentGroup.id) {
              return {
                ...node,
                position: {
                  x: node.position.x,
                  y: node.position.y + gridExpansion,
                },
              };
            }
            return node;
          });
        }

        // Update the group if boundaries changed
        if (
          newWidth !== groupWidth ||
          newHeight !== groupHeight ||
          positionAdjustment.x !== 0 ||
          positionAdjustment.y !== 0
        ) {
          modifiedNodes = modifiedNodes.map((node) => {
            if (node.id === parentGroup.id) {
              return {
                ...node,
                position: {
                  x: node.position.x + positionAdjustment.x,
                  y: node.position.y + positionAdjustment.y,
                },
                style: {
                  ...node.style,
                  width: newWidth,
                  height: newHeight,
                },
              };
            }
            return node;
          });

          debugLog('EXPAND', 'Group boundary expanded', {
            groupId: parentGroup.id,
            oldSize: { width: groupWidth, height: groupHeight },
            newSize: { width: newWidth, height: newHeight },
            positionAdjustment,
          });

          // Trigger parent expansion if this group has a parent
          if (parentGroup.parentId) {
            setTimeout(() => {
              useWorkflowStore.getState().expandParentForChildGroup(parentGroup.id);
            }, PARENT_EXPAND_DELAY_MS);
          }

          // Also trigger parent expansion if this was a child group that expanded
          if (movingNode.type === 'group') {
            setTimeout(() => {
              useWorkflowStore.getState().expandParentForChildGroup(movingNode.id);
            }, CHILD_GROUP_EXPAND_DELAY_MS);
          }
        }
      });

      return modifiedNodes;
    },
    []
  );

  /**
   * Shrinks group boundaries when child nodes are moved away from edges.
   */
  const shrinkGroupBoundariesIfNeeded = useCallback(
    (
      nodes: Node[],
      positionChanges: PositionChange[]
    ): Node[] => {
      let modifiedNodes = [...nodes];

      // Get all unique group IDs that have children that moved
      const affectedGroupIds = new Set<string>();
      positionChanges.forEach((change) => {
        const movingNode = nodes.find((n) => n.id === change.id);
        if (movingNode?.parentId) {
          const parentGroup = nodes.find(
            (n) => n.id === movingNode.parentId && n.type === 'group'
          );
          if (parentGroup) {
            affectedGroupIds.add(parentGroup.id);
            debugLog('SHRINK', `Node ${change.id} affects group ${parentGroup.id}`);
          }
        }
      });

      // Check each affected group for potential shrinking
      affectedGroupIds.forEach((groupId) => {
        const groupNode = modifiedNodes.find((n) => n.id === groupId);
        if (!groupNode) return;

        const children = modifiedNodes.filter((n) => n.parentId === groupId);
        if (children.length === 0) return;

        // Calculate the bounding box of all children
        const childBounds = children.map((child) => {
          const { width, height } = getNodeDimensions(child);
          const absoluteX = groupNode.position.x + child.position.x;
          const absoluteY = groupNode.position.y + child.position.y;

          return {
            id: child.id,
            absoluteX,
            absoluteY,
            relativeX: child.position.x,
            relativeY: child.position.y,
            width,
            height,
          };
        });

        const minAbsoluteX = Math.min(...childBounds.map((b) => b.absoluteX));
        const minAbsoluteY = Math.min(...childBounds.map((b) => b.absoluteY));
        const maxAbsoluteX = Math.max(...childBounds.map((b) => b.absoluteX + b.width));
        const maxAbsoluteY = Math.max(...childBounds.map((b) => b.absoluteY + b.height));

        // Calculate required group size with padding
        const requiredWidth = maxAbsoluteX - minAbsoluteX + BOUNDARY_THRESHOLD * 2;
        const requiredHeight = maxAbsoluteY - minAbsoluteY + BOUNDARY_THRESHOLD * 2;

        // Snap to grid
        const gridAlignedWidth = Math.ceil(requiredWidth / GRID_SIZE) * GRID_SIZE;
        const gridAlignedHeight = Math.ceil(requiredHeight / GRID_SIZE) * GRID_SIZE;

        const { width: currentWidth, height: currentHeight } = getGroupDimensions(groupNode);

        debugLog('SHRINK', 'Size comparison', {
          groupId,
          currentSize: { width: currentWidth, height: currentHeight },
          requiredSize: { width: requiredWidth, height: requiredHeight },
          gridAlignedSize: { width: gridAlignedWidth, height: gridAlignedHeight },
        });

        // Only shrink if the new size is significantly smaller
        const shrinkThreshold = GRID_SIZE * SHRINK_THRESHOLD_MULTIPLIER;
        const shouldShrinkWidth =
          gridAlignedWidth < currentWidth - shrinkThreshold &&
          gridAlignedWidth >= requiredWidth;
        const shouldShrinkHeight =
          gridAlignedHeight < currentHeight - shrinkThreshold &&
          gridAlignedHeight >= requiredHeight;

        debugLog('SHRINK', 'Should shrink?', {
          width: shouldShrinkWidth,
          height: shouldShrinkHeight,
        });

        if (shouldShrinkWidth || shouldShrinkHeight) {
          const finalWidth = shouldShrinkWidth
            ? Math.max(gridAlignedWidth, requiredWidth)
            : currentWidth;
          const finalHeight = shouldShrinkHeight
            ? Math.max(gridAlignedHeight, requiredHeight)
            : currentHeight;

          // Calculate optimal group position
          const newGroupX = minAbsoluteX - BOUNDARY_THRESHOLD;
          const newGroupY = minAbsoluteY - BOUNDARY_THRESHOLD;

          // Snap group position to grid
          const gridAlignedGroupX = Math.floor(newGroupX / GRID_SIZE) * GRID_SIZE;
          const gridAlignedGroupY = Math.floor(newGroupY / GRID_SIZE) * GRID_SIZE;

          modifiedNodes = modifiedNodes.map((node) => {
            if (node.id === groupId) {
              return {
                ...node,
                position: {
                  x: gridAlignedGroupX,
                  y: gridAlignedGroupY,
                },
                style: {
                  ...node.style,
                  width: finalWidth,
                  height: finalHeight,
                },
              };
            } else if (node.parentId === groupId) {
              // Recalculate child positions
              const childBound = childBounds.find((b) => b.id === node.id);
              if (childBound) {
                return {
                  ...node,
                  position: {
                    x: childBound.absoluteX - gridAlignedGroupX,
                    y: childBound.absoluteY - gridAlignedGroupY,
                  },
                };
              }
            }
            return node;
          });

          debugLog('SHRINK', 'Group boundary shrunk', {
            groupId,
            oldSize: { width: currentWidth, height: currentHeight },
            newSize: { width: finalWidth, height: finalHeight },
            oldPosition: groupNode.position,
            newPosition: { x: gridAlignedGroupX, y: gridAlignedGroupY },
          });
        }
      });

      return modifiedNodes;
    },
    []
  );

  return {
    expandGroupBoundariesIfNeeded,
    shrinkGroupBoundariesIfNeeded,
  };
}
