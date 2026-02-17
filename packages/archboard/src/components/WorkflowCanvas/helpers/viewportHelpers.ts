/**
 * Viewport and position helper functions
 * Pure functions for coordinate transformations
 */
import type { ReactFlowInstance } from '@xyflow/react';
import type { AppEdge, AppNode } from '../../../types/workflow';
import type { Position } from './types';
import { snapToGrid } from '../../../utils/grid';

/**
 * Convert screen position to snapped canvas position
 * @param screenX - Screen X coordinate
 * @param screenY - Screen Y coordinate
 * @param reactFlowInstance - React Flow instance
 * @returns Snapped canvas position or null if instance not available
 */
export function getSnappedCanvasPosition(
  screenX: number,
  screenY: number,
  reactFlowInstance: ReactFlowInstance<AppNode, AppEdge> | null
): Position | null {
  if (!reactFlowInstance) return null;
  
  const canvasPosition = reactFlowInstance.screenToFlowPosition({
    x: screenX,
    y: screenY
  });
  
  return snapToGrid(canvasPosition);
}

/**
 * Get center of viewport in canvas coordinates
 * @param wrapperRect - Bounding rect of the wrapper element
 * @param reactFlowInstance - React Flow instance
 * @returns Snapped center position or null if instance not available
 */
export function getViewportCenter(
  wrapperRect: DOMRect,
  reactFlowInstance: ReactFlowInstance<AppNode, AppEdge> | null
): Position | null {
  if (!reactFlowInstance) return null;
  
  const centerX = wrapperRect.left + wrapperRect.width / 2;
  const centerY = wrapperRect.top + wrapperRect.height / 2;
  
  return getSnappedCanvasPosition(centerX, centerY, reactFlowInstance);
}
