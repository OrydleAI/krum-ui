/**
 * ConnectionsTab — Incoming / Outgoing sections for a node or group.
 *
 * For regular nodes: edges where dest.nodeId === nodeId (Incoming)
 * and edges where source.nodeId === nodeId (Outgoing).
 *
 * For groups (isGroup: true): collects all direct-child node IDs first,
 * then computes Incoming/Outgoing as the union of all their edges (deduplicated by edge ID).
 */

import { useMemo } from 'react';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { useModelStore } from '../../stores/modelStore';
import { renderHeaderIcon } from '../../utils/nodeIcons';

export interface ConnectionsTabProps {
  nodeId: string;
  isGroup?: boolean;
}

interface ConnectionItem {
  edgeId: string;
  edgeName?: string;
  peerNodeId: string;
  peerLabel: string;
  peerC4Type?: string;
  direction: 'incoming' | 'outgoing';
}

export function ConnectionsTab({ nodeId, isGroup = false }: ConnectionsTabProps) {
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

  return (
    <div className="text-slate-300">
      {/* Incoming section */}
      <div className="mb-4">
        <div className="flex items-center gap-1.5 mb-2">
          <ArrowDown className="h-3 w-3 text-slate-500" />
          <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">
            Incoming
          </span>
          <span className="text-xs text-slate-600 ml-auto">{incoming.length}</span>
        </div>
        {incoming.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="space-y-1.5">
            {incoming.map((item) => (
              <ConnectionItem key={item.edgeId} item={item} />
            ))}
          </ul>
        )}
      </div>

      {/* Divider */}
      <div className="border-t mb-4" style={{ borderColor: 'rgba(38, 38, 38, 0.6)' }} />

      {/* Outgoing section */}
      <div className="mb-4">
        <div className="flex items-center gap-1.5 mb-2">
          <ArrowUp className="h-3 w-3 text-slate-500" />
          <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">
            Outgoing
          </span>
          <span className="text-xs text-slate-600 ml-auto">{outgoing.length}</span>
        </div>
        {outgoing.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="space-y-1.5">
            {outgoing.map((item) => (
              <ConnectionItem key={item.edgeId} item={item} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ConnectionItem({ item }: { item: ConnectionItem }) {
  const icon = renderHeaderIcon(item.peerC4Type);

  return (
    <li className="flex items-start gap-2 py-1 px-2 rounded-lg hover:bg-white/5 transition-colors">
      {icon ? (
        <span className="text-slate-400 mt-0.5 shrink-0">{icon}</span>
      ) : (
        <span className="h-4 w-4 rounded-full bg-slate-700/50 shrink-0 mt-0.5" />
      )}
      <div className="min-w-0">
        <div className="text-sm text-slate-300 truncate">{item.peerLabel}</div>
        {item.edgeName && (
          <div className="text-xs text-slate-500 truncate">{item.edgeName}</div>
        )}
      </div>
    </li>
  );
}

function EmptyState() {
  return (
    <div className="flex items-center gap-2 px-2 py-1 text-slate-600">
      <Minus className="h-3 w-3" />
      <span className="text-xs">No connections</span>
    </div>
  );
}
