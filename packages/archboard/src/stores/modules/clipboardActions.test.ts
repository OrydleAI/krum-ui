import { describe, expect, it } from 'vitest';
import { createClipboardActions } from './clipboardActions';

function createHarness() {
  let state: any = {
    nodes: [],
    edges: [],
    stickyNotes: [],
    selectedNodes: [],
    selectedEdges: [],
    selectedStickyNotes: [],
    clipboard: null,
    isDirty: false,
  };

  const set = (updater: any) => {
    const partial = typeof updater === 'function' ? updater(state) : updater;
    state = { ...state, ...partial };
  };

  const get = () => ({
    ...state,
    addNode: (node: any) => { state = { ...state, nodes: [...state.nodes, node] }; },
    addEdge: (edge: any) => { state = { ...state, edges: [...state.edges, edge] }; },
    addStickyNote: (note: any) => { state = { ...state, stickyNotes: [...state.stickyNotes, note] }; },
  });
  const actions = createClipboardActions(set, get);
  return {
    actions,
    getState: () => state,
    setState: (nextState: Partial<typeof state>) => {
      state = { ...state, ...nextState };
    },
  };
}

describe('clipboardActions reverse edge direction support', () => {
  it('copies reverse-direction edges into connections map', () => {
    const { actions, setState, getState } = createHarness();

    setState({
      nodes: [
        { id: 'a', type: 'default', position: { x: 0, y: 0 }, data: { label: 'A' } },
        { id: 'b', type: 'default', position: { x: 200, y: 0 }, data: { label: 'B' } },
        { id: 'c', type: 'default', position: { x: 0, y: 200 }, data: { label: 'C' } },
      ],
      edges: [
        {
          id: 'e-lr',
          source: 'a',
          target: 'b',
          sourceHandle: 'left',
          targetHandle: 'right',
          data: { edgeType: 'LR' },
        },
        {
          id: 'e-tb',
          source: 'a',
          target: 'c',
          sourceHandle: 'top',
          targetHandle: 'bottom',
          data: { edgeType: 'TB' },
        },
      ],
      selectedNodes: ['a', 'b', 'c'],
    });

    actions.copy();
    const connections = getState().clipboard?.connections;
    expect(connections?.a).toHaveLength(2);
    expect(connections?.a?.[0]?.sourceHandle).toBe('left');
    expect(connections?.a?.[0]?.targetHandle).toBe('right');
    expect(connections?.a?.[1]?.sourceHandle).toBe('top');
    expect(connections?.a?.[1]?.targetHandle).toBe('bottom');
    expect(connections?.a?.[0]?.type).toBeUndefined();
    expect(connections?.a?.[1]?.type).toBeUndefined();
  });

  it('pastes reverse-direction edges with original handles', () => {
    const { actions, setState, getState } = createHarness();

    setState({
      nodes: [
        { id: 'a', type: 'default', position: { x: 0, y: 0 }, data: { label: 'A' } },
        { id: 'b', type: 'default', position: { x: 200, y: 0 }, data: { label: 'B' } },
        { id: 'c', type: 'default', position: { x: 0, y: 200 }, data: { label: 'C' } },
      ],
      edges: [
        {
          id: 'e-lr',
          source: 'a',
          target: 'b',
          sourceHandle: 'left',
          targetHandle: 'right',
          data: { edgeType: 'LR' },
        },
        {
          id: 'e-tb',
          source: 'a',
          target: 'c',
          sourceHandle: 'top',
          targetHandle: 'bottom',
          data: { edgeType: 'TB' },
        },
      ],
      selectedNodes: ['a', 'b', 'c'],
    });

    actions.copy();
    actions.paste({ x: 100, y: 100 });

    const pastedEdges = getState().edges.filter((edge: any) => edge.id !== 'e-lr' && edge.id !== 'e-tb');
    expect(pastedEdges).toHaveLength(2);

    const pastedLR = pastedEdges.find(
      (edge: any) => edge.sourceHandle === 'left-source' && edge.targetHandle === 'right-target'
    );
    const pastedTB = pastedEdges.find(
      (edge: any) => edge.sourceHandle === 'top-source' && edge.targetHandle === 'bottom-target'
    );

    expect(pastedLR).toBeDefined();
    expect(pastedTB).toBeDefined();
  });
});
