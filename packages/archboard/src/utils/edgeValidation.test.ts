import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sanitizeEdges, sanitizeWorkflow } from './edgeValidation';
import type { Edge } from '@xyflow/react';
import type { AppNode, LegacyWorkflowJSON } from '../types/workflow';

// ---------------------------------------------------------------------------
// Helpers — tiny node/edge factory functions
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

function makeEdge(
    id: string,
    source: string,
    target: string,
    overrides: Partial<Edge> = {}
): Edge {
    return {
        id,
        source,
        target,
        ...overrides,
    } as Edge;
}

describe('edgeValidation', () => {
    // -------------------------------------------------------------------------
    // sanitizeEdges
    // -------------------------------------------------------------------------
    describe('sanitizeEdges', () => {
        const nodeA = makeNode('a');
        const nodeB = makeNode('b');
        const nodes: AppNode[] = [nodeA, nodeB];

        // Suppress console.warn in tests (the function logs warnings for invalid edges)
        beforeEach(() => {
            vi.spyOn(console, 'warn').mockImplementation(() => { });
        });
        afterEach(() => {
            vi.restoreAllMocks();
        });

        // ---- Valid edges survive --------------------------------------------------
        it('should keep an edge when both source and target nodes exist and handles are valid', () => {
            const edge = makeEdge('e1', 'a', 'b', {
                sourceHandle: 'right',
                targetHandle: 'left',
            });
            const result = sanitizeEdges([edge], nodes);
            expect(result).toHaveLength(1);
            expect(result[0].id).toBe('e1');
        });

        it('should keep edges without explicit handles (handles are optional)', () => {
            const edge = makeEdge('e1', 'a', 'b');
            const result = sanitizeEdges([edge], nodes);
            expect(result).toHaveLength(1);
        });

        it('should keep edges with bottom/top handles (vertical TB flow)', () => {
            const edge = makeEdge('e1', 'a', 'b', {
                sourceHandle: 'bottom',
                targetHandle: 'top',
            });
            expect(sanitizeEdges([edge], nodes)).toHaveLength(1);
        });

        // ---- Missing nodes -------------------------------------------------------
        it('should remove an edge whose source node does not exist', () => {
            const edge = makeEdge('e1', 'missing', 'b');
            const result = sanitizeEdges([edge], nodes);
            expect(result).toHaveLength(0);
        });

        it('should remove an edge whose target node does not exist', () => {
            const edge = makeEdge('e1', 'a', 'missing');
            const result = sanitizeEdges([edge], nodes);
            expect(result).toHaveLength(0);
        });

        it('should remove an edge where both source and target nodes are missing', () => {
            const edge = makeEdge('e1', 'missing1', 'missing2');
            const result = sanitizeEdges([edge], nodes);
            expect(result).toHaveLength(0);
        });

        // ---- Invalid handle IDs --------------------------------------------------
        it('should remove an edge with an invalid sourceHandle', () => {
            const edge = makeEdge('e1', 'a', 'b', { sourceHandle: 'invalid' });
            expect(sanitizeEdges([edge], nodes)).toHaveLength(0);
        });

        it('should remove an edge with an invalid targetHandle', () => {
            const edge = makeEdge('e1', 'a', 'b', { targetHandle: 'invalid' });
            expect(sanitizeEdges([edge], nodes)).toHaveLength(0);
        });

        // ---- Bidirectional same-axis handles -------------------------------------
        it('should keep edges with left/right handles (reverse horizontal LR flow)', () => {
            const edge = makeEdge('e1', 'a', 'b', {
                sourceHandle: 'left',
                targetHandle: 'right',
            });
            expect(sanitizeEdges([edge], nodes)).toHaveLength(1);
        });

        it('should keep edges with top/bottom handles (reverse vertical TB flow)', () => {
            const edge = makeEdge('e1', 'a', 'b', {
                sourceHandle: 'top',
                targetHandle: 'bottom',
            });
            expect(sanitizeEdges([edge], nodes)).toHaveLength(1);
        });

        it('should keep edges with same-side horizontal handles (left -> left)', () => {
            const edge = makeEdge('e1', 'a', 'b', {
                sourceHandle: 'left-source',
                targetHandle: 'left',
            });
            expect(sanitizeEdges([edge], nodes)).toHaveLength(1);
        });

        it('should keep edges with same-side horizontal handles (right -> right)', () => {
            const edge = makeEdge('e1', 'a', 'b', {
                sourceHandle: 'right',
                targetHandle: 'right-target',
            });
            expect(sanitizeEdges([edge], nodes)).toHaveLength(1);
        });

        it('should keep mixed-axis handles (left -> top)', () => {
            const edge = makeEdge('e1', 'a', 'b', {
                sourceHandle: 'left',
                targetHandle: 'top',
            });
            expect(sanitizeEdges([edge], nodes)).toHaveLength(1);
        });

        // ---- Batch behavior -------------------------------------------------------
        it('should keep valid edges while removing invalid ones from the same batch', () => {
            const validEdge = makeEdge('valid', 'a', 'b', {
                sourceHandle: 'right',
                targetHandle: 'left',
            });
            const invalidEdge = makeEdge('invalid', 'a', 'nonexistent');
            const result = sanitizeEdges([validEdge, invalidEdge], nodes);
            expect(result).toHaveLength(1);
            expect(result[0].id).toBe('valid');
        });

        it('should return an empty array when given an empty edge list', () => {
            expect(sanitizeEdges([], nodes)).toEqual([]);
        });

        // ---- No mutation --------------------------------------------------------
        it('should not mutate the original edges array', () => {
            const original = [makeEdge('e1', 'a', 'missing')];
            const copy = [...original];
            sanitizeEdges(original, nodes);
            expect(original).toEqual(copy);
        });
    });

    // -------------------------------------------------------------------------
    // sanitizeWorkflow (currently pass-through, but test the contract)
    // -------------------------------------------------------------------------
    describe('sanitizeWorkflow', () => {
        it('should return the workflow unchanged (current implementation is pass-through)', () => {
            const workflow: LegacyWorkflowJSON = {
                nodes: [],
                connections: {},
                stickyNotes: [],
                meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
            };
            const result = sanitizeWorkflow(workflow);
            expect(result).toBe(workflow); // identity—same reference expected
        });
    });
});
