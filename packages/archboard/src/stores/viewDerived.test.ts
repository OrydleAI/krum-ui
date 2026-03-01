import { describe, expect, it } from 'vitest';
import type { ModelEdge, ModelNode, ViewDefinition, WorkflowPosition } from '../types/workflow';
import {
  deriveReactFlowEdges,
  deriveReactFlowNodes,
  expandGroupBoundaries,
  shrinkGroupBoundaries,
} from './viewDerived';

function makeView(overrides: Partial<ViewDefinition> = {}): ViewDefinition {
  return {
    id: 'view_default',
    name: 'Main',
    nodeIds: [],
    edgeIds: [],
    layout: {},
    groupState: {},
    scopeNodeId: null,
    meta: {
      canvas: { zoom: 1, pan: { x: 0, y: 0 } },
    },
    ...overrides,
  };
}

describe('viewDerived', () => {
  it('creates a proxy edge when destination node is inside a collapsed group', () => {
    const nodes: Record<string, ModelNode> = {
      group1: { id: 'group1', type: 'group', data: { label: 'Group 1' }, style: { width: 300, height: 200 } },
      in1: { id: 'in1', type: 'default', data: { label: 'Inside' }, parentId: 'group1' },
      out1: { id: 'out1', type: 'default', data: { label: 'Outside' } },
    };

    const edges: Record<string, ModelEdge> = {
      e1: {
        id: 'e1',
        source: { nodeId: 'out1', handle: 'right' },
        dest: { nodeId: 'in1', handle: 'left' },
        name: 'depends-on',
      },
    };

    const view = makeView({
      groupState: { group1: { collapsed: true } },
      layout: {
        group1: { x: 100, y: 100 },
        in1: { x: 40, y: 30 },
        out1: { x: 520, y: 120 },
      },
    });

    const derived = deriveReactFlowEdges(nodes, edges, view);

    expect(derived).toHaveLength(1);
    expect(derived[0].source).toBe('out1');
    expect(derived[0].target).toBe('group1');
    expect(derived[0].data?.isProxy).toBe(true);
    expect(derived[0].data?.originalEdgeId).toBe('e1');
  });

  it('excludes edges when both endpoints are hidden by collapsed groups', () => {
    const nodes: Record<string, ModelNode> = {
      group1: { id: 'group1', type: 'group', data: { label: 'Group 1' } },
      in1: { id: 'in1', type: 'default', data: { label: 'Inside 1' }, parentId: 'group1' },
      in2: { id: 'in2', type: 'default', data: { label: 'Inside 2' }, parentId: 'group1' },
    };

    const edges: Record<string, ModelEdge> = {
      e1: {
        id: 'e1',
        source: { nodeId: 'in1', handle: 'right' },
        dest: { nodeId: 'in2', handle: 'left' },
      },
    };

    const view = makeView({
      groupState: { group1: { collapsed: true } },
      layout: {
        group1: { x: 100, y: 100 },
        in1: { x: 40, y: 30 },
        in2: { x: 200, y: 30 },
      },
    });

    expect(deriveReactFlowEdges(nodes, edges, view)).toHaveLength(0);
  });

  it('renders collapsed group as custom node and hides descendants', () => {
    const nodes: Record<string, ModelNode> = {
      group1: {
        id: 'group1',
        type: 'group',
        data: { label: 'Group 1' },
        style: { width: 300, height: 200 },
      },
      in1: { id: 'in1', type: 'default', data: { label: 'Inside' }, parentId: 'group1' },
      out1: { id: 'out1', type: 'default', data: { label: 'Outside' } },
    };

    const view = makeView({
      groupState: { group1: { collapsed: true } },
      layout: {
        group1: { x: 100, y: 100 },
        in1: { x: 40, y: 30 },
        out1: { x: 520, y: 120 },
      },
    });

    const derivedNodes = deriveReactFlowNodes(nodes, {}, view);
    const ids = derivedNodes.map((n) => n.id);

    expect(ids).toContain('group1');
    expect(ids).toContain('out1');
    expect(ids).not.toContain('in1');

    const collapsed = derivedNodes.find((n) => n.id === 'group1');
    expect(collapsed?.type).toBe('custom');
    expect(collapsed?.data?.isCollapsed).toBe(true);
  });

  it('expands group boundaries when dragged child exceeds right edge', () => {
    const nodes: Record<string, ModelNode> = {
      group1: {
        id: 'group1',
        type: 'group',
        data: { label: 'Group 1' },
        style: { width: 300, height: 200 },
      },
      child1: {
        id: 'child1',
        type: 'default',
        data: { label: 'Child 1' },
        parentId: 'group1',
      },
    };

    const layout: Record<string, WorkflowPosition> = {
      group1: { x: 100, y: 100 },
      child1: { x: 40, y: 30 },
    };

    const result = expandGroupBoundaries(
      [{ nodeId: 'child1', position: { x: 290, y: 30 } }],
      nodes,
      layout
    );

    expect(result.styleUpdates.group1).toBeDefined();
    expect((result.styleUpdates.group1.width as number) > 300).toBe(true);
  });

  it('shrinks group boundaries after drop when there is excess space', () => {
    const nodes: Record<string, ModelNode> = {
      group1: {
        id: 'group1',
        type: 'group',
        data: { label: 'Group 1' },
        style: { width: 600, height: 400 },
      },
      child1: {
        id: 'child1',
        type: 'default',
        data: { label: 'Child 1' },
        parentId: 'group1',
      },
    };

    const layout: Record<string, WorkflowPosition> = {
      group1: { x: 100, y: 100 },
      child1: { x: 40, y: 30 },
    };

    const result = shrinkGroupBoundaries(['child1'], nodes, layout);

    expect(result.styleUpdates.group1).toBeDefined();
    expect((result.styleUpdates.group1.width as number) < 600).toBe(true);
  });
});
