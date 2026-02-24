import { describe, expect, it } from 'vitest';
import type { Connection } from '@xyflow/react';
import { alignConnectionToDragStart } from './connectionHelpers';

describe('alignConnectionToDragStart', () => {
  it('keeps connection unchanged when drag start matches source side', () => {
    const connection: Connection = {
      source: 'node-a',
      target: 'node-b',
      sourceHandle: 'right',
      targetHandle: 'left',
    };

    const result = alignConnectionToDragStart(connection, {
      nodeId: 'node-a',
      handleId: 'right',
    });

    expect(result).toEqual(connection);
  });

  it('swaps source/target when drag start matches target side', () => {
    const connection: Connection = {
      source: 'node-a',
      target: 'node-b',
      sourceHandle: 'right',
      targetHandle: 'left',
    };

    const result = alignConnectionToDragStart(connection, {
      nodeId: 'node-b',
      handleId: 'left',
    });

    expect(result.source).toBe('node-b');
    expect(result.target).toBe('node-a');
    expect(result.sourceHandle).toBe('left-source');
    expect(result.targetHandle).toBe('right-target');
  });

  it('keeps connection unchanged when drag start is missing', () => {
    const connection: Connection = {
      source: 'node-a',
      target: 'node-b',
      sourceHandle: 'right',
      targetHandle: 'left',
    };

    const result = alignConnectionToDragStart(connection, {
      nodeId: null,
      handleId: null,
    });

    expect(result).toEqual(connection);
  });
});
