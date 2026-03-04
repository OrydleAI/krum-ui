import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import WorkflowEdge from './WorkflowEdge';
import { EdgeContextProvider } from './EdgeContext';

vi.mock('@xyflow/react', () => ({
  BaseEdge: ({ onMouseEnter, onMouseLeave }: any) => (
    <path data-testid="base-edge-hit-area" onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave} />
  ),
  EdgeLabelRenderer: ({ children }: any) => <>{children}</>,
  getBezierPath: () => ['M 0,0 C 0,0 100,100 100,100', 50, 50],
  Position: {
    Top: 'top',
    Bottom: 'bottom',
    Left: 'left',
    Right: 'right',
  },
}));

const baseEdgeProps: any = {
  id: 'edge-1',
  source: 'node-a',
  target: 'node-b',
  sourceX: 0,
  sourceY: 0,
  targetX: 100,
  targetY: 100,
  sourcePosition: 'right',
  targetPosition: 'left',
  style: {},
  selected: false,
  data: { edgeType: 'LR' },
};

function renderEdge(overrides: Record<string, unknown> = {}) {
  const onDeleteEdge = vi.fn();
  const onUpdateEdgeLabel = vi.fn();
  const onConsumePendingEdgeLabelEdit = vi.fn();

  const view = render(
    <div className="archboard-scope">
      <div data-id="node-a" />
      <div data-id="node-b" />
      <EdgeContextProvider
        onDeleteEdge={onDeleteEdge}
        onUpdateEdgeLabel={onUpdateEdgeLabel}
        pendingEdgeLabelEditId={null}
        onConsumePendingEdgeLabelEdit={onConsumePendingEdgeLabelEdit}
      >
        <WorkflowEdge {...baseEdgeProps} {...overrides} />
      </EdgeContextProvider>
    </div>
  );

  return { ...view, onDeleteEdge, onUpdateEdgeLabel, onConsumePendingEdgeLabelEdit };
}

describe('WorkflowEdge labels', () => {
  it('shows chip for non-empty label', () => {
    renderEdge({ data: { edgeType: 'LR', label: 'Sends data to' } });
    expect(screen.getByText('Sends data to')).toBeInTheDocument();
  });

  it('hides chip for empty label', () => {
    renderEdge({ data: { edgeType: 'LR', label: '   ' } });
    expect(screen.queryByText('Sends data to')).not.toBeInTheDocument();
  });

  it('commits edited label on Enter with trim and max length', () => {
    const { onUpdateEdgeLabel } = renderEdge({ data: { edgeType: 'LR', label: 'Initial' } });

    fireEvent.doubleClick(screen.getByText('Initial'));
    const input = screen.getByLabelText('Edit edge label');
    fireEvent.change(input, { target: { value: `  ${'x'.repeat(100)}  ` } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onUpdateEdgeLabel).toHaveBeenCalledWith('edge-1', 'x'.repeat(60));
  });

  it('cancels edit on Escape', () => {
    const { onUpdateEdgeLabel } = renderEdge({ data: { edgeType: 'LR', label: 'Initial' } });

    fireEvent.doubleClick(screen.getByText('Initial'));
    const input = screen.getByLabelText('Edit edge label');
    fireEvent.change(input, { target: { value: 'Changed' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onUpdateEdgeLabel).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Edit edge label')).not.toBeInTheDocument();
  });

  it('commits edit on blur', () => {
    const { onUpdateEdgeLabel } = renderEdge({ data: { edgeType: 'LR', label: 'Initial' } });

    fireEvent.doubleClick(screen.getByText('Initial'));
    const input = screen.getByLabelText('Edit edge label');
    fireEvent.change(input, { target: { value: '  API call  ' } });
    fireEvent.blur(input);

    expect(onUpdateEdgeLabel).toHaveBeenCalledWith('edge-1', 'API call');
  });

  it('does not render mid-edge action buttons (removed feature)', () => {
    renderEdge({ data: { edgeType: 'LR', label: 'Sends data to' } });
    expect(screen.queryByLabelText('Insert node between connected nodes')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Delete this connection')).not.toBeInTheDocument();
  });

  it('shows label chip for tunneled edges without mid-edge action buttons', () => {
    renderEdge({ data: { edgeType: 'LR', label: 'Tunnel label', isTunneled: true } });
    expect(screen.getByText('Tunnel label')).toBeInTheDocument();
    expect(screen.queryByLabelText('Insert node between connected nodes')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Delete this connection')).not.toBeInTheDocument();
  });

  it('opens inline editor immediately for newly created edge', () => {
    render(
      <div className="archboard-scope">
        <div data-id="node-a" />
        <div data-id="node-b" />
        <EdgeContextProvider
          onDeleteEdge={vi.fn()}
          onUpdateEdgeLabel={vi.fn()}
          pendingEdgeLabelEditId="edge-1"
          onConsumePendingEdgeLabelEdit={vi.fn()}
        >
          <WorkflowEdge {...baseEdgeProps} data={{ edgeType: 'LR' }} />
        </EdgeContextProvider>
      </div>
    );

    expect(screen.getByLabelText('Edit edge label')).toBeInTheDocument();
  });
});
