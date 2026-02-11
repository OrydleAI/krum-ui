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
  }, []);

  const handleMouseLeave = useCallback(() => {
    setIsHovered(false);
  }, []);

  // Enhanced edge style for hover and selected states
  const enhancedStyle: CSSProperties = {
    ...edgeStyle,
    stroke: isHovered || selected ? '#3b82f6' : (edgeStyle.stroke as string) || '#6b7280',
    strokeWidth: isHovered || selected ? 3 : (edgeStyle.strokeWidth as number) || 2,
    opacity: isHovered || selected ? 1 : 0.8,
    // Apply dotted line for TB edges
    strokeDasharray: edgeType === 'TB' ? '5,5' : undefined,
  };

  return (
    <>
      {/* Main visible edge with hover detection */}
      <BaseEdge 
        path={edgePath} 
        markerEnd={markerEnd} 
        style={{}}
        className="stroke-8 opacity-0 cursor-pointer"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      />
      {/* Thin visible line for actual visual representation */}
      <BaseEdge 
        path={edgePath} 
        markerEnd={markerEnd} 
        style={enhancedStyle}
        pointerEvents="none"
      />
      <EdgeLabelRenderer>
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
