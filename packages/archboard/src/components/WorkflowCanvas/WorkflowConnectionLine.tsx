import { memo, useId } from 'react';
import { Position, type ConnectionLineComponentProps } from '@xyflow/react';
import { getRoundedStubPath } from './helpers/edgePath';

const DEFAULT_CONNECTION_LINE_STYLE = {
  stroke: '#d4d4d8',
  strokeWidth: 1.5,
  strokeDasharray: 'none',
  opacity: 0.85,
} as const;

const WorkflowConnectionLine = memo(function WorkflowConnectionLine({
  fromX,
  fromY,
  toX,
  toY,
  fromPosition,
  toPosition,
  connectionLineStyle,
}: ConnectionLineComponentProps) {
  const markerId = useId().replace(/:/g, '-');
  const sourcePosition = fromPosition ?? Position.Right;
  const targetPosition = toPosition ?? Position.Left;
  const mergedLineStyle = {
    ...DEFAULT_CONNECTION_LINE_STYLE,
    ...(connectionLineStyle || {}),
  };
  const markerColor =
    typeof mergedLineStyle.stroke === 'string'
      ? mergedLineStyle.stroke
      : DEFAULT_CONNECTION_LINE_STYLE.stroke;

  const [connectionPath] = getRoundedStubPath({
    sourceX: fromX,
    sourceY: fromY,
    targetX: toX,
    targetY: toY,
    sourcePosition,
    targetPosition,
  });

  return (
    <>
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerUnits="userSpaceOnUse"
          markerWidth="10"
          markerHeight="10"
          orient="auto"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill={markerColor} />
        </marker>
      </defs>
      <path
        d={connectionPath}
        fill="none"
        strokeLinecap="butt"
        className="react-flow__connection-path"
        markerEnd={`url(#${markerId})`}
        style={mergedLineStyle}
      />
    </>
  );
});

WorkflowConnectionLine.displayName = 'WorkflowConnectionLine';

export default WorkflowConnectionLine;
