import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Node } from '@xyflow/react';
import { sortNodesByHierarchy, getAbsolutePosition, getNodeSize } from './utils';
import {
    DEFAULT_NODE_WIDTH,
    DEFAULT_NODE_HEIGHT,
    DEFAULT_GROUP_WIDTH,
    DEFAULT_GROUP_HEIGHT,
    DEFAULT_STICKY_NOTE_WIDTH,
    DEFAULT_STICKY_NOTE_HEIGHT,
} from '../../../constants/canvas';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeNode(id: string, overrides: Partial<Node> = {}): Node {
    return {
        id,
        type: 'default',
        position: { x: 0, y: 0 },
        data: {},
        ...overrides,
    } as Node;
}

describe('groupActions/utils', () => {
    // -------------------------------------------------------------------------
    // sortNodesByHierarchy
    // -------------------------------------------------------------------------
    describe('sortNodesByHierarchy', () => {
        it('should return nodes in the same order when there are no parent-child relations', () => {
            const nodes = [makeNode('a'), makeNode('b'), makeNode('c')];
            const sorted = sortNodesByHierarchy(nodes);
            expect(sorted.map((n) => n.id)).toEqual(['a', 'b', 'c']);
        });

        it('should place a parent before its child even when input order is reversed', () => {
            const child = makeNode('child', { parentId: 'parent' });
            const parent = makeNode('parent');
            const sorted = sortNodesByHierarchy([child, parent]);
            const ids = sorted.map((n) => n.id);
            expect(ids.indexOf('parent')).toBeLessThan(ids.indexOf('child'));
        });

        it('should handle deep nesting (grandchild depends on child depends on parent)', () => {
            const grandchild = makeNode('gc', { parentId: 'child' });
            const child = makeNode('child', { parentId: 'parent' });
            const parent = makeNode('parent');
            const sorted = sortNodesByHierarchy([grandchild, child, parent]);
            const ids = sorted.map((n) => n.id);
            expect(ids.indexOf('parent')).toBeLessThan(ids.indexOf('child'));
            expect(ids.indexOf('child')).toBeLessThan(ids.indexOf('gc'));
        });

        it('should gracefully handle a cycle without infinite looping', () => {
            // A → B → A (cycle)
            const a = makeNode('a', { parentId: 'b' });
            const b = makeNode('b', { parentId: 'a' });
            // Should terminate without throwing
            const sorted = sortNodesByHierarchy([a, b]);
            expect(sorted).toHaveLength(2);
        });

        it('should handle an empty list', () => {
            expect(sortNodesByHierarchy([])).toEqual([]);
        });

        it('should handle orphan parentId referencing a non-existent node', () => {
            const orphan = makeNode('orphan', { parentId: 'nonexistent' });
            const sorted = sortNodesByHierarchy([orphan]);
            expect(sorted.map((n) => n.id)).toEqual(['orphan']);
        });
    });

    // -------------------------------------------------------------------------
    // getAbsolutePosition
    // -------------------------------------------------------------------------
    describe('getAbsolutePosition', () => {
        it('should return node position directly when it has no parent', () => {
            const node = makeNode('a', { position: { x: 100, y: 200 } });
            expect(getAbsolutePosition(node, [node])).toEqual({ x: 100, y: 200 });
        });

        it('should sum positions up the parent chain for a nested node', () => {
            const parent = makeNode('p', { position: { x: 50, y: 60 } });
            const child = makeNode('c', { position: { x: 10, y: 20 }, parentId: 'p' });
            expect(getAbsolutePosition(child, [parent, child])).toEqual({ x: 60, y: 80 });
        });

        it('should handle deeply nested hierarchy (3 levels)', () => {
            const gp = makeNode('gp', { position: { x: 10, y: 10 } });
            const p = makeNode('p', { position: { x: 20, y: 20 }, parentId: 'gp' });
            const c = makeNode('c', { position: { x: 30, y: 30 }, parentId: 'p' });
            expect(getAbsolutePosition(c, [gp, p, c])).toEqual({ x: 60, y: 60 });
        });

        it('should fall back to node position when parent is not found in nodes', () => {
            const orphan = makeNode('o', { position: { x: 5, y: 10 }, parentId: 'missing' });
            expect(getAbsolutePosition(orphan, [orphan])).toEqual({ x: 5, y: 10 });
        });

        it('should break on cyclic parentId data without infinite recursion', () => {
            const a = makeNode('a', { position: { x: 10, y: 10 }, parentId: 'b' });
            const b = makeNode('b', { position: { x: 20, y: 20 }, parentId: 'a' });
            // Should return some finite result without throwing
            const result = getAbsolutePosition(a, [a, b]);
            expect(Number.isFinite(result.x)).toBe(true);
            expect(Number.isFinite(result.y)).toBe(true);
        });
    });

    // -------------------------------------------------------------------------
    // getNodeSize
    // -------------------------------------------------------------------------
    describe('getNodeSize', () => {
        it('should return DEFAULT_STICKY_NOTE dimensions for sticky-note type', () => {
            const node = makeNode('s', { type: 'sticky-note', data: {} });
            expect(getNodeSize(node)).toEqual({ width: DEFAULT_STICKY_NOTE_WIDTH, height: DEFAULT_STICKY_NOTE_HEIGHT });
        });

        it('should return data-specified dimensions for sticky-note when available', () => {
            const node = makeNode('s', { type: 'sticky-note', data: { width: 180, height: 120 } });
            expect(getNodeSize(node)).toEqual({ width: 180, height: 120 });
        });

        it('should return style dimensions for group type', () => {
            const node = makeNode('g', { type: 'group', style: { width: 400, height: 300 } });
            expect(getNodeSize(node)).toEqual({ width: 400, height: 300 });
        });

        it('should return DEFAULT_GROUP dimensions for group type without style', () => {
            const node = makeNode('g', { type: 'group' });
            expect(getNodeSize(node)).toEqual({ width: DEFAULT_GROUP_WIDTH, height: DEFAULT_GROUP_HEIGHT });
        });

        it('should also return style dimensions for custom nodes with originalType "group"', () => {
            const node = makeNode('cg', {
                type: 'custom' as any,
                data: { originalType: 'group' },
                style: { width: 350, height: 250 },
            });
            expect(getNodeSize(node)).toEqual({ width: 350, height: 250 });
        });

        it('should prefer measured dimensions for regular nodes', () => {
            const node = makeNode('r', { measured: { width: 200, height: 100 } });
            expect(getNodeSize(node)).toEqual({ width: 200, height: 100 });
        });

        it('should fall back to explicit width/height for regular nodes', () => {
            const node = makeNode('r', { width: 180, height: 90 });
            expect(getNodeSize(node)).toEqual({ width: 180, height: 90 });
        });

        it('should fall back to DEFAULT_NODE dimensions for regular nodes with no size info', () => {
            const node = makeNode('r');
            expect(getNodeSize(node)).toEqual({ width: DEFAULT_NODE_WIDTH, height: DEFAULT_NODE_HEIGHT });
        });
    });
});
