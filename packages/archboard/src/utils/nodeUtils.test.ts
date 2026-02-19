import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Node } from '@xyflow/react';
import {
    createTerminalNode,
    validateNodeDimensions,
    updateNodeData,
    cloneNode,
    getNodesBoundingBox,
} from './nodeUtils';

describe('nodeUtils', () => {
    // -------------------------------------------------------------------------
    // createTerminalNode
    // -------------------------------------------------------------------------
    describe('createTerminalNode', () => {
        it('should create a terminal-system node with given id and position', () => {
            const node = createTerminalNode('t1', { x: 100, y: 200 });
            expect(node.id).toBe('t1');
            expect(node.type).toBe('terminal-system');
            expect(node.position).toEqual({ x: 100, y: 200 });
            expect(node.draggable).toBe(true);
        });

        it('should apply default data values when no data override is given', () => {
            const node = createTerminalNode('t1', { x: 0, y: 0 });
            expect(node.data.label).toBe('1');
            expect(node.data.title).toBe('System');
            expect(node.data.subtitle).toBe('System');
            expect(node.data.width).toBe(240);
            expect(node.data.height).toBe(120);
        });

        it('should override specific data fields while keeping defaults for unspecified ones', () => {
            const node = createTerminalNode('t1', { x: 0, y: 0 }, { label: 'MyLabel', width: 300 });
            expect(node.data.label).toBe('MyLabel');
            expect(node.data.width).toBe(300);
            // Defaults still apply for non-overridden fields
            expect(node.data.title).toBe('System');
            expect(node.data.height).toBe(120);
        });
    });

    // -------------------------------------------------------------------------
    // validateNodeDimensions
    // -------------------------------------------------------------------------
    describe('validateNodeDimensions', () => {
        it('should leave dimensions unchanged when they exceed the minimums', () => {
            expect(validateNodeDimensions(300, 200)).toEqual({ width: 300, height: 200 });
        });

        it('should clamp width up to the minimum when it is too small', () => {
            // Default min width is 180
            expect(validateNodeDimensions(100, 200)).toEqual({ width: 180, height: 200 });
        });

        it('should clamp height up to the minimum when it is too small', () => {
            // Default min height is 100
            expect(validateNodeDimensions(300, 50)).toEqual({ width: 300, height: 100 });
        });

        it('should clamp both dimensions up to the minimums simultaneously', () => {
            expect(validateNodeDimensions(10, 10)).toEqual({ width: 180, height: 100 });
        });

        it('should accept custom minimum width and height', () => {
            expect(validateNodeDimensions(100, 100, 50, 50)).toEqual({ width: 100, height: 100 });
            expect(validateNodeDimensions(10, 10, 50, 50)).toEqual({ width: 50, height: 50 });
        });

        it('should handle zero-value dimensions by clamping to minimum', () => {
            expect(validateNodeDimensions(0, 0)).toEqual({ width: 180, height: 100 });
        });
    });

    // -------------------------------------------------------------------------
    // updateNodeData
    // -------------------------------------------------------------------------
    describe('updateNodeData', () => {
        it('should merge updates into existing node data', () => {
            const original = { label: '1', title: 'Sys', subtitle: 'Sub', width: 240, height: 120 };
            const updated = updateNodeData(original, { title: 'Updated' });
            expect(updated.title).toBe('Updated');
            // Other fields unchanged
            expect(updated.label).toBe('1');
            expect(updated.width).toBe(240);
        });

        it('should return a new object (not mutate original)', () => {
            const original = { label: '1', title: 'Sys', subtitle: 'Sub', width: 240, height: 120 };
            const updated = updateNodeData(original, { title: 'X' });
            expect(updated).not.toBe(original);
            expect(original.title).toBe('Sys');
        });
    });

    // -------------------------------------------------------------------------
    // cloneNode
    // -------------------------------------------------------------------------
    describe('cloneNode', () => {
        const baseNode: Node<any> = {
            id: 'orig',
            type: 'terminal-system',
            position: { x: 100, y: 200 },
            data: { label: 'A', title: 'Sys', subtitle: 'Sub', width: 240, height: 120 },
        };

        let originalDateNow: typeof Date.now;

        beforeEach(() => {
            originalDateNow = Date.now;
            // Freeze Date.now for deterministic id generation
            vi.spyOn(Date, 'now').mockReturnValue(1000);
        });
        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('should create a new node with a unique id containing the original id', () => {
            const cloned = cloneNode(baseNode);
            expect(cloned.id).toBe('orig-clone-1000');
        });

        it('should offset position by (+50, +50) by default', () => {
            const cloned = cloneNode(baseNode);
            expect(cloned.position).toEqual({ x: 150, y: 250 });
        });

        it('should apply overrides to the cloned node', () => {
            const cloned = cloneNode(baseNode, { position: { x: 0, y: 0 } });
            expect(cloned.position).toEqual({ x: 0, y: 0 });
        });

        it('should merge data overrides with the original data', () => {
            const cloned = cloneNode(baseNode, { data: { label: 'Cloned' } } as any);
            expect(cloned.data.label).toBe('Cloned');
            expect(cloned.data.title).toBe('Sys'); // retained from original
        });

        it('should not mutate the original node', () => {
            cloneNode(baseNode, { data: { label: 'Cloned' } } as any);
            expect(baseNode.data.label).toBe('A');
        });
    });

    // -------------------------------------------------------------------------
    // getNodesBoundingBox
    // -------------------------------------------------------------------------
    describe('getNodesBoundingBox', () => {
        it('should return zeros for an empty array', () => {
            expect(getNodesBoundingBox([])).toEqual({
                minX: 0,
                minY: 0,
                maxX: 0,
                maxY: 0,
                width: 0,
                height: 0,
            });
        });

        it('should compute the bounding box for a single node', () => {
            const node: Node = {
                id: 'a',
                position: { x: 100, y: 200 },
                data: {},
                width: 240,
                height: 120,
            } as Node;
            const box = getNodesBoundingBox([node]);
            expect(box).toEqual({
                minX: 100,
                minY: 200,
                maxX: 340,
                maxY: 320,
                width: 240,
                height: 120,
            });
        });

        it('should compute the bounding box for multiple nodes', () => {
            const nodes: Node[] = [
                { id: 'a', position: { x: 0, y: 0 }, data: {}, width: 100, height: 50 } as Node,
                { id: 'b', position: { x: 200, y: 300 }, data: {}, width: 100, height: 50 } as Node,
            ];
            const box = getNodesBoundingBox(nodes);
            expect(box.minX).toBe(0);
            expect(box.minY).toBe(0);
            expect(box.maxX).toBe(300); // 200 + 100
            expect(box.maxY).toBe(350); // 300 + 50
            expect(box.width).toBe(300);
            expect(box.height).toBe(350);
        });

        it('should handle nodes without explicit width/height (uses defaults 240x120)', () => {
            const node: Node = { id: 'a', position: { x: 0, y: 0 }, data: {} } as Node;
            const box = getNodesBoundingBox([node]);
            expect(box.maxX).toBe(240); // fallback width
            expect(box.maxY).toBe(120); // fallback height
        });
    });
});
