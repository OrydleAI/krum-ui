import type { Connection } from '@xyflow/react';
import { normalizeSourceHandleId, normalizeTargetHandleId } from '../../../utils/edgeHandles';

export interface ConnectStartHandle {
  nodeId: string | null;
  handleId: string | null;
}

function swapConnectionDirection(connection: Connection): Connection {
  return {
    ...connection,
    source: connection.target,
    target: connection.source,
    sourceHandle: connection.targetHandle ?? null,
    targetHandle: connection.sourceHandle ?? null,
  };
}

function normalizeConnectionHandleRoles(connection: Connection): Connection {
  return {
    ...connection,
    sourceHandle: normalizeSourceHandleId(connection.sourceHandle) ?? null,
    targetHandle: normalizeTargetHandleId(connection.targetHandle) ?? null,
  };
}

/**
 * React Flow can normalize source/target based on handle type.
 * This helper restores the edge direction to the user's actual drag start handle.
 */
export function alignConnectionToDragStart(
  connection: Connection,
  startHandle: ConnectStartHandle
): Connection {
  if (!startHandle.nodeId || !startHandle.handleId) {
    return normalizeConnectionHandleRoles(connection);
  }

  const startedOnSource =
    connection.source === startHandle.nodeId &&
    connection.sourceHandle === startHandle.handleId;

  const startedOnTarget =
    connection.target === startHandle.nodeId &&
    connection.targetHandle === startHandle.handleId;

  if (startedOnTarget && !startedOnSource) {
    return normalizeConnectionHandleRoles(swapConnectionDirection(connection));
  }

  return normalizeConnectionHandleRoles(connection);
}
