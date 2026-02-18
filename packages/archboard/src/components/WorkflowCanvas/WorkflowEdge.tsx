import React, { memo, useCallback, useState, type CSSProperties } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Position,
  type EdgeProps,
} from '@xyflow/react';
import { useEdgeContext } from './EdgeContext';

interface WorkflowEdgeData {
  edgeType?: 'LR' | 'TB';
  isTunneled?: boolean;
}

const WorkflowEdge = memo(function WorkflowEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  selected,
  data,
}: EdgeProps) {
  const [isHovered, setIsHovered] = useState(false);
  
  // Get handlers from context (stable reference, prevents edge remounts)
  const { onDeleteEdge, onOpenPalette } = useEdgeContext();
  
  // Type-safe data access
  const edgeData = data as WorkflowEdgeData | undefined;
  const edgeStyle = style as CSSProperties;
  
  // Determine edge type from data or handle positions using Position constants
  const edgeType = edgeData?.edgeType || 
    (sourcePosition === Position.Top || sourcePosition === Position.Bottom || 
     targetPosition === Position.Top || targetPosition === Position.Bottom ? 'TB' : 'LR');
  
  // Check if this is a tunneled edge (from collapsed group)
  const isTunneled = edgeData?.isTunneled || false;
  
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const handlePlusClick = useCallback((event: React.MouseEvent) => {
    event.stopPropagation();
    const position = { x: labelX, y: labelY };
    onOpenPalette(id as string, position);
  }, [id, labelX, labelY, onOpenPalette]);

  const handleDeleteClick = useCallback((event: React.MouseEvent) => {
    event.stopPropagation();
    onDeleteEdge(id as string);
  }, [id, onDeleteEdge]);

  const handleMouseEnter = useCallback(() => {
    setIsHovered(true);
    // Highlight connected nodes — direct DOM class toggle, no store pollution
    document.querySelector(`.archboard-scope [data-id="${source}"]`)?.classList.add('edge-node-highlight');
    document.querySelector(`.archboard-scope [data-id="${target}"]`)?.classList.add('edge-node-highlight');
  }, [source, target]);

  const handleMouseLeave = useCallback(() => {
    setIsHovered(false);
    document.querySelector(`.archboard-scope [data-id="${source}"]`)?.classList.remove('edge-node-highlight');
    document.querySelector(`.archboard-scope [data-id="${target}"]`)?.classList.remove('edge-node-highlight');
  }, [source, target]);

  // Enhanced edge style for hover and selected states
  const enhancedStyle: CSSProperties = {
    ...edgeStyle,
    stroke: isHovered || selected ? '#22d3ee' : (edgeStyle.stroke as string) || '#d4d4d8',
    strokeWidth: isHovered || selected ? 3 : (edgeStyle.strokeWidth as number) || 2,
    opacity: isHovered || selected ? 1 : 0.8,
    // Apply dotted line for TB edges
    strokeDasharray: edgeType === 'TB' ? '5,5' : undefined,
  };

  // Unique marker IDs scoped to this edge to avoid cross-edge marker leakage
  const arrowMarkerId = `arrow-${id}`;

  // Dynamic marker colors that follow the edge hover/selected state
  const markerColor = enhancedStyle.stroke as string;

  return (
    <>
      {/*
       * Inline SVG defs block:
       *   - Filled triangle arrowhead (markerEnd)
       *   - 4px dot at the edge start (markerStart)
       * Scoped IDs prevent cross-edge color leakage.
       */}
      <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'visible' }}>
        <defs>
          {/*
           * markerUnits="userSpaceOnUse" + fixed markerWidth/Height: arrow stays the same
           * pixel size whether strokeWidth is 2 (idle) or 3 (hover/selected).
           * With "strokeWidth", the marker would scale 1.5x on hover — now it doesn't.
           * refX/refY remain in viewBox coordinate space (0-10 range).
           */}
          <marker
            id={arrowMarkerId}
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerUnits="userSpaceOnUse"
            markerWidth="10"
            markerHeight="10"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill={markerColor} />
          </marker>
        </defs>
      </svg>

      {/* Wide invisible hit-area for mouse events — strokeWidth:20 gives ~10px either side.
       * pointerEvents:'stroke' is required: SVG transparent strokes have no hit area by default,
       * so without it the edge is only selectable near the center label. */}
      <BaseEdge
        path={edgePath}
        markerEnd={undefined}
        style={{ strokeWidth: 20, stroke: 'transparent', fill: 'none', pointerEvents: 'stroke' }}
        className="cursor-pointer"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      />

      {/*
       * strokeLinecap="butt": path stroke ends exactly at the path endpoint.
       * "round" was adding a 1px cap stub past targetX/Y, visible beyond the arrowhead tip.
       */}
      <path
        d={edgePath}
        fill="none"
        strokeLinecap="butt"
        style={enhancedStyle}
        markerEnd={`url(#${arrowMarkerId})`}
        pointerEvents="none"
      />
      <EdgeLabelRenderer>
        {/*
         * Source dot in EdgeLabelRenderer — HTML overlay, always above all nodes.
         * Coordinates are in graph space (same as sourceX/Y from getBezierPath).
         * The -50%/-50% centering accounts for the div's own 6px size.
         */}
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${sourceX - 2}px,${sourceY}px)`,
            width: '6px',
            height: '6px',
            borderRadius: '50%',
            backgroundColor: markerColor,
            pointerEvents: 'none',
            zIndex: 99999,
          }}
        />
        {/* Only show tools for non-tunneled edges */}
        {!isTunneled && (
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              width: '60px',
              height: '30px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'all',
              zIndex: 10000, // Ensure edge controls are above all nodes including sticky notes
            }}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
          >
            <div
              className={`flex gap-1 transition-opacity duration-200 ${isHovered || selected ? 'opacity-100' : 'opacity-0'}`}
            >
            <button
              className="flex items-center justify-center w-6 h-6 bg-gray-500 hover:bg-gray-700 text-white rounded transition-colors text-xs"
              onClick={handlePlusClick}
              title="Insert node"
              aria-label="Insert node between connected nodes"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
            <button
              className="flex items-center justify-center w-6 h-6 bg-gray-500 hover:bg-gray-700 text-white rounded transition-colors text-xs"
              onClick={handleDeleteClick}
              title="Delete edge"
              aria-label="Delete this connection"
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14ZM10 11v6M14 11v6" />
              </svg>
            </button>
            </div>
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
});

WorkflowEdge.displayName = 'WorkflowEdge';

export default WorkflowEdge;
