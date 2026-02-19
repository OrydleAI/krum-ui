import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useWorkflowStore } from '../../workflowStore';
import type { AppNode } from '../../../types/workflow';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeNode(id: string, overrides: Partial<AppNode> = {}): AppNode {
    return {
        id,
        type: 'default',
        position: { x: 0, y: 0 },
        data: { label: id },
        ...overrides,
    } as AppNode;
}

function makeGroup(id: string, x: number, y: number, w: number, h: number): AppNode {
    return makeNode(id, { type: 'group', position: { x, y }, style: { width: w, height: h } });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => { });
    vi.spyOn(console, 'warn').mockImplementation(() => { });
    vi.spyOn(console, 'error').mockImplementation(() => { });
    useWorkflowStore.getState().resetWorkflow();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('nodeAttachment actions', () => {
    // -------------------------------------------------------------------------
    // detachNodeFromGroup
    // -------------------------------------------------------------------------
    describe('detachNodeFromGroup', () => {
        it('should convert a child node to absolute position and clear parentId', () => {
            const group = makeGroup('g', 100, 100, 400, 300);
            const child = makeNode('c', { position: { x: 20, y: 30 }, parentId: 'g' });
            useWorkflowStore.getState().setNodes([group, child]);

            useWorkflowStore.getState().detachNodeFromGroup('c');

            const state = useWorkflowStore.getState();
            const detached = state.nodes.find((n) => n.id === 'c')!;
            expect(detached.parentId).toBeUndefined();
            // Absolute position = group.pos + child.rel.pos
            expect(detached.position).toEqual({ x: 120, y: 130 });
        });

        it('should do nothing when the node has no parent', () => {
            const node = makeNode('a', { position: { x: 50, y: 60 } });
            useWorkflowStore.getState().setNodes([node]);

            useWorkflowStore.getState().detachNodeFromGroup('a');

            expect(useWorkflowStore.getState().nodes[0].position).toEqual({ x: 50, y: 60 });
        });

        it('should do nothing when the node does not exist', () => {
            useWorkflowStore.getState().setNodes([makeNode('a')]);
            useWorkflowStore.getState().detachNodeFromGroup('nonexistent');
            expect(useWorkflowStore.getState().nodes).toHaveLength(1);
        });

        it('should mark state as dirty after detachment', () => {
            const group = makeGroup('g', 0, 0, 400, 300);
            const child = makeNode('c', { position: { x: 10, y: 10 }, parentId: 'g' });
            useWorkflowStore.getState().setNodes([group, child]);
            useWorkflowStore.getState().markClean();

            useWorkflowStore.getState().detachNodeFromGroup('c');

            expect(useWorkflowStore.getState().isDirty).toBe(true);
        });
    });

    // -------------------------------------------------------------------------
    // attachNodeToGroup
    // -------------------------------------------------------------------------
    describe('attachNodeToGroup', () => {
        it('should set the parentId and compute relative position', () => {
            const group = makeGroup('g', 100, 100, 400, 300);
            const freeNode = makeNode('n', { position: { x: 150, y: 160 } });
            useWorkflowStore.getState().setNodes([group, freeNode]);

            useWorkflowStore.getState().attachNodeToGroup('n', 'g');

            const state = useWorkflowStore.getState();
            const attached = state.nodes.find((n) => n.id === 'n')!;
            expect(attached.parentId).toBe('g');
            // Relative position = node.abs - group.abs = (150-100, 160-100) = (50, 60)
            expect(attached.position).toEqual({ x: 50, y: 60 });
        });

        it('should do nothing when node is already a child of the target group', () => {
            const group = makeGroup('g', 0, 0, 400, 300);
            const child = makeNode('c', { position: { x: 10, y: 10 }, parentId: 'g' });
            useWorkflowStore.getState().setNodes([group, child]);

            useWorkflowStore.getState().attachNodeToGroup('c', 'g');

            // Position should not change
            const node = useWorkflowStore.getState().nodes.find((n) => n.id === 'c')!;
            expect(node.position).toEqual({ x: 10, y: 10 });
        });

        it('should refuse attachment that would create a parentId cycle', () => {
            // Group A contains Group B. Attaching A to B would create A→B→A cycle.
            const groupA = makeGroup('A', 0, 0, 400, 300);
            const groupB = makeGroup('B', 10, 10, 200, 150);
            groupB.parentId = 'A';
            useWorkflowStore.getState().setNodes([groupA, groupB]);

            useWorkflowStore.getState().attachNodeToGroup('A', 'B');

            // A should still have no parent (cycle prevented)
            const nodeA = useWorkflowStore.getState().nodes.find((n) => n.id === 'A')!;
            expect(nodeA.parentId).toBeUndefined();
        });

        it('should refuse attachment when target is not a group', () => {
            const regularNode = makeNode('r', { position: { x: 0, y: 0 } });
            const freeNode = makeNode('n', { position: { x: 50, y: 50 } });
            useWorkflowStore.getState().setNodes([regularNode, freeNode]);

            useWorkflowStore.getState().attachNodeToGroup('n', 'r');

            const node = useWorkflowStore.getState().nodes.find((n) => n.id === 'n')!;
            expect(node.parentId).toBeUndefined();
        });

        it('should do nothing when the node does not exist', () => {
            const group = makeGroup('g', 0, 0, 400, 300);
            useWorkflowStore.getState().setNodes([group]);

            useWorkflowStore.getState().attachNodeToGroup('nonexistent', 'g');

            expect(useWorkflowStore.getState().nodes).toHaveLength(1);
        });

        it('should handle nested group attachment correctly (absolute position math)', () => {
            // Outer group at (50,50), inner group at relative (20,20) inside outer
            const outer = makeGroup('outer', 50, 50, 500, 500);
            const inner = makeGroup('inner', 20, 20, 200, 200);
            inner.parentId = 'outer';
            const freeNode = makeNode('n', { position: { x: 100, y: 100 } }); // absolute
            useWorkflowStore.getState().setNodes([outer, inner, freeNode]);

            useWorkflowStore.getState().attachNodeToGroup('n', 'inner');

            const node = useWorkflowStore.getState().nodes.find((n) => n.id === 'n')!;
            expect(node.parentId).toBe('inner');
            // inner absolute = outer(50,50) + inner.rel(20,20) = (70,70)
            // relative to inner = (100-70, 100-70) = (30, 30)
            expect(node.position).toEqual({ x: 30, y: 30 });
        });
    });
});
