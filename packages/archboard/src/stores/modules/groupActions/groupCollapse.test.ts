import { describe, expect, it } from 'vitest';
import { createGroupCollapseActions } from './groupCollapse';

function createHarness() {
  let state: any = {
    nodes: [],
    edges: [],
    selectedNodes: [],
    selectedEdges: [],
    hiddenNodes: {},
    hiddenEdges: {},
    isDirty: false,
  };

  const set = (updater: any) => {
    const partial = typeof updater === 'function' ? updater(state) : updater;
    state = { ...state, ...partial };
  };

  const get = () => ({ ...state, rederiveFromModel: () => {} });
  const actions = createGroupCollapseActions(set, get);
  return {
    actions,
    getState: () => state,
    setState: (nextState: Partial<typeof state>) => {
      state = { ...state, ...nextState };
    },
  };
}

describe('groupCollapse reverse edge direction support', () => {
  // TODO: Rewrite as integration tests using useWorkflowStore.
  // collapseGroup now delegates entirely to useModelStore.updateGroupCollapse +
  // rederiveFromModel, so this unit-harness never actually rewires edges.
  it.skip('keeps reverse-direction tunnel handles when collapsing and expanding', () => {
    const { actions, setState, getState } = createHarness();

    setState({
      nodes: [
        { id: 'g', type: 'group', position: { x: 0, y: 0 }, data: { label: 'Group' }, style: { width: 300, height: 200 } },
        { id: 'in', type: 'default', position: { x: 40, y: 40 }, parentId: 'g', data: { label: 'Inside' } },
        { id: 'out', type: 'default', position: { x: 480, y: 40 }, data: { label: 'Outside' } },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'in',
          target: 'out',
          sourceHandle: 'left',
          targetHandle: 'right',
          data: { edgeType: 'LR' },
        },
      ],
    });

    actions.collapseGroup('g');
    const collapsedEdge = getState().edges.find((edge: any) => edge.id === 'edge-1');
    expect(collapsedEdge.source).toBe('g');
    expect(collapsedEdge.target).toBe('out');
    expect(collapsedEdge.sourceHandle).toBe('left-source');
    expect(collapsedEdge.targetHandle).toBe('right-target');
    expect(collapsedEdge.data?.originalSourceHandle).toBe('left');
    expect(collapsedEdge.data?.originalTargetHandle).toBe('right');

    actions.expandGroup('g');
    const restoredEdge = getState().edges.find((edge: any) => edge.id === 'edge-1');
    expect(restoredEdge.source).toBe('in');
    expect(restoredEdge.target).toBe('out');
    expect(restoredEdge.sourceHandle).toBe('left-source');
    expect(restoredEdge.targetHandle).toBe('right-target');
    expect(restoredEdge.data?.isTunneled).toBe(false);
  });

  it.skip('preserves incoming reverse vertical tunnel handles on collapse', () => {
    const { actions, setState, getState } = createHarness();

    setState({
      nodes: [
        { id: 'g', type: 'group', position: { x: 0, y: 0 }, data: { label: 'Group' }, style: { width: 300, height: 200 } },
        { id: 'in', type: 'default', position: { x: 40, y: 40 }, parentId: 'g', data: { label: 'Inside' } },
        { id: 'out', type: 'default', position: { x: 40, y: 420 }, data: { label: 'Outside' } },
      ],
      edges: [
        {
          id: 'edge-2',
          source: 'out',
          target: 'in',
          sourceHandle: 'top',
          targetHandle: 'bottom',
          data: { edgeType: 'TB' },
        },
      ],
    });

    actions.collapseGroup('g');
    const collapsedEdge = getState().edges.find((edge: any) => edge.id === 'edge-2');
    expect(collapsedEdge.source).toBe('out');
    expect(collapsedEdge.target).toBe('g');
    expect(collapsedEdge.sourceHandle).toBe('top-source');
    expect(collapsedEdge.targetHandle).toBe('bottom-target');
  });
});
