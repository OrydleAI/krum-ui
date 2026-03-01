import { describe, expect, it, vi } from 'vitest';
import type { LegacyWorkflowJSON } from '../../types/workflow';
import { createWorkflowActions } from './workflowActions';

function createHarness() {
  let state: any = {
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    stickyNotes: [],
    hiddenNodes: {},
    hiddenEdges: {},
    selectedNodes: [],
    selectedEdges: [],
    pendingEdgeLabelEditId: null,
  };

  const set = (updater: any) => {
    const partial = typeof updater === 'function' ? updater(state) : updater;
    state = { ...state, ...partial };
  };

  const get = () => state;
  const actions = createWorkflowActions(set, get);
  return { getState: () => state, actions };
}

describe('workflowActions reverse edge direction support', () => {
  it('preserves reverse handle directions on import/export round-trip', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const { actions, getState } = createHarness();

    const workflow: LegacyWorkflowJSON = {
      nodes: [
        { id: 'a', type: 'default', position: { x: 0, y: 0 }, data: { label: 'A' } },
        { id: 'b', type: 'default', position: { x: 200, y: 0 }, data: { label: 'B' } },
        { id: 'c', type: 'default', position: { x: 0, y: 200 }, data: { label: 'C' } },
      ],
      connections: {
        a: [
          {
            'dest-node': 'b',
            index: 0,
            sourceHandle: 'left',
            targetHandle: 'right',
          },
          {
            'dest-node': 'c',
            index: 1,
            sourceHandle: 'top',
            targetHandle: 'bottom',
          },
        ],
      },
      stickyNotes: [],
      meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
    };

    actions.importWorkflow(workflow);
    const importedEdges = getState().edges;
    expect(importedEdges).toHaveLength(2);

    const importedLR = importedEdges.find((edge: any) => edge.target === 'b');
    expect(importedLR?.sourceHandle).toBe('left-source');
    expect(importedLR?.targetHandle).toBe('right-target');

    const importedTB = importedEdges.find((edge: any) => edge.target === 'c');
    expect(importedTB?.sourceHandle).toBe('top-source');
    expect(importedTB?.targetHandle).toBe('bottom-target');

    const exported = actions.exportWorkflow();
    expect(exported.connections.a?.[0]?.sourceHandle).toBe('left');
    expect(exported.connections.a?.[0]?.targetHandle).toBe('right');
    expect(exported.connections.a?.[1]?.sourceHandle).toBe('top');
    expect(exported.connections.a?.[1]?.targetHandle).toBe('bottom');
    expect(exported.connections.a?.[0]?.type).toBeUndefined();
    expect(exported.connections.a?.[1]?.type).toBeUndefined();
  });

  it('imports legacy LR/TB bucket payloads and exports flat connections', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const { actions } = createHarness();

    const legacyWorkflow = {
      nodes: [
        { id: 'a', type: 'default', position: { x: 0, y: 0 }, data: { label: 'A' } },
        { id: 'b', type: 'default', position: { x: 200, y: 0 }, data: { label: 'B' } },
      ],
      connections: {
        a: {
          LR: [{ 'dest-node': 'b', type: 'LR', index: 0 }],
        },
      },
      stickyNotes: [],
      meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
    } as any;

    actions.importWorkflow(legacyWorkflow);
    const exported = actions.exportWorkflow();
    expect(Array.isArray(exported.connections.a)).toBe(true);
    expect(exported.connections.a?.[0]?.['dest-node']).toBe('b');
    expect(exported.connections.a?.[0]?.type).toBeUndefined();
  });
});
