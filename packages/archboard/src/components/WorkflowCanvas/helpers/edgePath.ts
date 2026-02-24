import { getBezierPath, Position } from '@xyflow/react';

type Point = { x: number; y: number };

export interface RoundedStubPathArgs {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition: Position;
  targetPosition: Position;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function directionFromPosition(position: Position): Point {
  switch (position) {
    case Position.Top:
      return { x: 0, y: -1 };
    case Position.Bottom:
      return { x: 0, y: 1 };
    case Position.Left:
      return { x: -1, y: 0 };
    case Position.Right:
    default:
      return { x: 1, y: 0 };
  }
}

function cubicPointAt(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const oneMinusT = 1 - t;
  const oneMinusTSquared = oneMinusT * oneMinusT;
  const oneMinusTCubed = oneMinusTSquared * oneMinusT;
  const tSquared = t * t;
  const tCubed = tSquared * t;

  return {
    x:
      oneMinusTCubed * p0.x +
      3 * oneMinusTSquared * t * p1.x +
      3 * oneMinusT * tSquared * p2.x +
      tCubed * p3.x,
    y:
      oneMinusTCubed * p0.y +
      3 * oneMinusTSquared * t * p1.y +
      3 * oneMinusT * tSquared * p2.y +
      tCubed * p3.y,
  };
}

export function getRoundedStubPath(args: RoundedStubPathArgs): [string, number, number] {
  const {
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  } = args;
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const distance = Math.hypot(dx, dy);

  if (distance < 24) {
    const [fallbackPath, fallbackLabelX, fallbackLabelY] = getBezierPath(args);
    return [fallbackPath, fallbackLabelX, fallbackLabelY];
  }

  const sourceDir = directionFromPosition(sourcePosition);
  const targetDir = directionFromPosition(targetPosition);

  const stub = clamp(distance * 0.11, 10, 34);
  const bend = clamp(distance * 0.3, 36, 140);

  const sourceStub = { x: sourceX + sourceDir.x * stub, y: sourceY + sourceDir.y * stub };
  const targetStub = { x: targetX + targetDir.x * stub, y: targetY + targetDir.y * stub };

  // Control points keep tangents aligned with handle directions for a smooth turn.
  const c1 = { x: sourceStub.x + sourceDir.x * bend, y: sourceStub.y + sourceDir.y * bend };
  const c2 = { x: targetStub.x + targetDir.x * bend, y: targetStub.y + targetDir.y * bend };

  const path =
    `M ${sourceX},${sourceY}` +
    ` L ${sourceStub.x},${sourceStub.y}` +
    ` C ${c1.x},${c1.y} ${c2.x},${c2.y} ${targetStub.x},${targetStub.y}` +
    ` L ${targetX},${targetY}`;

  // Place labels on the actual curved segment (not just between stubs).
  // This keeps label/button alignment stable for same-side edges like right->right.
  const labelPoint = cubicPointAt(sourceStub, c1, c2, targetStub, 0.5);
  const labelX = labelPoint.x;
  const labelY = labelPoint.y;

  return [path, labelX, labelY];
}
