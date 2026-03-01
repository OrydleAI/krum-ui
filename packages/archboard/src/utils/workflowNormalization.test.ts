import { describe, it, expect } from 'vitest';
import {
    normalizeWorkflowJSON,
    EMPTY_WORKFLOW_JSON,
} from './workflowNormalization';
import type { LegacyWorkflowJSON } from '../types/workflow';

describe('workflowNormalization', () => {
    // ---------------------------------------------------------------------------
    // EMPTY_WORKFLOW_JSON — the "zero-value" contract
    // ---------------------------------------------------------------------------
    describe('EMPTY_WORKFLOW_JSON', () => {
        it('should have empty nodes, connections, stickyNotes and default meta', () => {
            expect(EMPTY_WORKFLOW_JSON.nodes).toEqual([]);
            expect(EMPTY_WORKFLOW_JSON.connections).toEqual({});
            expect(EMPTY_WORKFLOW_JSON.stickyNotes).toEqual([]);
            expect(EMPTY_WORKFLOW_JSON.meta.canvas.zoom).toBe(1);
            expect(EMPTY_WORKFLOW_JSON.meta.canvas.pan).toEqual({ x: 0, y: 0 });
        });
    });

    // ---------------------------------------------------------------------------
    // normalizeWorkflowJSON — garbage-in, safe-out
    // ---------------------------------------------------------------------------
    describe('normalizeWorkflowJSON', () => {
        // ---- Total garbage inputs should degrade to safe defaults ----------------
        it('should return safe defaults when input is null', () => {
            const result = normalizeWorkflowJSON(null);
            expect(result.nodes).toEqual([]);
            expect(result.connections).toEqual({});
            expect(result.stickyNotes).toEqual([]);
            expect(result.meta.canvas.zoom).toBe(1);
        });

        it('should return safe defaults when input is undefined', () => {
            const result = normalizeWorkflowJSON(undefined);
            expect(result.nodes).toEqual([]);
        });

        it('should return safe defaults when input is a primitive', () => {
            expect(normalizeWorkflowJSON(42 as any).nodes).toEqual([]);
            expect(normalizeWorkflowJSON('not-an-object' as any).nodes).toEqual([]);
            expect(normalizeWorkflowJSON(true as any).nodes).toEqual([]);
        });

        it('should return safe defaults for an empty object', () => {
            const result = normalizeWorkflowJSON({});
            expect(result.nodes).toEqual([]);
            expect(result.connections).toEqual({});
        });

        // ---- Node normalization ------------------------------------------------
        describe('node normalization', () => {
            it('should keep a well-formed node', () => {
                const input = {
                    nodes: [
                        { id: 'n1', type: 'system', position: { x: 100, y: 200 }, data: { label: 'My System' } },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.nodes).toHaveLength(1);
                expect(result.nodes[0].id).toBe('n1');
                expect(result.nodes[0].type).toBe('system');
                expect(result.nodes[0].position).toEqual({ x: 100, y: 200 });
                expect(result.nodes[0].data.label).toBe('My System');
            });

            it('should skip nodes that have no id or an empty id', () => {
                const input = {
                    nodes: [
                        { id: '', type: 'default', position: { x: 0, y: 0 }, data: { label: '' } },
                        { type: 'default', position: { x: 0, y: 0 }, data: { label: '' } },
                        42,
                        null,
                    ],
                };
                expect(normalizeWorkflowJSON(input).nodes).toHaveLength(0);
            });

            it('should default type to "default" when type is missing or empty', () => {
                const input = { nodes: [{ id: 'x', position: { x: 0, y: 0 }, data: { label: 'x' } }] };
                expect(normalizeWorkflowJSON(input).nodes[0].type).toBe('default');

                const input2 = { nodes: [{ id: 'x', type: '', position: { x: 0, y: 0 }, data: { label: 'x' } }] };
                expect(normalizeWorkflowJSON(input2).nodes[0].type).toBe('default');
            });

            it('should fall back to id for label when label is missing', () => {
                const input = { nodes: [{ id: 'myNode', position: { x: 0, y: 0 }, data: {} }] };
                expect(normalizeWorkflowJSON(input).nodes[0].data.label).toBe('myNode');
            });

            it('should default position to {x:0,y:0} when position is missing', () => {
                const input = { nodes: [{ id: 'n', data: { label: 'n' } }] };
                expect(normalizeWorkflowJSON(input).nodes[0].position).toEqual({ x: 0, y: 0 });
            });

            it('should coerce non-finite position values to 0', () => {
                const input = {
                    nodes: [
                        { id: 'n', position: { x: NaN, y: Infinity }, data: { label: 'n' } },
                    ],
                };
                const pos = normalizeWorkflowJSON(input).nodes[0].position;
                expect(pos).toEqual({ x: 0, y: 0 });
            });

            it('should preserve parentId when it is a string or null', () => {
                const input = {
                    nodes: [
                        { id: 'child', parentId: 'parent', position: { x: 0, y: 0 }, data: { label: 'c' } },
                        { id: 'root', parentId: null, position: { x: 0, y: 0 }, data: { label: 'r' } },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.nodes[0].parentId).toBe('parent');
                expect(result.nodes[1].parentId).toBeNull();
            });

            it('should preserve collapsed and visible boolean flags', () => {
                const input = {
                    nodes: [
                        { id: 'n', collapsed: true, visible: false, position: { x: 0, y: 0 }, data: { label: 'n' } },
                    ],
                };
                const node = normalizeWorkflowJSON(input).nodes[0];
                expect(node.collapsed).toBe(true);
                expect(node.visible).toBe(false);
            });

            it('should preserve style when present', () => {
                const input = {
                    nodes: [
                        { id: 'g', type: 'group', position: { x: 0, y: 0 }, data: { label: 'g' }, style: { width: 400, height: 300 } },
                    ],
                };
                expect((normalizeWorkflowJSON(input).nodes[0] as any).style).toEqual({ width: 400, height: 300 });
            });
        });

        // ---- Connections normalization ------------------------------------------
        describe('connections normalization', () => {
            it('should normalise a well-formed connections map', () => {
                const input = {
                    nodes: [
                        { id: 'a', position: { x: 0, y: 0 }, data: { label: 'a' } },
                        { id: 'b', position: { x: 100, y: 0 }, data: { label: 'b' } },
                    ],
                    connections: {
                        a: [{ 'dest-node': 'b', index: 0 }],
                    },
                };
                const result = normalizeWorkflowJSON(input);
                expect(Object.keys(result.connections)).toContain('a');
                expect(result.connections.a).toHaveLength(1);
                expect(result.connections.a[0]['dest-node']).toBe('b');
            });

            it('should normalise legacy LR/TB buckets into flat entries', () => {
                const input = {
                    connections: {
                        a: {
                            LR: [{ 'dest-node': 'b', index: 0 }],
                            TB: [{ 'dest-node': 'c', index: 1 }],
                        },
                    },
                };
                const result = normalizeWorkflowJSON(input as any);
                expect(result.connections.a).toHaveLength(2);
                expect(result.connections.a[0].sourceHandle).toBe('right');
                expect(result.connections.a[0].targetHandle).toBe('left');
                expect(result.connections.a[1].sourceHandle).toBe('bottom');
                expect(result.connections.a[1].targetHandle).toBe('top');
                expect(result.connections.a[0].type).toBeUndefined();
                expect(result.connections.a[1].type).toBeUndefined();
            });

            it('should drop connection entries with missing dest-node', () => {
                const input = {
                    connections: {
                        a: [{ index: 0 }], // no dest-node
                    },
                };
                const result = normalizeWorkflowJSON(input);
                // The bucket should be dropped because after filtering it's empty
                expect(result.connections).toEqual({});
            });

            it('should preserve sourceHandle and targetHandle when present', () => {
                const input = {
                    connections: {
                        a: [{ 'dest-node': 'b', index: 0, sourceHandle: 'bottom', targetHandle: 'top' }],
                    },
                };
                const conn = normalizeWorkflowJSON(input).connections.a[0];
                expect(conn.sourceHandle).toBe('bottom');
                expect(conn.targetHandle).toBe('top');
            });

            it('should preserve a valid connection label', () => {
                const input = {
                    connections: {
                        a: [{ 'dest-node': 'b', index: 0, label: 'Sends data to' }],
                    },
                };
                const conn = normalizeWorkflowJSON(input).connections.a[0];
                expect(conn.label).toBe('Sends data to');
            });

            it('should trim and cap connection labels to 60 chars', () => {
                const longLabel = 'x'.repeat(100);
                const input = {
                    connections: {
                        a: [{ 'dest-node': 'b', index: 0, label: `  ${longLabel}  ` }],
                    },
                };
                const conn = normalizeWorkflowJSON(input).connections.a[0];
                expect(conn.label).toBe('x'.repeat(60));
            });

            it('should drop empty connection labels after trim', () => {
                const input = {
                    connections: {
                        a: [{ 'dest-node': 'b', index: 0, label: '   ' }],
                    },
                };
                const conn = normalizeWorkflowJSON(input).connections.a[0];
                expect(conn.label).toBeUndefined();
            });

            it('should fall back index to position-in-array when index is invalid', () => {
                const input = {
                    connections: {
                        a: [
                            { 'dest-node': 'b', index: -5 }, // negative fallback 0
                            { 'dest-node': 'c', index: NaN }, // NaN fallback 1
                        ],
                    },
                };
                const arr = normalizeWorkflowJSON(input).connections.a;
                expect(arr[0].index).toBe(0);
                expect(arr[1].index).toBe(1);
            });
        });

        // ---- Legacy edges → connections migration ---------------------------------
        describe('legacy edges to connections migration', () => {
            it('should convert legacy edges array into a connections map when connections is empty', () => {
                const input = {
                    nodes: [
                        { id: 'a', position: { x: 0, y: 0 }, data: { label: 'a' } },
                        { id: 'b', position: { x: 100, y: 0 }, data: { label: 'b' } },
                    ],
                    edges: [
                        { id: 'e1', source: 'a', target: 'b', sourceHandle: 'right', targetHandle: 'left' },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections.a).toBeDefined();
                expect(result.connections.a).toHaveLength(1);
                expect(result.connections.a[0]['dest-node']).toBe('b');
            });

            it('should infer TB edge type from vertical handles', () => {
                const input = {
                    edges: [
                        { source: 'a', target: 'b', sourceHandle: 'bottom', targetHandle: 'top' },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections.a).toHaveLength(1);
                expect(result.connections.a[0].sourceHandle).toBe('bottom');
                expect(result.connections.a[0].targetHandle).toBe('top');
            });

            it('should infer TB edge type from normalized reverse vertical handles', () => {
                const input = {
                    edges: [
                        { source: 'a', target: 'b', sourceHandle: 'top-source', targetHandle: 'bottom-target' },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections.a).toHaveLength(1);
                expect(result.connections.a[0].sourceHandle).toBe('top-source');
                expect(result.connections.a[0].targetHandle).toBe('bottom-target');
            });

            it('should infer LR edge type when no vertical handles', () => {
                const input = {
                    edges: [
                        { source: 'a', target: 'b', sourceHandle: 'right', targetHandle: 'left' },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections.a).toHaveLength(1);
                expect(result.connections.a[0].sourceHandle).toBe('right');
                expect(result.connections.a[0].targetHandle).toBe('left');
            });

            it('should infer LR edge type from normalized reverse horizontal handles', () => {
                const input = {
                    edges: [
                        { source: 'a', target: 'b', sourceHandle: 'left-source', targetHandle: 'right-target' },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections.a).toHaveLength(1);
                expect(result.connections.a[0].sourceHandle).toBe('left-source');
                expect(result.connections.a[0].targetHandle).toBe('right-target');
            });

            it('should read edge type from data.edgeType if present', () => {
                const input = {
                    edges: [
                        { source: 'a', target: 'b', data: { edgeType: 'TB' } },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections.a[0].sourceHandle).toBe('bottom');
                expect(result.connections.a[0].targetHandle).toBe('top');
            });

            it('should migrate legacy edge label into connections map', () => {
                const input = {
                    edges: [
                        { source: 'a', target: 'b', data: { edgeType: 'LR', label: '  API call  ' } },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections.a[0].label).toBe('API call');
            });

            it('should deduplicate legacy edges with the same key', () => {
                const input = {
                    edges: [
                        { source: 'a', target: 'b', type: 'LR' },
                        { source: 'a', target: 'b', type: 'LR' }, // duplicate
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections.a).toHaveLength(1);
            });

            it('should NOT fall back to legacy edges when connections map is already populated', () => {
                const input = {
                    connections: {
                        a: [{ 'dest-node': 'b', index: 0 }],
                    },
                    edges: [
                        { source: 'x', target: 'y', type: 'LR' }, // should be ignored
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                // Only connection from the map
                expect(result.connections.a).toHaveLength(1);
                expect(result.connections.x).toBeUndefined();
            });

            it('should skip legacy edge entries that are not objects', () => {
                const input = { edges: [null, 42, 'hello'] };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections).toEqual({});
            });

            it('should skip legacy edges with missing source or target', () => {
                const input = { edges: [{ source: 'a' }, { target: 'b' }] };
                const result = normalizeWorkflowJSON(input);
                expect(result.connections).toEqual({});
            });

            it('should generate synthetic ids for legacy edges without id', () => {
                const input = { edges: [{ source: 'a', target: 'b' }] };
                // The function should not throw — id generation is internal
                expect(() => normalizeWorkflowJSON(input)).not.toThrow();
            });
        });

        // ---- Sticky notes normalization -----------------------------------------
        describe('sticky notes normalization', () => {
            it('should keep a well-formed sticky note', () => {
                const input = {
                    stickyNotes: [
                        { id: 's1', position: { x: 10, y: 20 }, text: 'hello' },
                    ],
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.stickyNotes).toHaveLength(1);
                expect(result.stickyNotes[0].text).toBe('hello');
            });

            it('should default text to empty string when missing', () => {
                const input = {
                    stickyNotes: [{ id: 's1', position: { x: 0, y: 0 } }],
                };
                expect(normalizeWorkflowJSON(input).stickyNotes[0].text).toBe('');
            });

            it('should skip sticky notes with missing or empty id', () => {
                const input = {
                    stickyNotes: [
                        { id: '', position: { x: 0, y: 0 }, text: '' },
                        { position: { x: 0, y: 0 }, text: '' },
                        null,
                    ],
                };
                expect(normalizeWorkflowJSON(input).stickyNotes).toHaveLength(0);
            });

            it('should preserve optional color, width, height', () => {
                const input = {
                    stickyNotes: [
                        { id: 's1', position: { x: 0, y: 0 }, text: 'x', color: '#ff0', width: 200, height: 150 },
                    ],
                };
                const note = normalizeWorkflowJSON(input).stickyNotes[0];
                expect(note.color).toBe('#ff0');
                expect(note.width).toBe(200);
                expect(note.height).toBe(150);
            });
        });

        // ---- Meta normalization -------------------------------------------------
        describe('meta normalization', () => {
            it('should default zoom to 1 and pan to {0,0} when meta is missing', () => {
                const result = normalizeWorkflowJSON({});
                expect(result.meta.canvas.zoom).toBe(1);
                expect(result.meta.canvas.pan).toEqual({ x: 0, y: 0 });
            });

            it('should preserve valid zoom and pan', () => {
                const input = {
                    meta: { canvas: { zoom: 0.5, pan: { x: 100, y: -50 } } },
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.meta.canvas.zoom).toBe(0.5);
                expect(result.meta.canvas.pan).toEqual({ x: 100, y: -50 });
            });

            it('should coerce non-finite zoom/pan to defaults', () => {
                const input = {
                    meta: { canvas: { zoom: NaN, pan: { x: Infinity, y: -Infinity } } },
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.meta.canvas.zoom).toBe(1);
                expect(result.meta.canvas.pan).toEqual({ x: 0, y: 0 });
            });

            it('should preserve lastPrompt and lastPromptAt when present', () => {
                const input = {
                    meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } }, lastPrompt: 'hello', lastPromptAt: '2025-01-01T00:00:00Z' },
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.meta.lastPrompt).toBe('hello');
                expect(result.meta.lastPromptAt).toBe('2025-01-01T00:00:00Z');
            });
        });

        // ---- Hidden nodes/edges normalization -----------------------------------
        describe('hidden nodes and edges normalization', () => {
            it('should normalise hiddenNodes when present', () => {
                const input = {
                    hiddenNodes: {
                        g1: [
                            { id: 'h1', type: 'default', position: { x: 0, y: 0 }, data: { label: 'hidden1' } },
                        ],
                    },
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.hiddenNodes).toBeDefined();
                expect(result.hiddenNodes!.g1).toHaveLength(1);
                expect(result.hiddenNodes!.g1[0].id).toBe('h1');
            });

            it('should omit hiddenNodes when there are no valid entries', () => {
                const input = {
                    hiddenNodes: {
                        g1: [null, 42, { missing: 'id' }],
                    },
                };
                expect(normalizeWorkflowJSON(input).hiddenNodes).toBeUndefined();
            });

            it('should normalise hiddenEdges when present', () => {
                const input = {
                    hiddenEdges: {
                        g1: [{ source: 'a', target: 'b', id: 'he1' }],
                    },
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.hiddenEdges).toBeDefined();
                expect(result.hiddenEdges!.g1).toHaveLength(1);
                expect(result.hiddenEdges!.g1[0].source).toBe('a');
            });

            it('should default hidden edge type to LR when type is not TB', () => {
                const input = {
                    hiddenEdges: {
                        g1: [{ source: 'a', target: 'b', id: 'he1', type: 'UNKNOWN' }],
                    },
                };
                const result = normalizeWorkflowJSON(input);
                expect(result.hiddenEdges!.g1[0].type).toBe('LR');
            });

            it('should set hidden edge type to TB when type is TB', () => {
                const input = {
                    hiddenEdges: {
                        g1: [{ source: 'a', target: 'b', id: 'he1', type: 'TB' }],
                    },
                };
                expect(normalizeWorkflowJSON(input).hiddenEdges!.g1[0].type).toBe('TB');
            });

            it('should preserve hidden edge label with trim', () => {
                const input = {
                    hiddenEdges: {
                        g1: [{ source: 'a', target: 'b', id: 'he1', type: 'TB', label: '  tunnel  ' }],
                    },
                };
                expect(normalizeWorkflowJSON(input).hiddenEdges!.g1[0].label).toBe('tunnel');
            });

            it('should omit hiddenEdges when there are no valid entries', () => {
                const input = {
                    hiddenEdges: {
                        g1: [null, 42, { missing: 'source' }],
                    },
                };
                expect(normalizeWorkflowJSON(input).hiddenEdges).toBeUndefined();
            });

            it('should generate synthetic id for hidden edge without id', () => {
                const input = {
                    hiddenEdges: {
                        g1: [{ source: 'a', target: 'b' }],
                    },
                };
                const edge = normalizeWorkflowJSON(input).hiddenEdges!.g1[0];
                expect(typeof edge.id).toBe('string');
                expect(edge.id.length).toBeGreaterThan(0);
            });
        });

        // ---- Round-trip stability -----------------------------------------------
        describe('round-trip stability', () => {
            it('normalising an already-normalised workflow should produce an identical result', () => {
                const validWorkflow: LegacyWorkflowJSON = {
                    nodes: [
                        { id: 'a', type: 'system', position: { x: 10, y: 20 }, data: { label: 'A' } },
                        { id: 'b', type: 'container', position: { x: 100, y: 200 }, data: { label: 'B' } },
                    ],
                    connections: {
                        a: [{ 'dest-node': 'b', index: 0, sourceHandle: 'right', targetHandle: 'left' }],
                    },
                    stickyNotes: [{ id: 's1', position: { x: 5, y: 5 }, text: 'note' }],
                    meta: { canvas: { zoom: 0.8, pan: { x: 50, y: 30 } } },
                };

                const first = normalizeWorkflowJSON(validWorkflow);
                const second = normalizeWorkflowJSON(first);
                expect(second).toEqual(first);
            });
        });
    });
});
