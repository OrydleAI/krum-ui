import { useCallback } from 'react';

type EdgeDirection = 'LR' | 'TB';

interface ConnectionLike {
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

interface ValidationResult {
  isValid: boolean;
  edgeType?: EdgeDirection;
  errorMessage?: string;
}

/**
 * Hook for validating connections between nodes.
 * Ensures consistent LR/TB handle pairing and prevents invalid connections.
 */
export function useConnectionValidation() {
  /**
   * Determines the edge type (LR or TB) based on handle positions.
   */
  const getEdgeType = useCallback(
    (sourceHandle: string | null, targetHandle: string | null): EdgeDirection | null => {
      const isSourceHorizontal = sourceHandle === 'right' || sourceHandle === 'left';
      const isTargetHorizontal = targetHandle === 'left' || targetHandle === 'right';
      const isSourceVertical = sourceHandle === 'top' || sourceHandle === 'bottom';
      const isTargetVertical = targetHandle === 'top' || targetHandle === 'bottom';

      if (isSourceHorizontal && isTargetHorizontal) return 'LR';
      if (isSourceVertical && isTargetVertical) return 'TB';
      return null; // Invalid: mixing LR and TB
    },
    []
  );

  /**
   * Validates a connection between nodes.
   * Returns validation result with edge type if valid.
   */
  const validateConnection = useCallback(
    (connection: ConnectionLike): ValidationResult => {
      const { sourceHandle, targetHandle } = connection;

      // Check if handles are specified
      if (!sourceHandle || !targetHandle) {
        return {
          isValid: false,
          errorMessage: 'Connection handles not specified',
        };
      }

      // Get edge type
      const edgeType = getEdgeType(sourceHandle, targetHandle);
      if (!edgeType) {
        return {
          isValid: false,
          errorMessage: 'Cannot mix LR and TB connections',
        };
      }

      // Check valid handle pairs
      const validPairs: Record<EdgeDirection, [string, string][]> = {
        LR: [
          ['right', 'left'],
          ['left', 'right'],
        ],
        TB: [
          ['bottom', 'top'],
          ['top', 'bottom'],
        ],
      };

      const isValidPair = validPairs[edgeType].some(
        ([validSource, validTarget]) =>
          sourceHandle === validSource && targetHandle === validTarget
      );

      if (!isValidPair) {
        return {
          isValid: false,
          errorMessage: `Invalid ${edgeType} connection: ${sourceHandle} cannot connect to ${targetHandle}`,
        };
      }

      return { isValid: true, edgeType };
    },
    [getEdgeType]
  );

  return {
    getEdgeType,
    validateConnection,
  };
}
