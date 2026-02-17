/**
 * Grid snapping utilities
 */

export const GRID_SIZE = 12.5;

export interface Position {
  x: number;
  y: number;
}

/**
 * Snaps a position to the grid
 */
export function snapToGrid(position: Position): Position {
  return {
    x: Math.round(position.x / GRID_SIZE) * GRID_SIZE,
    y: Math.round(position.y / GRID_SIZE) * GRID_SIZE,
  };
}

/**
 * Snaps a single coordinate to the grid
 */
export function snapValueToGrid(value: number): number {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}
