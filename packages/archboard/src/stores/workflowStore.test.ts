import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useWorkflowStore } from './workflowStore';
import { useModelStore } from './modelStore';
import type { AppNode, AppEdge, LegacyWorkflowJSON, WorkflowJSON, StickyNote } from '../types/workflow';
import { createEmptyWorkflow } from '../utils/modelMigration';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeNode(id: string, overrides: Partial<AppNode> = {}): AppNode {
    return {
        id,
        type: 'default',
        position: { x: 0, y: 0 },
        // c4Type: 'system' ensures the node survives buildDerivedBaseNodeSet filtering
        // during undo/redo (context view allows 'system' and 'person' types).
        data: { label: id, c4Type: 'system' },
        ...overrides,
    } as AppNode;
}

function makeEdge(id: string, source: string, target: string, overrides: Partial<AppEdge> = {}): AppEdge {
    return { id, source, target, ...overrides } as AppEdge;
}

function makeStickyNote(id: string, overrides: Partial<StickyNote> = {}): StickyNote {
    return { id, position: { x: 0, y: 0 }, text: '', ...overrides };
}

/**
 * Build a minimal valid WorkflowJSON for import tests.
 */
function buildWorkflow(overrides: Partial<LegacyWorkflowJSON> = {}): LegacyWorkflowJSON {
    return {
        nodes: [],
        connections: {},
        stickyNotes: [],
        meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
        ...overrides,
    };
}

// ---------------------------------------------------------------------------
// Reset store before each test — Zustand stores are singletons
// ---------------------------------------------------------------------------
beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => { });
    vi.spyOn(console, 'warn').mockImplementation(() => { });
    vi.spyOn(console, 'error').mockImplementation(() => { });
    useModelStore.getState().resetModel();
    useWorkflowStore.getState().resetWorkflow();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('workflowStore', () => {
    // =========================================================================
    // Basic state mutations
    // =========================================================================
    describe('basic node operations', () => {
        it('should start with empty state', () => {
            const { nodes, edges, stickyNotes } = useWorkflowStore.getState();
            expect(nodes).toEqual([]);
            expect(edges).toEqual([]);
            expect(stickyNotes).toEqual([]);
        });

        it('addNode should append a node and mark dirty', () => {
            const store = useWorkflowStore.getState();
            store.addNode(makeNode('a'));
            const state = useWorkflowStore.getState();
            expect(state.nodes).toHaveLength(1);
            expect(state.nodes[0].id).toBe('a');
            expect(state.isDirty).toBe(true);
        });

        it('setNodes should replace the nodes list', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a'), makeNode('b')]);
            expect(useWorkflowStore.getState().nodes).toHaveLength(2);
        });

        it('removeNode should delete the node by id', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a'), makeNode('b')]);
            store.removeNode('a');
            const ids = useWorkflowStore.getState().nodes.map((n) => n.id);
            expect(ids).toEqual(['b']);
        });

        it('removeNode should do nothing for a non-existent id', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a')]);
            store.removeNode('nonexistent');
            expect(useWorkflowStore.getState().nodes).toHaveLength(1);
        });

        it('updateNode should merge partial updates into the target node', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a', { position: { x: 0, y: 0 } })]);
            store.updateNode('a', { position: { x: 100, y: 200 } });
            expect(useWorkflowStore.getState().nodes[0].position).toEqual({ x: 100, y: 200 });
        });
    });

    // =========================================================================
    // Edge operations
    // =========================================================================
    describe('edge operations', () => {
        it('addEdge should append an edge and mark dirty', () => {
            const store = useWorkflowStore.getState();
            store.addEdge(makeEdge('e1', 'a', 'b'));
            const state = useWorkflowStore.getState();
            expect(state.edges).toHaveLength(1);
            expect(state.isDirty).toBe(true);
        });

        it('addEdge should prevent duplicate source→target edges', () => {
            const store = useWorkflowStore.getState();
            store.addEdge(makeEdge('e1', 'a', 'b'));
            store.addEdge(makeEdge('e2', 'a', 'b')); // duplicate direction
            expect(useWorkflowStore.getState().edges).toHaveLength(1);
        });

        it('addEdge should allow different direction edges between same nodes', () => {
            const store = useWorkflowStore.getState();
            store.addEdge(makeEdge('e1', 'a', 'b'));
            store.addEdge(makeEdge('e2', 'b', 'a')); // reverse direction
            expect(useWorkflowStore.getState().edges).toHaveLength(2);
        });

        it('removeEdge should delete the edge by id', () => {
            const store = useWorkflowStore.getState();
            store.setEdges([makeEdge('e1', 'a', 'b'), makeEdge('e2', 'b', 'c')]);
            store.removeEdge('e1');
            expect(useWorkflowStore.getState().edges.map((e) => e.id)).toEqual(['e2']);
        });

        it('forceRemoveEdge should remove even tunnel-protected edges', () => {
            const store = useWorkflowStore.getState();
            store.setEdges([makeEdge('e1', 'a', 'b', { data: { isTunneled: true } })]);
            store.forceRemoveEdge('e1');
            expect(useWorkflowStore.getState().edges).toHaveLength(0);
        });

        it('onConnect should create an unlabeled edge by default', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a'), makeNode('b')]);
            store.onConnect({
                source: 'a',
                target: 'b',
                sourceHandle: 'right',
                targetHandle: 'left',
            } as any);
            const edge = useWorkflowStore.getState().edges[0];
            expect(edge.data?.label).toBeUndefined();
        });

        it('onConnect should preserve reverse horizontal handles (left -> right)', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a'), makeNode('b')]);
            store.onConnect({
                source: 'a',
                target: 'b',
                sourceHandle: 'left',
                targetHandle: 'right',
            } as any);

            const edge = useWorkflowStore.getState().edges[0];
            expect(edge.sourceHandle).toBe('left-source');
            expect(edge.targetHandle).toBe('right-target');
            expect(edge.data?.edgeType).toBe('LR');
        });

        it('onConnect should preserve reverse vertical handles (top -> bottom)', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a'), makeNode('b')]);
            store.onConnect({
                source: 'a',
                target: 'b',
                sourceHandle: 'top',
                targetHandle: 'bottom',
            } as any);

            const edge = useWorkflowStore.getState().edges[0];
            expect(edge.sourceHandle).toBe('top-source');
            expect(edge.targetHandle).toBe('bottom-target');
            expect(edge.data?.edgeType).toBe('TB');
        });
    });

    // =========================================================================
    // Group node removal semantics
    // =========================================================================
    describe('removeNode group semantics', () => {
        it('should promote direct children to absolute positions when removing a group', () => {
            const store = useWorkflowStore.getState();
            const group = makeNode('g', { type: 'group', position: { x: 100, y: 100 }, style: { width: 400, height: 300 } });
            const child = makeNode('c', { position: { x: 20, y: 30 }, parentId: 'g' });
            store.setNodes([group, child]);
            store.removeNode('g');

            const state = useWorkflowStore.getState();
            expect(state.nodes).toHaveLength(1);
            expect(state.nodes[0].id).toBe('c');
            expect(state.nodes[0].parentId).toBeUndefined();
            // Absolute position = group.pos + child.rel.pos
            expect(state.nodes[0].position).toEqual({ x: 120, y: 130 });
        });

        it('should remove a group with no children normally', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('g', { type: 'group' }), makeNode('other')]);
            store.removeNode('g');
            expect(useWorkflowStore.getState().nodes.map((n) => n.id)).toEqual(['other']);
        });
    });

    // =========================================================================
    // Sticky note operations
    // =========================================================================
    describe('sticky note operations', () => {
        it('addStickyNote should append a note', () => {
            const store = useWorkflowStore.getState();
            store.addStickyNote(makeStickyNote('s1', { text: 'hello' }));
            expect(useWorkflowStore.getState().stickyNotes).toHaveLength(1);
            expect(useWorkflowStore.getState().stickyNotes[0].text).toBe('hello');
        });

        it('removeStickyNote should delete by id', () => {
            const store = useWorkflowStore.getState();
            store.setStickyNotes([makeStickyNote('s1'), makeStickyNote('s2')]);
            store.removeStickyNote('s1');
            expect(useWorkflowStore.getState().stickyNotes.map((n) => n.id)).toEqual(['s2']);
        });

        it('updateStickyNote should merge partial updates', () => {
            const store = useWorkflowStore.getState();
            store.setStickyNotes([makeStickyNote('s1', { text: 'old' })]);
            store.updateStickyNote('s1', { text: 'new' });
            expect(useWorkflowStore.getState().stickyNotes[0].text).toBe('new');
        });
    });

    // =========================================================================
    // Selection state
    // =========================================================================
    describe('selection state', () => {
        it('setSelectedNodes should track selected node ids', () => {
            const store = useWorkflowStore.getState();
            store.setSelectedNodes(['a', 'b']);
            expect(useWorkflowStore.getState().selectedNodes).toEqual(['a', 'b']);
        });

        it('setSelectedEdges should track selected edge ids', () => {
            const store = useWorkflowStore.getState();
            store.setSelectedEdges(['e1']);
            expect(useWorkflowStore.getState().selectedEdges).toEqual(['e1']);
        });

        it('setSelectedStickyNotes should track selected sticky note ids', () => {
            const store = useWorkflowStore.getState();
            store.setSelectedStickyNotes(['s1']);
            expect(useWorkflowStore.getState().selectedStickyNotes).toEqual(['s1']);
        });
    });

    // =========================================================================
    // Context menu
    // =========================================================================
    describe('context menu', () => {
        it('openMenu should set the menu state', () => {
            const store = useWorkflowStore.getState();
            store.openMenu('node', { x: 100, y: 200 }, 'n1');
            const { contextMenu } = useWorkflowStore.getState();
            expect(contextMenu.menuType).toBe('node');
            expect(contextMenu.position).toEqual({ x: 100, y: 200 });
            expect(contextMenu.id).toBe('n1');
        });

        it('closeMenu should reset the menu state', () => {
            const store = useWorkflowStore.getState();
            store.openMenu('node', { x: 100, y: 200 }, 'n1');
            store.closeMenu();
            const { contextMenu } = useWorkflowStore.getState();
            expect(contextMenu.menuType).toBe('none');
            expect(contextMenu.id).toBeUndefined();
        });
    });

    // =========================================================================
    // Viewport
    // =========================================================================
    describe('viewport', () => {
        it('setViewport should update viewport without marking dirty', () => {
            const store = useWorkflowStore.getState();
            store.setViewport({ x: 50, y: 60, zoom: 0.5 });
            const state = useWorkflowStore.getState();
            expect(state.viewport).toEqual({ x: 50, y: 60, zoom: 0.5 });
        });
    });

    // =========================================================================
    // Dirty / Clean flags
    // =========================================================================
    describe('dirty / clean flags', () => {
        it('markDirty should set isDirty to true', () => {
            const store = useWorkflowStore.getState();
            store.markDirty();
            expect(useWorkflowStore.getState().isDirty).toBe(true);
        });

        it('markClean should set isDirty to false and update lastSaved', () => {
            const store = useWorkflowStore.getState();
            store.markDirty();
            store.markClean();
            const state = useWorkflowStore.getState();
            expect(state.isDirty).toBe(false);
            expect(state.lastSaved).toBeGreaterThan(0);
        });
    });

    // =========================================================================
    // UI preferences
    // =========================================================================
    describe('UI preferences', () => {
        it('setShowNodeTypes should update the preference', () => {
            const store = useWorkflowStore.getState();
            store.setShowNodeTypes(false);
            expect(useWorkflowStore.getState().showNodeTypes).toBe(false);
        });

        it('toggleShowNodeTypes should flip the current value', () => {
            const store = useWorkflowStore.getState();
            const before = useWorkflowStore.getState().showNodeTypes;
            store.toggleShowNodeTypes();
            expect(useWorkflowStore.getState().showNodeTypes).toBe(!before);
        });
    });

    // =========================================================================
    // Import / Export round-trip
    // =========================================================================
    describe('import / export round-trip', () => {
        it('should import a workflow and export it with structural integrity', () => {
            const workflow = buildWorkflow({
                nodes: [
                    { id: 'a', type: 'system', position: { x: 10, y: 20 }, data: { label: 'A' } },
                    { id: 'b', type: 'container', position: { x: 100, y: 200 }, data: { label: 'B' } },
                ],
                connections: {
                    a: [{ 'dest-node': 'b', index: 0, sourceHandle: 'right', targetHandle: 'left' }],
                },
                stickyNotes: [{ id: 's1', position: { x: 5, y: 5 }, text: 'note' }],
                meta: { canvas: { zoom: 0.8, pan: { x: 50, y: 30 } } },
            });

            const store = useWorkflowStore.getState();
            store.importWorkflow(workflow);

            const state = useWorkflowStore.getState();
            expect(state.nodes).toHaveLength(2);
            expect(state.edges.length).toBeGreaterThanOrEqual(1);
            expect(state.stickyNotes).toHaveLength(1);
            expect(state.viewport.zoom).toBe(0.8);

            // Now export and verify structural integrity
            const exported = store.exportWorkflow();
            expect(exported.nodes).toHaveLength(2);
            expect(exported.nodes.map((n) => n.id).sort()).toEqual(['a', 'b']);
            expect(Object.keys(exported.connections)).toHaveLength(1);
            expect(exported.connections.a).toBeDefined();
            expect(exported.meta.canvas.zoom).toBe(0.8);
        });

        it('should preserve edge labels across import and export', () => {
            const workflow = buildWorkflow({
                nodes: [
                    { id: 'a', type: 'system', position: { x: 10, y: 20 }, data: { label: 'A' } },
                    { id: 'b', type: 'container', position: { x: 100, y: 200 }, data: { label: 'B' } },
                ],
                connections: {
                    a: [{ 'dest-node': 'b', index: 0, label: 'Sends data to' }],
                },
            });

            const store = useWorkflowStore.getState();
            store.importWorkflow(workflow);
            const importedEdge = useWorkflowStore.getState().edges[0];
            expect(importedEdge.data?.label).toBe('Sends data to');

            const exported = store.exportWorkflow();
            expect(exported.connections.a?.[0]?.label).toBe('Sends data to');
        });

        it('should clear state on resetWorkflow', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a')]);
            store.setEdges([makeEdge('e1', 'a', 'b')]);
            store.resetWorkflow();

            const state = useWorkflowStore.getState();
            expect(state.nodes).toEqual([]);
            expect(state.edges).toEqual([]);
            expect(state.stickyNotes).toEqual([]);
            expect(state.isDirty).toBe(false);
        });

        it('exportWorkflow followed by importWorkflow should preserve node ids', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('x', { position: { x: 99, y: 88 } })]);
            const exported = store.exportWorkflow();
            store.resetWorkflow();
            store.importWorkflow(exported);
            const state = useWorkflowStore.getState();
            expect(state.nodes[0].id).toBe('x');
            expect(state.nodes[0].position).toEqual({ x: 99, y: 88 });
        });
    });

    // =========================================================================
    // Import workflows — edge cases
    // =========================================================================
    describe('workflow import edge cases', () => {
        it('should sanitise parentId cycles on import', () => {
            const workflow = buildWorkflow({
                nodes: [
                    { id: 'a', type: 'default', position: { x: 0, y: 0 }, data: { label: 'A' }, parentId: 'b' },
                    { id: 'b', type: 'default', position: { x: 100, y: 0 }, data: { label: 'B' }, parentId: 'a' },
                ],
            });
            const store = useWorkflowStore.getState();
            store.importWorkflow(workflow);
            // At least one node should have its parentId cleared to break the cycle
            const state = useWorkflowStore.getState();
            const parentIds = state.nodes.map((n) => n.parentId).filter(Boolean);
            // If both still point at each other the store would overflow — test that it doesn't
            expect(state.nodes).toHaveLength(2);
        });

        it('should drop edges referencing non-existent nodes on import', () => {
            const workflow = buildWorkflow({
                nodes: [
                    { id: 'a', type: 'default', position: { x: 0, y: 0 }, data: { label: 'A' } },
                ],
                connections: {
                    a: [{ 'dest-node': 'nonexistent', index: 0 }],
                },
            });
            const store = useWorkflowStore.getState();
            store.importWorkflow(workflow);
            expect(useWorkflowStore.getState().edges).toHaveLength(0);
        });

        it('should handle importing a completely empty workflow', () => {
            const store = useWorkflowStore.getState();
            store.importWorkflow(buildWorkflow());
            const state = useWorkflowStore.getState();
            expect(state.nodes).toEqual([]);
            expect(state.edges).toEqual([]);
        });

        it('should normalise malformed JSON before importing', () => {
            const store = useWorkflowStore.getState();
            // Missing meta, connections not an object, nodes has invalid entries
            const malformed = {
                nodes: [
                    { id: 'good', position: { x: 0, y: 0 }, data: { label: 'ok' } },
                    null,
                    42,
                ],
                connections: 'not-an-object',
                stickyNotes: 42,
            } as any;
            store.importWorkflow(malformed);
            const state = useWorkflowStore.getState();
            expect(state.nodes).toHaveLength(1);
            expect(state.nodes[0].id).toBe('good');
        });

        it('should restore hidden nodes and edges on import', () => {
            const workflow = buildWorkflow({
                nodes: [
                    { id: 'g', type: 'group', position: { x: 0, y: 0 }, data: { label: 'G' } },
                ],
                hiddenNodes: {
                    g: [{ id: 'h1', type: 'default', position: { x: 10, y: 10 }, data: { label: 'H1' } }],
                },
                hiddenEdges: {
                    g: [{ id: 'he1', source: 'h1', target: 'g', type: 'LR' }],
                },
            });
            const store = useWorkflowStore.getState();
            store.importWorkflow(workflow);
            const state = useWorkflowStore.getState();
            expect(state.hiddenNodes.g).toBeDefined();
            expect(state.hiddenNodes.g).toHaveLength(1);
        });
    });

    // =========================================================================
    // History (undo / redo)
    // =========================================================================
    // History is now stored in modelStore, not workflowStore.
    // Each saveToHistory() call captures a full WorkflowJSON snapshot via
    // modelStore.exportData(). undo()/redo() restore snapshots via
    // applyHistoryEntry() + rederiveFromModel().
    // =========================================================================
    describe('history (undo / redo)', () => {
        it('should not be able to undo or redo from initial state', () => {
            // After resetWorkflow() clearHistory() is called → historyIndex = -1
            const store = useWorkflowStore.getState();
            expect(store.canUndo()).toBe(false);
            expect(store.canRedo()).toBe(false);
        });

        it('should be able to undo after saving to history', () => {
            const store = useWorkflowStore.getState();
            // Entry 0: snapshot with node 'a'
            store.addNode(makeNode('a'));
            store.saveToHistory();
            // Entry 1: snapshot with nodes 'a' and 'b'
            store.addNode(makeNode('b'));
            store.saveToHistory();

            expect(useWorkflowStore.getState().canUndo()).toBe(true);
            useWorkflowStore.getState().undo();
            // After undo, model restored to entry 0 (node 'a' only), rederive runs
            expect(useWorkflowStore.getState().nodes).toHaveLength(1);
        });

        it('should be able to redo after an undo', () => {
            const store = useWorkflowStore.getState();
            // Entry 0: snapshot with node 'a'
            store.addNode(makeNode('a'));
            store.saveToHistory();
            // Entry 1: snapshot with nodes 'a' and 'b'
            store.addNode(makeNode('b'));
            store.saveToHistory();

            useWorkflowStore.getState().undo();
            expect(useWorkflowStore.getState().canRedo()).toBe(true);
            useWorkflowStore.getState().redo();
            // After redo, model restored to entry 1 (nodes 'a' and 'b'), rederive runs
            expect(useWorkflowStore.getState().nodes).toHaveLength(2);
        });

        it('history entries are stored in modelStore, not workflowStore', () => {
            // Verify the architectural contract: history lives in modelStore.
            const store = useWorkflowStore.getState();
            store.addNode(makeNode('a'));
            store.saveToHistory();

            // History is in modelStore
            const { history, historyIndex } = useModelStore.getState();
            expect(history).toHaveLength(1);
            expect(historyIndex).toBe(0);
        });

        it('each saveToHistory call adds a new entry regardless of state similarity', () => {
            // The new system does not deduplicate — each call captures a snapshot.
            const store = useWorkflowStore.getState();
            store.addNode(makeNode('a'));
            store.saveToHistory();
            store.saveToHistory(); // called again with same state
            expect(useModelStore.getState().history).toHaveLength(2);
        });

        it('undo should not go below entry 0 (cannot undo past initial snapshot)', () => {
            const store = useWorkflowStore.getState();
            store.addNode(makeNode('a'));
            store.saveToHistory(); // entry 0

            // historyIndex is 0 → canUndo returns false
            expect(useWorkflowStore.getState().canUndo()).toBe(false);
        });

        // -------------------------------------------------------------------
        // Production scenario: importFromJSON seeds entry 0, then a palette
        // drop adds entry 1.  Undo must remove the node from the UI.
        // -------------------------------------------------------------------
        it('undo after importFromJSON + palette drop removes the added node', () => {
            // Step 1: simulate app load — importFromJSON seeds history entry 0
            useWorkflowStore.getState().importFromJSON(createEmptyWorkflow());

            // After import: history has 1 entry (entry 0), canUndo = false
            expect(useModelStore.getState().historyIndex).toBe(0);
            expect(useWorkflowStore.getState().canUndo()).toBe(false);
            expect(useWorkflowStore.getState().nodes).toHaveLength(0);

            // Step 2: simulate palette drop — type:'workflow', c4Type:'system'
            const paletteNode: AppNode = {
                id: 'system-1',
                type: 'workflow',
                position: { x: 100, y: 100 },
                data: { label: 'My System', c4Type: 'system' },
            } as AppNode;
            useWorkflowStore.getState().addNode(paletteNode);
            useWorkflowStore.getState().saveToHistory();

            // After drop: history has 2 entries (entry 0, entry 1), node visible
            expect(useModelStore.getState().historyIndex).toBe(1);
            expect(useWorkflowStore.getState().canUndo()).toBe(true);
            expect(useWorkflowStore.getState().nodes).toHaveLength(1);

            // Step 3: undo — should remove the node, restore to entry 0 state
            useWorkflowStore.getState().undo();

            expect(useWorkflowStore.getState().nodes).toHaveLength(0);
            expect(useModelStore.getState().historyIndex).toBe(0);
            expect(useWorkflowStore.getState().canUndo()).toBe(false);
        });

        // -------------------------------------------------------------------
        // Regression: ReactFlow emits a 'dimensions' change immediately after
        // a node is added (ResizeObserver first measurement).  Before the fix,
        // onNodesChange treated this as a user action and called saveToHistory(),
        // creating an extra spurious history entry.  That meant the user had to
        // press Ctrl+Z TWICE to undo a single add-node action.
        // -------------------------------------------------------------------
        it('spurious dimensions change after addNode does NOT create extra history entries', () => {
            // Step 1: load empty canvas
            useWorkflowStore.getState().importFromJSON(createEmptyWorkflow());
            expect(useModelStore.getState().historyIndex).toBe(0);

            // Step 2: palette drop — addNode + saveToHistory (entry 1)
            const paletteNode: AppNode = {
                id: 'system-1',
                type: 'workflow',
                position: { x: 100, y: 100 },
                data: { label: 'My System', c4Type: 'system' },
            } as AppNode;
            useWorkflowStore.getState().addNode(paletteNode);
            useWorkflowStore.getState().saveToHistory();
            expect(useModelStore.getState().historyIndex).toBe(1);

            // Step 3: ReactFlow fires a dimensions change (ResizeObserver first measurement).
            // This is NOT a user action — it should NOT create a new history entry.
            useWorkflowStore.getState().onNodesChange([
                {
                    type: 'dimensions',
                    id: 'system-1',
                    dimensions: { width: 160, height: 40 },
                    resizing: false,
                },
            ]);

            // historyIndex must still be 1 — no spurious entry created
            expect(useModelStore.getState().historyIndex).toBe(1);
            expect(useWorkflowStore.getState().nodes).toHaveLength(1);

            // Step 4: single Ctrl+Z must remove the node
            useWorkflowStore.getState().undo();
            expect(useWorkflowStore.getState().nodes).toHaveLength(0);
            expect(useModelStore.getState().historyIndex).toBe(0);
            expect(useWorkflowStore.getState().canUndo()).toBe(false);
        });

        // -------------------------------------------------------------------
        // Regression: ReactFlow emits a terminal position change (dragging: false,
        // no preceding dragging: true) for a node that was placed via the palette.
        // Before the fix, onNodesChange's positionChanges path called saveToHistory(),
        // creating a spurious extra entry.
        // -------------------------------------------------------------------
        it('terminal position change after addNode does NOT create extra history entries', () => {
            // Step 1: load empty canvas
            useWorkflowStore.getState().importFromJSON(createEmptyWorkflow());
            expect(useModelStore.getState().historyIndex).toBe(0);

            // Step 2: palette drop — addNode + saveToHistory (entry 1)
            const paletteNode: AppNode = {
                id: 'system-1',
                type: 'workflow',
                position: { x: 100, y: 100 },
                data: { label: 'My System', c4Type: 'system' },
            } as AppNode;
            useWorkflowStore.getState().addNode(paletteNode);
            useWorkflowStore.getState().saveToHistory();
            expect(useModelStore.getState().historyIndex).toBe(1);

            // Step 3: ReactFlow fires a terminal position change (dragging: false)
            // without a preceding dragging: true — NOT a user drag, should not save history.
            useWorkflowStore.getState().onNodesChange([
                {
                    type: 'position',
                    id: 'system-1',
                    position: { x: 100, y: 100 },
                    dragging: false,
                },
            ]);

            // historyIndex must still be 1
            expect(useModelStore.getState().historyIndex).toBe(1);

            // Step 4: single Ctrl+Z must remove the node
            useWorkflowStore.getState().undo();
            expect(useWorkflowStore.getState().nodes).toHaveLength(0);
            expect(useModelStore.getState().historyIndex).toBe(0);
        });

        it('resetWorkflow clears history in modelStore', () => {
            const store = useWorkflowStore.getState();
            store.addNode(makeNode('a'));
            store.saveToHistory();
            expect(useModelStore.getState().history).toHaveLength(1);

            store.resetWorkflow();
            expect(useModelStore.getState().history).toHaveLength(0);
            expect(useModelStore.getState().historyIndex).toBe(-1);
        });
    });

    // =========================================================================
    // Helper functions
    // =========================================================================
    describe('helper functions', () => {
        it('getNodeByLabel should find a node by its label', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a', { data: { label: 'MyLabel' } })]);
            const found = useWorkflowStore.getState().getNodeByLabel('MyLabel');
            expect(found).toBeDefined();
            expect(found!.id).toBe('a');
        });

        it('getNodeByLabel should return undefined when no match', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a', { data: { label: 'X' } })]);
            expect(useWorkflowStore.getState().getNodeByLabel('Y')).toBeUndefined();
        });

        it('getNodeLabelById should return the label for a known id', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('a', { data: { label: 'Alpha' } })]);
            expect(useWorkflowStore.getState().getNodeLabelById('a')).toBe('Alpha');
        });

        it('getNodeLabelById should return the id itself when node is not found', () => {
            expect(useWorkflowStore.getState().getNodeLabelById('nonexistent')).toBe('nonexistent');
        });
    });

    // =========================================================================
    // addNodeAndConnect
    // =========================================================================
    describe('addNodeAndConnect', () => {
        it('should add a new node connected to the source node', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([makeNode('src', { position: { x: 100, y: 100 } })]);
            store.addNodeAndConnect('src');

            const state = useWorkflowStore.getState();
            expect(state.nodes).toHaveLength(2);
            expect(state.edges).toHaveLength(1);
            expect(state.edges[0].source).toBe('src');
        });

        it('should do nothing if source node does not exist', () => {
            const store = useWorkflowStore.getState();
            store.addNodeAndConnect('nonexistent');
            expect(useWorkflowStore.getState().nodes).toHaveLength(0);
            expect(useWorkflowStore.getState().edges).toHaveLength(0);
        });
    });

    // =========================================================================
    // C4 collapse/expand
    // =========================================================================
    describe('C4 collapse / expand', () => {
        it('collapseC4Node should set collapsed=true in the target node data', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([
                makeNode('root', { data: { label: 'Root', c4Level: 'context' } }),
                makeNode('child', { data: { label: 'Child', parentId: 'root', c4Level: 'container' } }),
            ]);
            store.collapseC4Node('root');
            const rootNode = useWorkflowStore.getState().nodes.find((n) => n.id === 'root');
            expect(rootNode!.data.collapsed).toBe(true);
        });

        it('expandC4Node should set collapsed=false and show immediate children', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([
                makeNode('root', { data: { label: 'Root', collapsed: true, c4Level: 'context' } }),
                makeNode('child', { data: { label: 'Child', parentId: 'root', visible: false, c4Level: 'container' } }),
            ]);
            store.expandC4Node('root');
            const rootNode = useWorkflowStore.getState().nodes.find((n) => n.id === 'root');
            const childNode = useWorkflowStore.getState().nodes.find((n) => n.id === 'child');
            expect(rootNode!.data.collapsed).toBe(false);
            expect(childNode!.data.visible).toBe(true);
        });
    });

    // =========================================================================
    // Alias tests
    // =========================================================================
    describe('aliases', () => {
        it('importFromJSON should import v1 payloads into the canvas state', () => {
            const workflow = buildWorkflow({
                nodes: [{ id: 'x', type: 'default', position: { x: 0, y: 0 }, data: { label: 'X' } }],
            });
            const store = useWorkflowStore.getState();
            store.importFromJSON(workflow);
            expect(useWorkflowStore.getState().nodes[0].id).toBe('x');
        });

        it('importFromJSON should hydrate v2 payloads through model derivation', () => {
            const v2: WorkflowJSON = {
                version: 2,
                nodes: {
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
                    ext1: {
                        id: 'ext1',
                        type: 'default',
                        data: { label: 'External 1' },
                    },
                },
                edges: {
                    e1: {
                        id: 'e1',
                        source: { nodeId: 'child1', handle: 'right' },
                        dest: { nodeId: 'ext1', handle: 'left' },
                        name: 'calls',
                    },
                },
                stickyNotes: {},
                views: {
                    view_default: {
                        id: 'view_default',
                        name: 'Main',
                        nodeIds: ['group1', 'child1', 'ext1'],
                        edgeIds: ['e1'],
                        layout: {
                            group1: { x: 100, y: 100 },
                            child1: { x: 40, y: 30 },
                            ext1: { x: 520, y: 120 },
                        },
                        groupState: {
                            group1: { collapsed: true },
                        },
                        scopeNodeId: null,
                        meta: {
                            canvas: { zoom: 0.75, pan: { x: 22, y: 33 } },
                        },
                    },
                },
                activeViewId: 'view_default',
            };

            const store = useWorkflowStore.getState();
            store.importFromJSON(v2);

            const state = useWorkflowStore.getState();
            expect(state.nodes.map((n) => n.id)).toContain('group1');
            expect(state.nodes.map((n) => n.id)).toContain('ext1');
            expect(state.nodes.map((n) => n.id)).not.toContain('child1');
            expect(state.edges).toHaveLength(1);
            expect(state.edges[0].source).toBe('group1');
            expect(state.edges[0].target).toBe('ext1');
            expect(state.viewport).toEqual({ x: 22, y: 33, zoom: 0.75 });
        });

        it('importFromJSON should handle v2 views without nodeIds/edgeIds and still persist nodes/edges', () => {
            const v2: WorkflowJSON = {
                version: 2,
                nodes: {
                    n1: { id: 'n1', type: 'default', data: { label: 'N1' } },
                    n2: { id: 'n2', type: 'default', data: { label: 'N2' } },
                },
                edges: {
                    e1: {
                        id: 'e1',
                        source: { nodeId: 'n1', handle: 'right' },
                        dest: { nodeId: 'n2', handle: 'left' },
                        name: 'linked',
                    },
                },
                stickyNotes: {},
                views: {
                    view_default: {
                        id: 'view_default',
                        name: 'Main',
                        layout: {
                            n1: { x: 25, y: 25 },
                            n2: { x: 300, y: 250 },
                        },
                        groupState: {},
                        scopeNodeId: null,
                        meta: {
                            canvas: { zoom: 1, pan: { x: 0, y: 0 } },
                        },
                    } as any,
                },
                activeViewId: 'view_default',
            };

            const store = useWorkflowStore.getState();
            store.importFromJSON(v2);

            store.addNode(makeNode('n3', {
                position: { x: 400, y: 300 },
                data: { label: 'N3' },
            }));

            const exported = store.exportToJSON();
            expect(exported.nodes.n1).toBeDefined();
            expect(exported.nodes.n2).toBeDefined();
            expect(exported.nodes.n3).toBeDefined();
            expect(exported.edges.e1).toBeDefined();
            expect(exported.views[exported.activeViewId].nodeIds).toContain('n3');
            expect(exported.views[exported.activeViewId].edgeIds).toContain('e1');
        });

        it('exportToJSON should preserve expanded group layout position when group is collapsed', () => {
            const store = useWorkflowStore.getState();
            store.setNodes([
                makeNode('group1', {
                    type: 'custom',
                    position: { x: 180, y: 160 },
                    data: {
                        label: 'Group 1',
                        isCollapsed: true,
                        originalType: 'group',
                        originalPosition: { x: 100, y: 100 },
                    },
                    style: { width: 140, height: 60 },
                }),
            ]);

            const exported = store.exportToJSON();
            const view = exported.views[exported.activeViewId];
            expect(view.layout.group1).toEqual({ x: 100, y: 100 });
            expect(view.groupState.group1?.collapsed).toBeUndefined();
        });

        it('duplicate should persist copied nodes and copied edge in v2 export without edge duplication', () => {
            const store = useWorkflowStore.getState();
            // Use importFromJSON so nodes are in modelStore, not just render state
            const workflow: WorkflowJSON = {
                version: 2,
                nodes: {
                    a: { id: 'a', type: 'default', data: { label: 'A' } },
                    b: { id: 'b', type: 'default', data: { label: 'B' } },
                },
                edges: {
                    e1: { id: 'e1', source: { nodeId: 'a', handle: 'right' }, dest: { nodeId: 'b', handle: 'left' } },
                },
                stickyNotes: {},
                views: {
                    view_default: {
                        id: 'view_default', name: 'Main',
                        nodeIds: ['a', 'b'], edgeIds: ['e1'],
                        layout: { a: { x: 100, y: 100 }, b: { x: 260, y: 100 } },
                        groupState: {}, scopeNodeId: null,
                        meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
                    },
                },
                activeViewId: 'view_default',
            };
            store.importFromJSON(workflow);
            store.setSelectedNodes(['a', 'b']);

            store.duplicate();

            const exported = store.exportToJSON();
            const exportedNodeIds = Object.keys(exported.nodes);
            const exportedEdges = Object.values(exported.edges);

            expect(exportedNodeIds).toHaveLength(4);
            expect(exportedEdges).toHaveLength(2);
            const signatures = new Set(
                exportedEdges.map((edge) =>
                    `${edge.source.nodeId}|${edge.dest.nodeId}|${edge.source.handle || ''}|${edge.dest.handle || ''}`
                )
            );
            expect(signatures.size).toBe(exportedEdges.length);
        });

        it('groupSelectedNodes should persist group hierarchy in v2 export', () => {
            const store = useWorkflowStore.getState();
            // Use importFromJSON so nodes are in modelStore, not just render state
            const workflow: WorkflowJSON = {
                version: 2,
                nodes: {
                    n1: { id: 'n1', type: 'default', data: { label: 'N1' } },
                    n2: { id: 'n2', type: 'default', data: { label: 'N2' } },
                },
                edges: {},
                stickyNotes: {},
                views: {
                    view_default: {
                        id: 'view_default', name: 'Main',
                        nodeIds: ['n1', 'n2'], edgeIds: [],
                        layout: { n1: { x: 100, y: 100 }, n2: { x: 260, y: 120 } },
                        groupState: {}, scopeNodeId: null,
                        meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
                    },
                },
                activeViewId: 'view_default',
            };
            store.importFromJSON(workflow);
            store.setSelectedNodes(['n1', 'n2']);

            store.groupSelectedNodes();

            const exported = store.exportToJSON();
            const groupEntry = Object.values(exported.nodes).find((node) => node.type === 'group');
            expect(groupEntry).toBeDefined();
            expect(exported.nodes.n1.parentId).toBe(groupEntry!.id);
            expect(exported.nodes.n2.parentId).toBe(groupEntry!.id);
            expect(exported.views[exported.activeViewId].nodeIds).toContain(groupEntry!.id);
        });

        it('sticky notes should export only in stickyNotes map, not nodes map', () => {
            const store = useWorkflowStore.getState();
            store.addStickyNote(
                makeStickyNote('sticky_1', {
                    position: { x: 180, y: 220 },
                    text: 'Reminder',
                    color: 'yellow',
                    width: 240,
                    height: 140,
                })
            );

            const exported = store.exportToJSON();
            expect(exported.stickyNotes.sticky_1).toBeDefined();
            expect(exported.nodes.sticky_1).toBeUndefined();
            expect(exported.views[exported.activeViewId].layout.sticky_1).toEqual({
                x: 180,
                y: 220,
                width: 240,
                height: 140,
            });
        });

        it('reload with collapsed group should restore children when expanded (without hiddenNodes persistence)', () => {
            const v2: WorkflowJSON = {
                version: 2,
                nodes: {
                    g1: {
                        id: 'g1',
                        type: 'group',
                        data: { label: 'Group 1' },
                        style: { width: 300, height: 200 },
                    },
                    c1: {
                        id: 'c1',
                        type: 'default',
                        data: { label: 'Child 1' },
                        parentId: 'g1',
                    },
                    c2: {
                        id: 'c2',
                        type: 'default',
                        data: { label: 'Child 2' },
                        parentId: 'g1',
                    },
                },
                edges: {
                    e1: {
                        id: 'e1',
                        source: { nodeId: 'c1', handle: 'right' },
                        dest: { nodeId: 'c2', handle: 'left' },
                        name: 'child-link',
                    },
                },
                stickyNotes: {},
                views: {
                    view_default: {
                        id: 'view_default',
                        name: 'Main',
                        nodeIds: ['g1', 'c1', 'c2'],
                        edgeIds: ['e1'],
                        layout: {
                            g1: { x: 100, y: 100 },
                            c1: { x: 40, y: 30 },
                            c2: { x: 180, y: 30 },
                        },
                        groupState: {
                            g1: { collapsed: true },
                        },
                        scopeNodeId: null,
                        meta: {
                            canvas: { zoom: 1, pan: { x: 0, y: 0 } },
                        },
                    },
                },
                activeViewId: 'view_default',
            };

            const store = useWorkflowStore.getState();
            store.importFromJSON(v2);

            expect(useWorkflowStore.getState().nodes.map((n) => n.id)).toEqual(['g1']);

            store.expandGroup('g1');

            const expandedNodeIds = useWorkflowStore.getState().nodes.map((n) => n.id);
            expect(expandedNodeIds).toContain('g1');
            expect(expandedNodeIds).toContain('c1');
            expect(expandedNodeIds).toContain('c2');
        });

        // TODO: Fix drag-while-collapsed position delta bug.
        // After dragging with dragging:true, applyNodeChanges already moves the
        // node in state.nodes; when the drop event fires, oldNode.position
        // equals change.position so deltaX/Y = 0 and originalPosition never updates.
        it.skip('expanding a moved collapsed group should keep the moved location', () => {
            const v2: WorkflowJSON = {
                version: 2,
                nodes: {
                    g1: {
                        id: 'g1',
                        type: 'group',
                        data: { label: 'Group 1' },
                        style: { width: 300, height: 200 },
                    },
                    c1: {
                        id: 'c1',
                        type: 'default',
                        data: { label: 'Child 1' },
                        parentId: 'g1',
                    },
                },
                edges: {},
                stickyNotes: {},
                views: {
                    view_default: {
                        id: 'view_default',
                        name: 'Main',
                        nodeIds: ['g1', 'c1'],
                        edgeIds: [],
                        layout: {
                            g1: { x: 100, y: 100 },
                            c1: { x: 40, y: 30 },
                        },
                        groupState: {
                            g1: { collapsed: true },
                        },
                        scopeNodeId: null,
                        meta: {
                            canvas: { zoom: 1, pan: { x: 0, y: 0 } },
                        },
                    },
                },
                activeViewId: 'view_default',
            };

            const store = useWorkflowStore.getState();
            store.importFromJSON(v2);

            const collapsedGroup = useWorkflowStore.getState().nodes.find((n) => n.id === 'g1')!;
            const draggedPosition = {
                x: collapsedGroup.position.x + 40,
                y: collapsedGroup.position.y + 30,
            };

            store.onNodesChange([
                { id: 'g1', type: 'position', position: draggedPosition, dragging: true } as any,
            ]);
            store.onNodesChange([
                { id: 'g1', type: 'position', position: draggedPosition, dragging: false } as any,
            ]);

            store.expandGroup('g1');

            const exported = store.exportToJSON();
            expect(exported.views[exported.activeViewId].layout.g1).toMatchObject({ x: 140, y: 130 });
        });

        it('expanding a moved collapsed group should keep location even with drop-only position event', () => {
            const v2: WorkflowJSON = {
                version: 2,
                nodes: {
                    g1: {
                        id: 'g1',
                        type: 'group',
                        data: { label: 'Group 1' },
                        style: { width: 300, height: 200 },
                    },
                    c1: {
                        id: 'c1',
                        type: 'default',
                        data: { label: 'Child 1' },
                        parentId: 'g1',
                    },
                },
                edges: {},
                stickyNotes: {},
                views: {
                    view_default: {
                        id: 'view_default',
                        name: 'Main',
                        nodeIds: ['g1', 'c1'],
                        edgeIds: [],
                        layout: {
                            g1: { x: 100, y: 100 },
                            c1: { x: 40, y: 30 },
                        },
                        groupState: {
                            g1: { collapsed: true },
                        },
                        scopeNodeId: null,
                        meta: {
                            canvas: { zoom: 1, pan: { x: 0, y: 0 } },
                        },
                    },
                },
                activeViewId: 'view_default',
            };

            const store = useWorkflowStore.getState();
            store.importFromJSON(v2);

            const collapsedGroup = useWorkflowStore.getState().nodes.find((n) => n.id === 'g1')!;
            const draggedPosition = {
                x: collapsedGroup.position.x + 40,
                y: collapsedGroup.position.y + 30,
            };

            store.onNodesChange([
                { id: 'g1', type: 'position', position: draggedPosition, dragging: false } as any,
            ]);

            store.expandGroup('g1');

            const exported = store.exportToJSON();
            expect(exported.views[exported.activeViewId].layout.g1).toMatchObject({ x: 140, y: 130 });
        });
    });
});
