import { describe, it, expect } from 'vitest';
import type { Node } from '@xyflow/react';
import {
    getNodeDimensions,
    getGroupDimensions,
    getNodeCenter,
    getNodeBounds,
    isPointInNode,
    isNodeCenterInBounds,
} from './nodeDimensions';
import {
    DEFAULT_NODE_WIDTH,
    DEFAULT_NODE_HEIGHT,
    DEFAULT_GROUP_WIDTH,
    DEFAULT_GROUP_HEIGHT,
    DEFAULT_STICKY_NOTE_WIDTH,
    DEFAULT_STICKY_NOTE_HEIGHT,
} from '../constants/canvas';

// ---------------------------------------------------------------------------
// Tiny factory helpers
// ---------------------------------------------------------------------------
function makeNode(overrides: Partial<Node> = {}): Node {
    return {
        id: 'n',
        type: 'default',
        position: { x: 0, y: 0 },
        data: {},
        ...overrides,
    } as Node;
}

describe('nodeDimensions', () => {
    // -------------------------------------------------------------------------
    // getNodeDimensions
    // -------------------------------------------------------------------------
    describe('getNodeDimensions', () => {
        it('should return measured dimensions for a regular node when available', () => {
            const node = makeNode({ measured: { width: 300, height: 150 } });
            expect(getNodeDimensions(node)).toEqual({ width: 300, height: 150 });
        });

        it('should fall back to explicit width/height for a regular node', () => {
            const node = makeNode({ width: 250, height: 130 });
            expect(getNodeDimensions(node)).toEqual({ width: 250, height: 130 });
        });

        it('should fall back to style dimensions for a regular node', () => {
            const node = makeNode({ style: { width: 200, height: 100 } });
            expect(getNodeDimensions(node)).toEqual({ width: 200, height: 100 });
        });

        it('should fall back to DEFAULT_NODE_* for a regular node with no dimension hints', () => {
            const node = makeNode();
            expect(getNodeDimensions(node)).toEqual({ width: DEFAULT_NODE_WIDTH, height: DEFAULT_NODE_HEIGHT });
        });

        it('should use data width/height for sticky-note nodes', () => {
            const node = makeNode({ type: 'sticky-note', data: { width: 180, height: 120 } });
            expect(getNodeDimensions(node)).toEqual({ width: 180, height: 120 });
        });

        it('should fall back to DEFAULT_STICKY_NOTE_* for sticky-note without data dims', () => {
            const node = makeNode({ type: 'sticky-note', data: {} });
            expect(getNodeDimensions(node)).toEqual({ width: DEFAULT_STICKY_NOTE_WIDTH, height: DEFAULT_STICKY_NOTE_HEIGHT });
        });

        it('should use style width/height for group nodes', () => {
            const node = makeNode({ type: 'group', style: { width: 500, height: 400 } });
            expect(getNodeDimensions(node)).toEqual({ width: 500, height: 400 });
        });

        it('should fall back to DEFAULT_GROUP_* for group nodes without style dims', () => {
            const node = makeNode({ type: 'group' });
            expect(getNodeDimensions(node)).toEqual({ width: DEFAULT_GROUP_WIDTH, height: DEFAULT_GROUP_HEIGHT });
        });
    });

    // -------------------------------------------------------------------------
    // getGroupDimensions
    // -------------------------------------------------------------------------
    describe('getGroupDimensions', () => {
        it('should use style dimensions when available', () => {
            const node = makeNode({ type: 'group', style: { width: 600, height: 350 } });
            expect(getGroupDimensions(node)).toEqual({ width: 600, height: 350 });
        });

        it('should fall back to DEFAULT_GROUP_* when no style dims', () => {
            const node = makeNode({ type: 'group' });
            expect(getGroupDimensions(node)).toEqual({ width: DEFAULT_GROUP_WIDTH, height: DEFAULT_GROUP_HEIGHT });
        });
    });

    // -------------------------------------------------------------------------
    // getNodeCenter
    // -------------------------------------------------------------------------
    describe('getNodeCenter', () => {
        it('should compute the center point of a node', () => {
            const node = makeNode({ position: { x: 100, y: 200 }, measured: { width: 200, height: 100 } });
            expect(getNodeCenter(node)).toEqual({ x: 200, y: 250 });
        });

        it('should use default dimensions when no measurements exist', () => {
            const node = makeNode({ position: { x: 0, y: 0 } });
            expect(getNodeCenter(node)).toEqual({
                x: DEFAULT_NODE_WIDTH / 2,
                y: DEFAULT_NODE_HEIGHT / 2,
            });
        });
    });

    // -------------------------------------------------------------------------
    // getNodeBounds
    // -------------------------------------------------------------------------
    describe('getNodeBounds', () => {
        it('should compute the bounding box correctly', () => {
            const node = makeNode({ position: { x: 50, y: 100 }, measured: { width: 200, height: 100 } });
            expect(getNodeBounds(node)).toEqual({ left: 50, top: 100, right: 250, bottom: 200 });
        });
    });

    // -------------------------------------------------------------------------
    // isPointInNode
    // -------------------------------------------------------------------------
    describe('isPointInNode', () => {
        const node = makeNode({ position: { x: 100, y: 100 }, measured: { width: 200, height: 100 } });
        // Bounds: left=100, top=100, right=300, bottom=200

        it('should return true for a point inside the node', () => {
            expect(isPointInNode({ x: 200, y: 150 }, node)).toBe(true);
        });

        it('should return true for a point on the boundary (edge inclusive)', () => {
            expect(isPointInNode({ x: 100, y: 100 }, node)).toBe(true);
            expect(isPointInNode({ x: 300, y: 200 }, node)).toBe(true);
        });

        it('should return false for a point outside the node', () => {
            expect(isPointInNode({ x: 50, y: 150 }, node)).toBe(false);
            expect(isPointInNode({ x: 350, y: 150 }, node)).toBe(false);
            expect(isPointInNode({ x: 200, y: 50 }, node)).toBe(false);
            expect(isPointInNode({ x: 200, y: 250 }, node)).toBe(false);
        });
    });

    // -------------------------------------------------------------------------
    // isNodeCenterInBounds
    // -------------------------------------------------------------------------
    describe('isNodeCenterInBounds', () => {
        it('should return true when the child node center is within the container bounds', () => {
            const container = makeNode({ position: { x: 0, y: 0 }, measured: { width: 500, height: 500 } });
            const child = makeNode({ position: { x: 100, y: 100 }, measured: { width: 50, height: 50 } });
            // child center is (125, 125), well inside 0..500
            expect(isNodeCenterInBounds(child, container)).toBe(true);
        });

        it('should return false when the child node center is outside the container bounds', () => {
            const container = makeNode({ position: { x: 0, y: 0 }, measured: { width: 100, height: 100 } });
            const child = makeNode({ position: { x: 200, y: 200 }, measured: { width: 50, height: 50 } });
            // child center is (225, 225), outside 0..100
            expect(isNodeCenterInBounds(child, container)).toBe(false);
        });
    });
});
