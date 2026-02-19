import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    saveDraftLocally,
    loadDraftLocally,
    clearDraftLocally,
} from './smartAutosave';
import type { WorkflowJSON } from '../types/workflow';

// ---------------------------------------------------------------------------
// The non-hook pure functions are what we can test in a unit style.
// The useSmartAutosave hook involves React lifecycle — those need RTL or
// a similar approach. Here we focus on the localStorage-based draft helpers.
// ---------------------------------------------------------------------------

const LOCAL_STORAGE_KEY = 'workflow_draft';

function buildWorkflow(overrides: Partial<WorkflowJSON> = {}): WorkflowJSON {
    return {
        nodes: [],
        connections: {},
        stickyNotes: [],
        meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
        ...overrides,
    };
}

describe('smartAutosave — draft helpers', () => {
    beforeEach(() => {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
    });
    afterEach(() => {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
    });

    describe('saveDraftLocally', () => {
        it('should persist a workflow draft to localStorage under the project id', () => {
            const wf = buildWorkflow({ nodes: [{ id: 'a', type: 'default', position: { x: 0, y: 0 }, data: { label: 'A' } }] });
            saveDraftLocally('proj1', wf);

            const raw = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!);
            expect(raw.proj1).toBeDefined();
            expect(raw.proj1.nodes).toHaveLength(1);
            expect(typeof raw.proj1.timestamp).toBe('number');
        });

        it('should overwrite a previous draft for the same project', () => {
            saveDraftLocally('proj1', buildWorkflow());
            saveDraftLocally('proj1', buildWorkflow({
                nodes: [{ id: 'x', type: 'default', position: { x: 0, y: 0 }, data: { label: 'X' } }],
            }));

            const raw = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!);
            expect(raw.proj1.nodes).toHaveLength(1);
            expect(raw.proj1.nodes[0].id).toBe('x');
        });

        it('should preserve drafts for different projects', () => {
            saveDraftLocally('proj1', buildWorkflow());
            saveDraftLocally('proj2', buildWorkflow());

            const raw = JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY)!);
            expect(Object.keys(raw)).toContain('proj1');
            expect(Object.keys(raw)).toContain('proj2');
        });
    });

    describe('loadDraftLocally', () => {
        it('should return the saved draft for an existing project', () => {
            const wf = buildWorkflow({ nodes: [{ id: 'n', type: 'default', position: { x: 1, y: 2 }, data: { label: 'N' } }] });
            saveDraftLocally('proj1', wf);

            const loaded = loadDraftLocally('proj1');
            expect(loaded).not.toBeNull();
            expect(loaded!.nodes).toHaveLength(1);
        });

        it('should return null when no draft exists for the project', () => {
            expect(loadDraftLocally('nonexistent')).toBeNull();
        });

        it('should return null when localStorage is empty', () => {
            expect(loadDraftLocally('anything')).toBeNull();
        });

        it('should return null when localStorage contains invalid JSON', () => {
            localStorage.setItem(LOCAL_STORAGE_KEY, 'INVALID_JSON');
            expect(loadDraftLocally('proj1')).toBeNull();
        });
    });

    describe('clearDraftLocally', () => {
        it('should remove the draft for the specified project', () => {
            saveDraftLocally('proj1', buildWorkflow());
            saveDraftLocally('proj2', buildWorkflow());

            clearDraftLocally('proj1');

            expect(loadDraftLocally('proj1')).toBeNull();
            expect(loadDraftLocally('proj2')).not.toBeNull();
        });

        it('should handle clearing a non-existent project gracefully', () => {
            expect(() => clearDraftLocally('nonexistent')).not.toThrow();
        });
    });
});
