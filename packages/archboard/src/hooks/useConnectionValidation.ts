import { useCallback } from 'react';
import {
  inferEdgeTypeFromHandleIds,
} from '../utils/edgeHandles';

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
 * Ensures handles are present and infers edge axis for rendering.
 */
export function useConnectionValidation() {
  /**
   * Determines the edge type (LR or TB) based on handle positions.
   */
  const getEdgeType = useCallback(
    (sourceHandle: string | null, targetHandle: string | null): EdgeDirection | null => {
      return inferEdgeTypeFromHandleIds(sourceHandle, targetHandle);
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
          errorMessage: 'Unable to determine edge type from handles',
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
