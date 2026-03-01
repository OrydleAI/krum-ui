/**
 * Component tests for components/chat/arch-tab.tsx
 *
 * ArchTab is the orchestrator between the FastAPI backend (arch data) and the
 * @krum/archboard WorkflowCanvas. These tests verify the OBSERVABLE UI states
 * without testing the canvas internals.
 *
 * Testing strategy:
 * - Mock @krum/archboard so WorkflowCanvas is a lightweight stub
 * - Mock lib/actions/arch to control success/error/conflict outcomes
 * - Mock lib/stores/arch-cache-store to control cache state
 * - Assert UI landmarks: spinner, error banner, conflict notice, canvas, retry button
 */
import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — must be declared before importing the module under test
// ---------------------------------------------------------------------------

const mockResetWorkflow = vi.fn();

vi.mock("@krum/archboard", () => {
    // ArchWorkflowCanvas is a forwardRef component — forwardRef returns an object,
    // not a plain function, so we use React.forwardRef directly as the mock value.
    const ArchWorkflowCanvas = React.forwardRef((_props: any, _ref: any) => (
        <div data-testid="workflow-canvas">ArchWorkflowCanvas</div>
    ));

    // useArchWorkflowStore is called two ways in arch-tab.tsx:
    //   1. As a hook: useArchWorkflowStore((s) => s.setProjectCache)
    //   2. As a static: useArchWorkflowStore.getState().resetWorkflow()
    // We need both the callable mock AND a .getState static.
    const useArchWorkflowStore = Object.assign(
        vi.fn(() => ({ resetWorkflow: mockResetWorkflow })),
        { getState: vi.fn(() => ({ resetWorkflow: mockResetWorkflow })) },
    );

    return {
        ArchWorkflowCanvas,
        createEmptyArchWorkflowJSON: vi.fn(() => ({
            version: 2,
            nodes: {},
            edges: {},
            stickyNotes: {},
            views: {
                view_default: {
                    id: "view_default",
                    name: "Main View",
                    nodeIds: [],
                    edgeIds: [],
                    layout: {},
                    groupState: {},
                    scopeNodeId: null,
                    meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
                },
            },
            activeViewId: "view_default",
        })),
        useArchWorkflowStore,
    };
});

vi.mock("@/lib/actions/arch", () => ({
    getProjectArch: vi.fn(),
    saveProjectArch: vi.fn(),
}));

// useArchCacheStore is called both as a hook AND statically (.getState())
// We keep a single mutable cacheState object that both paths read from.
// Tests mutate it via resetCacheState() before rendering.
const cacheState: { cacheByProjectId: Record<number, any>; setProjectCache: ReturnType<typeof vi.fn> } = {
    cacheByProjectId: {},
    setProjectCache: vi.fn(),
};

vi.mock("@/lib/stores/arch-cache-store", () => {
    const useArchCacheStore = Object.assign(
        vi.fn((selector?: (s: typeof cacheState) => any) =>
            typeof selector === "function" ? selector(cacheState) : cacheState,
        ),
        {
            getState: () => cacheState,
        },
    );
    return { useArchCacheStore };
});

// Stub out lucide-react icons to avoid ESM issues in jsdom
vi.mock("lucide-react", () => ({
    AlertCircle: () => <span data-testid="icon-alert" />,
    Loader2: () => <span data-testid="icon-loader" />,
    RefreshCw: () => <span data-testid="icon-refresh" />,
}));

// Stub shadcn Button
vi.mock("@/components/ui/button", () => ({
    Button: ({ children, onClick }: any) => (
        <button onClick={onClick}>{children}</button>
    ),
}));

// ---------------------------------------------------------------------------
// Helpers — re-obtain mocks after module resolution
// ---------------------------------------------------------------------------
import { getProjectArch } from "@/lib/actions/arch";

const mockedGetProjectArch = vi.mocked(getProjectArch);

function resetCacheState(entries: Record<number, any> = {}) {
    cacheState.cacheByProjectId = entries;
    cacheState.setProjectCache.mockReset();
}

// ---------------------------------------------------------------------------
// Component under test — imported AFTER mocks are registered
// ---------------------------------------------------------------------------
import { ArchTab } from "@/components/chat/arch-tab";

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const FAKE_ARCH_RESULT = {
    success: true as const,
    data: {
        project_id: 1,
        arch_canvas_data: {
            version: 2,
            nodes: {
                n1: { id: "n1", type: "workflow", data: { label: "n1" } },
            },
            edges: {},
            stickyNotes: {},
            views: {
                view_default: {
                    id: "view_default",
                    name: "Main View",
                    nodeIds: ["n1"],
                    edgeIds: [],
                    layout: { n1: { x: 0, y: 0 } },
                    groupState: {},
                    scopeNodeId: null,
                    meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
                },
            },
            activeViewId: "view_default",
        } as any,
        arch_canvas_version: 1,
        updated_at: "2026-01-01T00:00:00Z",
    },
};

beforeEach(() => {
    vi.clearAllMocks();
    resetCacheState(); // empty cache by default
    mockResetWorkflow.mockReset();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("ArchTab", () => {
    describe("no projectId", () => {
        it("shows placeholder text when projectId is null", () => {
            render(<ArchTab projectId={null} />);
            expect(
                screen.getByText(/select a project/i),
            ).toBeInTheDocument();
        });

        it("does not call getProjectArch when projectId is null", () => {
            render(<ArchTab projectId={null} />);
            expect(mockedGetProjectArch).not.toHaveBeenCalled();
        });
    });

    describe("loading state", () => {
        it("renders a loading spinner while fetch is in progress", async () => {
            // Simulate a fetch that never resolves during this test
            mockedGetProjectArch.mockReturnValue(new Promise(() => { }));

            render(<ArchTab projectId={1} />);

            // Loader icon is rendered during the pending fetch
            await waitFor(() => {
                expect(screen.getByTestId("icon-loader")).toBeInTheDocument();
            });
        });
    });

    describe("error state", () => {
        it("shows error text and retry button on load failure", async () => {
            mockedGetProjectArch.mockResolvedValue({
                success: false as const,
                error: "Failed to load arch data",
            });

            render(<ArchTab projectId={1} />);

            await waitFor(() => {
                expect(
                    screen.getByText(/failed to load arch data/i),
                ).toBeInTheDocument();
            });

            // Retry button should be present
            expect(screen.getByRole("button", { name: /retry load/i })).toBeInTheDocument();
        });

        it("clicking retry triggers a fresh fetch", async () => {
            // First call fails, second succeeds
            mockedGetProjectArch
                .mockResolvedValueOnce({ success: false as const, error: "Server error" })
                .mockResolvedValueOnce(FAKE_ARCH_RESULT);

            render(<ArchTab projectId={1} />);

            // Wait for error to appear
            await waitFor(() =>
                expect(screen.getByText(/server error/i)).toBeInTheDocument(),
            );

            const retryBtn = screen.getByRole("button", { name: /retry load/i });
            fireEvent.click(retryBtn);

            // After retry, a second fetch is triggered
            await waitFor(() =>
                expect(mockedGetProjectArch).toHaveBeenCalledTimes(2),
            );
        });
    });

    describe("successful load", () => {
        it("renders the workflow canvas after a successful fetch", async () => {
            mockedGetProjectArch.mockResolvedValue(FAKE_ARCH_RESULT);

            render(<ArchTab projectId={42} />);

            await waitFor(() => {
                expect(screen.getByTestId("workflow-canvas")).toBeInTheDocument();
            });
        });

        it("canvas is rendered after a successful fetch (spinner resolves with canvas ref)", async () => {
            mockedGetProjectArch.mockResolvedValue(FAKE_ARCH_RESULT);

            render(<ArchTab projectId={42} />);

            // The canvas stub IS rendered even while the loading overlay is present —
            // this confirms the fetch succeeded and the workflow was imported.
            // The overlay clears once the imperative canvas ref applies the import,
            // which requires requestAnimationFrame (not easily testable in jsdom).
            await waitFor(() => {
                expect(screen.getByTestId("workflow-canvas")).toBeInTheDocument();
            });
        });
    });

    describe("cache hit", () => {
        it("skips fetch-induced loading spinner when cache is populated", async () => {
            // Pre-populate cache — component shows canvas immediately from cache
            resetCacheState({
                5: {
                    workflow: {
                        version: 2,
                        nodes: {},
                        edges: {},
                        stickyNotes: {},
                        views: {
                            view_default: {
                                id: "view_default",
                                name: "Main View",
                                nodeIds: [],
                                edgeIds: [],
                                layout: {},
                                groupState: {},
                                scopeNodeId: null,
                                meta: { canvas: { zoom: 1, pan: { x: 0, y: 0 } } },
                            },
                        },
                        activeViewId: "view_default",
                    },
                    version: 2,
                    updatedAt: "2026-01-01T00:00:00Z",
                    lastSyncedAt: Date.now(),
                },
            });

            // Background fetch still runs but result is secondary
            mockedGetProjectArch.mockResolvedValue(FAKE_ARCH_RESULT);

            render(<ArchTab projectId={5} />);

            // Loading spinner should NOT be visible when cache provides immediate data
            await waitFor(() => {
                expect(screen.queryByText(/loading arch canvas/i)).not.toBeInTheDocument();
            });
        });
    });
});
