/**
 * ConnectionsTab — Incoming / Outgoing sections for a node or group.
 *
 * For regular nodes: edges where dest.nodeId === nodeId (Incoming)
 * and edges where source.nodeId === nodeId (Outgoing).
 *
 * For groups (isGroup: true): collects all direct-child node IDs first,
 * then computes Incoming/Outgoing as the union of all their edges (deduplicated by edge ID).
 */

import { useEffect, useMemo } from 'react';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { useModelStore } from '../../stores/modelStore';
import { renderHeaderIcon } from '../../utils/nodeIcons';

export interface ConnectionsTabProps {
  nodeId: string;
  isGroup?: boolean;
  /** Called when the user clicks a connection item to select that edge on the canvas. */
  onSelectEdge?: (edgeId: string) => void;
  /** Called on mount with all edge IDs connected to this node, to glow them on the canvas. */
  onHighlightEdges?: (edgeIds: string[]) => void;
  /** Called on unmount to clear the edge glow. */
  onClearHighlights?: () => void;
}

interface ConnectionItem {
  edgeId: string;
  edgeName?: string;
  peerNodeId: string;
  peerLabel: string;
  peerC4Type?: string;
  direction: 'incoming' | 'outgoing';
}

export function ConnectionsTab({ nodeId, isGroup = false, onSelectEdge, onHighlightEdges, onClearHighlights }: ConnectionsTabProps) {
  const nodes = useModelStore((s) => s.nodes);
  const edges = useModelStore((s) => s.edges);

  const { incoming, outgoing } = useMemo(() => {
    // Determine the set of node IDs whose connections we collect
    let subjectIds: Set<string>;
    if (isGroup) {
      // Direct children only
      const children = Object.values(nodes)
        .filter((n) => n.parentId === nodeId)
        .map((n) => n.id);
      subjectIds = new Set(children);
    } else {
      subjectIds = new Set([nodeId]);
    }

    const incomingMap = new Map<string, ConnectionItem>();
    const outgoingMap = new Map<string, ConnectionItem>();

    for (const edge of Object.values(edges)) {
      const isTarget = subjectIds.has(edge.dest.nodeId);
      const isSource = subjectIds.has(edge.source.nodeId);

      // Avoid self-loops within the group appearing in both sections
      if (isGroup && isTarget && isSource) continue;

      if (isTarget) {
        const peerNode = nodes[edge.source.nodeId];
        incomingMap.set(edge.id, {
          edgeId: edge.id,
          edgeName: edge.name,
          peerNodeId: edge.source.nodeId,
          peerLabel: peerNode?.data.label ?? edge.source.nodeId,
          peerC4Type:
            peerNode?.data.c4Type ??
            (peerNode?.data.registryType as string | undefined) ??
            (peerNode?.data.c4Level as string | undefined),
          direction: 'incoming',
        });
      }

      if (isSource) {
        const peerNode = nodes[edge.dest.nodeId];
        outgoingMap.set(edge.id, {
          edgeId: edge.id,
          edgeName: edge.name,
          peerNodeId: edge.dest.nodeId,
          peerLabel: peerNode?.data.label ?? edge.dest.nodeId,
          peerC4Type:
            peerNode?.data.c4Type ??
            (peerNode?.data.registryType as string | undefined) ??
            (peerNode?.data.c4Level as string | undefined),
          direction: 'outgoing',
        });
      }
    }

    return {
      incoming: Array.from(incomingMap.values()),
      outgoing: Array.from(outgoingMap.values()),
    };
  }, [nodeId, isGroup, nodes, edges]);

  // Glow all connected edges while this tab is visible; clear on unmount
  useEffect(() => {
    const allEdgeIds = [...incoming.map((i) => i.edgeId), ...outgoing.map((o) => o.edgeId)];
    onHighlightEdges?.(allEdgeIds);
    return () => {
      onClearHighlights?.();
    };
  // Re-highlight whenever the connection list changes (e.g. edge added/removed)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming, outgoing]);

  return (
    <div style={{ color: '#E5E5E5' }}>
      {/* Incoming section */}
      <div className="mb-4">
        <div className="flex items-center gap-1.5 mb-2">
          <ArrowDown className="h-3 w-3" style={{ color: '#888888' }} />
          <span
            className="text-xs font-medium uppercase tracking-wide"
            style={{ color: '#888888', fontFamily: "'Inter', sans-serif" }}
          >
            Incoming
          </span>
          <span
            className="text-xs ml-auto"
            style={{ color: '#333333', fontFamily: "'JetBrains Mono', monospace" }}
          >
            {incoming.length}
          </span>
        </div>
        {incoming.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="space-y-1.5">
            {incoming.map((item) => (
              <ConnectionListItem key={item.edgeId} item={item} onSelectEdge={onSelectEdge} />
            ))}
          </ul>
        )}
      </div>

      {/* Divider */}
      <div className="mb-4" style={{ borderTop: '1px solid #333333' }} />

      {/* Outgoing section */}
      <div className="mb-4">
        <div className="flex items-center gap-1.5 mb-2">
          <ArrowUp className="h-3 w-3" style={{ color: '#888888' }} />
          <span
            className="text-xs font-medium uppercase tracking-wide"
            style={{ color: '#888888', fontFamily: "'Inter', sans-serif" }}
          >
            Outgoing
          </span>
          <span
            className="text-xs ml-auto"
            style={{ color: '#333333', fontFamily: "'JetBrains Mono', monospace" }}
          >
            {outgoing.length}
          </span>
        </div>
        {outgoing.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="space-y-1.5">
            {outgoing.map((item) => (
              <ConnectionListItem key={item.edgeId} item={item} onSelectEdge={onSelectEdge} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ConnectionListItem({
  item,
  onSelectEdge,
}: {
  item: ConnectionItem;
  onSelectEdge?: (edgeId: string) => void;
}) {
  const icon = renderHeaderIcon(item.peerC4Type);

  return (
    <li
      className="flex items-start gap-2 py-1 px-2 transition-colors"
      style={{ backgroundColor: 'transparent', cursor: onSelectEdge ? 'pointer' : 'default' }}
      onClick={() => onSelectEdge?.(item.edgeId)}
      onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'rgba(255,255,255,0.04)'; }}
      onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
    >
      {icon ? (
        <span className="mt-0.5 shrink-0" style={{ color: '#888888' }}>{icon}</span>
      ) : (
        <span
          className="h-4 w-4 shrink-0 mt-0.5"
          style={{ backgroundColor: 'rgba(51,51,51,0.5)', borderRadius: '50%' }}
        />
      )}
      <div className="min-w-0">
        <div
          className="text-sm truncate"
          style={{ color: '#E5E5E5', fontFamily: "'JetBrains Mono', monospace", fontSize: '12px' }}
        >
          {item.peerLabel}
        </div>
        {item.edgeName && (
          <div
            className="text-xs truncate"
            style={{ color: '#888888', fontFamily: "'JetBrains Mono', monospace" }}
          >
            {item.edgeName}
          </div>
        )}
      </div>
    </li>
  );
}

function EmptyState() {
  return (
    <div className="flex items-center gap-2 px-2 py-1" style={{ color: '#888888' }}>
      <Minus className="h-3 w-3" />
      <span
        className="text-xs"
        style={{ fontFamily: "'JetBrains Mono', monospace" }}
      >
        No connections
      </span>
    </div>
  );
}
