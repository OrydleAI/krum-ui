import React, { memo, useCallback, useEffect, useState, type CSSProperties } from 'react';
import {
  EdgeLabelRenderer,
  Position,
  type EdgeProps,
} from '@xyflow/react';
import { useEdgeContext } from './EdgeContext';
import { getRoundedStubPath } from './helpers/edgePath';

interface WorkflowEdgeData {
  edgeType?: 'LR' | 'TB';
  isTunneled?: boolean;
  label?: string;
}

function normalizeEdgeLabel(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 60);
}

const SOURCE_DOT_SIZE_PX = 6;
const HANDLE_DOT_SIZE_PX = 12;
const SOURCE_DOT_ALIGNMENT_OFFSET = (HANDLE_DOT_SIZE_PX - SOURCE_DOT_SIZE_PX) / 2;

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
  animated,
  selected,
  data,
}: EdgeProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  
  // Get handlers from context (stable reference, prevents edge remounts)
  const {
    onDeleteEdge,
    onOpenPalette,
    onUpdateEdgeLabel,
    pendingEdgeLabelEditId,
    onConsumePendingEdgeLabelEdit,
  } = useEdgeContext();
  
  // Type-safe data access
  const edgeData = data as WorkflowEdgeData | undefined;
  const edgeStyle = style as CSSProperties;
  const edgeLabel = normalizeEdgeLabel(String(edgeData?.label ?? ''));
  
  // Check if this is a tunneled edge (from collapsed group)
  const isTunneled = edgeData?.isTunneled || false;
  
  const [edgePath, labelX, labelY] = getRoundedStubPath({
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
  const tunnelDashPattern =
    typeof edgeStyle.strokeDasharray === 'string' || typeof edgeStyle.strokeDasharray === 'number'
      ? edgeStyle.strokeDasharray
      : '5,5';
  const shouldShowTunnelDash = isTunneled && !isHovered && !selected;
  const shouldPauseAnimation = Boolean(animated && (isHovered || selected));

  const enhancedStyle: CSSProperties = {
    ...edgeStyle,
    stroke: isHovered || selected ? '#22d3ee' : (edgeStyle.stroke as string) || '#d4d4d8',
    strokeWidth: isHovered || selected ? 3 : (edgeStyle.strokeWidth as number) || 2,
    opacity: isHovered || selected ? 1 : 0.8,
    strokeDasharray: shouldShowTunnelDash ? tunnelDashPattern : undefined,
    animation: shouldPauseAnimation ? 'none' : edgeStyle.animation,
  };

  // Unique marker IDs scoped to this edge to avoid cross-edge marker leakage
  const arrowMarkerId = `arrow-${id}`;

  // Dynamic marker colors that follow the edge hover/selected state
  const markerColor = enhancedStyle.stroke as string;

  useEffect(() => {
    setDraftLabel(edgeLabel ?? '');
  }, [edgeLabel]);

  useEffect(() => {
    if (pendingEdgeLabelEditId !== id || isTunneled) return;
    setDraftLabel(edgeLabel ?? '');
    setIsEditingLabel(true);
    onConsumePendingEdgeLabelEdit(id as string);
  }, [edgeLabel, id, isTunneled, onConsumePendingEdgeLabelEdit, pendingEdgeLabelEditId]);

  const commitEdgeLabel = useCallback((value: string) => {
    const normalized = normalizeEdgeLabel(value);
    onUpdateEdgeLabel(id as string, normalized ?? '');
    setDraftLabel(normalized ?? '');
    setIsEditingLabel(false);
  }, [id, onUpdateEdgeLabel]);

  // Visual-only nudge toward node interior so the overlay dot aligns with handle dots.
  const sourceDotX =
    sourcePosition === Position.Left
      ? sourceX + SOURCE_DOT_ALIGNMENT_OFFSET
      : sourcePosition === Position.Right
        ? sourceX - SOURCE_DOT_ALIGNMENT_OFFSET
        : sourceX;
  const sourceDotY =
    sourcePosition === Position.Top
      ? sourceY + SOURCE_DOT_ALIGNMENT_OFFSET
      : sourcePosition === Position.Bottom
        ? sourceY - SOURCE_DOT_ALIGNMENT_OFFSET
        : sourceY;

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
       * Use a plain path without .react-flow__edge-path class so global edge CSS cannot
       * accidentally make this interaction layer visible. */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={20}
        pointerEvents="stroke"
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
            transform: `translate(-50%, -50%) translate(${sourceDotX}px,${sourceDotY}px)`,
            width: `${SOURCE_DOT_SIZE_PX}px`,
            height: `${SOURCE_DOT_SIZE_PX}px`,
            borderRadius: '50%',
            backgroundColor: markerColor,
            pointerEvents: 'none',
            zIndex: 99999,
          }}
        />
        {(edgeLabel || (isEditingLabel && !isTunneled)) && (
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY - 1}px)`,
              pointerEvents: isTunneled ? 'none' : 'all',
              zIndex: 10001,
            }}
            onDoubleClick={(event) => {
              if (isTunneled) return;
              event.stopPropagation();
              setIsEditingLabel(true);
            }}
          >
            {isEditingLabel && !isTunneled ? (
              <input
                autoFocus
                className="h-6 min-w-[72px] max-w-[180px] rounded-md border px-2 text-xs outline-none"
                style={{
                  background: 'rgba(45, 50, 58, 0.72)',
                  borderColor: 'rgba(129, 139, 152, 0.38)',
                  color: '#c3cad3',
                }}
                value={draftLabel}
                onChange={(event) => setDraftLabel(event.target.value)}
                onBlur={() => commitEdgeLabel(draftLabel)}
                onClick={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitEdgeLabel(draftLabel);
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    setDraftLabel(edgeLabel ?? '');
                    setIsEditingLabel(false);
                  }
                }}
                maxLength={60}
                aria-label="Edit edge label"
              />
            ) : (
              <span
                className={`inline-flex max-w-[220px] rounded-md border px-2 py-1 text-xs shadow-sm ${isTunneled ? 'cursor-default' : 'cursor-text'}`}
                style={{
                  background: 'rgba(45, 50, 58, 0.68)',
                  borderColor: 'rgba(129, 139, 152, 0.34)',
                  color: '#c3cad3',
                }}
                title={edgeLabel ?? undefined}
              >
                {edgeLabel}
              </span>
            )}
          </div>
        )}

        {/* Insert/Delete controls remain hidden on tunneled edges */}
        {!isTunneled && (
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${edgeLabel ? labelY + 24 : labelY}px)`,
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
