export type EdgeDirection = 'LR' | 'TB';
export type HandleSide = 'top' | 'right' | 'bottom' | 'left';

const SOURCE_HANDLE_BY_SIDE: Record<HandleSide, string> = {
  top: 'top-source',
  right: 'right',
  bottom: 'bottom',
  left: 'left-source',
};

const TARGET_HANDLE_BY_SIDE: Record<HandleSide, string> = {
  top: 'top',
  right: 'right-target',
  bottom: 'bottom-target',
  left: 'left',
};

export const KNOWN_HANDLE_IDS = new Set<string>([
  'top',
  'right',
  'bottom',
  'left',
  'top-source',
  'right-target',
  'bottom-target',
  'left-source',
]);

export function getHandleSide(handleId?: string | null): HandleSide | null {
  if (!handleId) return null;
  if (handleId.startsWith('top')) return 'top';
  if (handleId.startsWith('right')) return 'right';
  if (handleId.startsWith('bottom')) return 'bottom';
  if (handleId.startsWith('left')) return 'left';
  return null;
}

export function normalizeSourceHandleId(handleId?: string | null): string | undefined {
  const side = getHandleSide(handleId);
  if (!side) return undefined;
  return SOURCE_HANDLE_BY_SIDE[side];
}

export function normalizeTargetHandleId(handleId?: string | null): string | undefined {
  const side = getHandleSide(handleId);
  if (!side) return undefined;
  return TARGET_HANDLE_BY_SIDE[side];
}

export function toConnectionMapHandleId(handleId?: string | null): string | undefined {
  const side = getHandleSide(handleId);
  if (!side) return undefined;
  return side;
}

export function inferEdgeTypeFromHandleIds(
  sourceHandle?: string | null,
  targetHandle?: string | null
): EdgeDirection {
  const sourceSide = getHandleSide(sourceHandle);
  const targetSide = getHandleSide(targetHandle);

  const sourceIsVertical = sourceSide === 'top' || sourceSide === 'bottom';
  const targetIsVertical = targetSide === 'top' || targetSide === 'bottom';
  const sourceIsHorizontal = sourceSide === 'left' || sourceSide === 'right';
  const targetIsHorizontal = targetSide === 'left' || targetSide === 'right';

  if (
    (sourceIsVertical && targetIsVertical) ||
    (sourceIsVertical && !targetSide) ||
    (!sourceSide && targetIsVertical)
  ) {
    return 'TB';
  }

  if (
    (sourceIsHorizontal && targetIsHorizontal) ||
    (sourceIsHorizontal && !targetSide) ||
    (!sourceSide && targetIsHorizontal)
  ) {
    return 'LR';
  }

  return 'LR';
}

export function areHandlesOnSameAxis(
  sourceHandle?: string | null,
  targetHandle?: string | null
): boolean {
  const sourceSide = getHandleSide(sourceHandle);
  const targetSide = getHandleSide(targetHandle);
  if (!sourceSide || !targetSide) return false;

  const sourceVertical = sourceSide === 'top' || sourceSide === 'bottom';
  const targetVertical = targetSide === 'top' || targetSide === 'bottom';
  const sourceHorizontal = sourceSide === 'left' || sourceSide === 'right';
  const targetHorizontal = targetSide === 'left' || targetSide === 'right';

  return (sourceVertical && targetVertical) || (sourceHorizontal && targetHorizontal);
}

export function areHandlesValidPair(
  sourceHandle?: string | null,
  targetHandle?: string | null
): boolean {
  const sourceSide = getHandleSide(sourceHandle);
  const targetSide = getHandleSide(targetHandle);
  if (!sourceSide || !targetSide) return false;

  const sourceIsHorizontal = sourceSide === 'left' || sourceSide === 'right';
  const targetIsHorizontal = targetSide === 'left' || targetSide === 'right';

  // Horizontal lanes allow both opposite-side and same-side linking.
  if (sourceIsHorizontal && targetIsHorizontal) {
    return true;
  }

  // Vertical lanes remain directional opposites only.
  return (
    (sourceSide === 'top' && targetSide === 'bottom') ||
    (sourceSide === 'bottom' && targetSide === 'top')
  );
}
