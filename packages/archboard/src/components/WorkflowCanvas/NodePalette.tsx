import React, { useMemo, useState, useCallback } from 'react';
import { BoxSelect, Cog, Database, Globe, Package, User, ChevronRight, Plus } from 'lucide-react';
import type { NodeType, ViewKind, ModelNode } from '../../types/workflow';
import { useModelStore } from '../../stores/modelStore';
import { getPaletteNodeTypesForView, resolveVisibleSets } from '../../stores/viewDerived';

/**
 * Props for the NodePalette component
 */
interface NodePaletteProps {
  /** Handler for when a node starts being dragged from the palette */
  onNodeDragStart: (event: React.DragEvent, nodeType: NodeType) => void;
  /** Handler for when a node is selected (clicked) from the palette */
  onNodeSelect?: (nodeType: NodeType) => void;
  /** Additional CSS classes to apply to the palette container */
  className?: string;
  /** Whether the palette is visible */
  isOpen?: boolean;
  /** Current active view kind — controls which node types are available */
  activeViewKind?: ViewKind;
  /** Handler for adding an existing (hidden) model node to the current view */
  onExistingNodeAdd?: (nodeId: string) => void;
  /** Handler for selecting an existing (already visible) model node on the canvas */
  onExistingNodeSelect?: (nodeId: string) => void;
}

/**
 * C4 Model node type definition
 */
interface PaletteItem {
  readonly c4Type: 'system' | 'person' | 'container' | 'component' | 'store' | 'group';
  readonly label: string;
  readonly iconKey: 'system' | 'person' | 'container' | 'component' | 'store' | 'group';
  readonly description: string;
}

/**
 * Available node types following C4 Model architecture
 * @see https://c4model.com/
 */
const PALETTE_ITEMS: readonly PaletteItem[] = [
  {
    c4Type: 'system',
    label: 'System',
    iconKey: 'system',
    description: 'Top-level system boundary',
  },
  {
    c4Type: 'person',
    label: 'Person',
    iconKey: 'person',
    description: 'External actor or user',
  },
  {
    c4Type: 'container',
    label: 'Container',
    iconKey: 'container',
    description: 'Executable unit',
  },
  {
    c4Type: 'store',
    label: 'Data Store',
    iconKey: 'store',
    description: 'Database or persistent storage',
  },
  {
    c4Type: 'component',
    label: 'Component',
    iconKey: 'component',
    description: 'Internal module or capability',
  },
  {
    c4Type: 'group',
    label: 'Group',
    iconKey: 'group',
    description: 'Visual grouping container',
  },
] as const;

/** Styling constants matching the SidePanel design system */
const STYLES = {
  container: '',
  header: 'px-4 py-3 flex items-center',
  headerTitle: 'text-sm font-bold tracking-tight uppercase',
  content: 'space-y-2',
  item: 'flex cursor-pointer items-center gap-3 px-5 py-5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]',
  itemIcon: 'text-xl',
  itemTextContainer: 'flex flex-col text-left',
  itemLabel: 'text-sm font-semibold',
  itemDescription: 'text-xs',
  sectionHeader: 'mt-4 px-4 py-3 flex items-center',
} as const;

function renderPaletteIcon(iconKey: PaletteItem['iconKey']): React.JSX.Element {
  const iconClass = 'h-5 w-5';

  switch (iconKey) {
    case 'system':
      return <Globe className={iconClass} />;
    case 'person':
      return <User className={iconClass} />;
    case 'container':
      return <Package className={iconClass} />;
    case 'store':
      return <Database className={iconClass} />;
    case 'component':
      return <Cog className={iconClass} />;
    case 'group':
      return <BoxSelect className={iconClass} />;
    default:
      return <Package className={iconClass} />;
  }
}

function renderSmallIcon(c4Type: string): React.JSX.Element {
  const iconStyle = { color: '#808080', flexShrink: 0 as const };
  const cls = 'h-3.5 w-3.5';
  switch (c4Type) {
    case 'system': return <Globe className={cls} style={iconStyle} />;
    case 'person': return <User className={cls} style={iconStyle} />;
    case 'container': return <Package className={cls} style={iconStyle} />;
    case 'store': return <Database className={cls} style={iconStyle} />;
    case 'component': return <Cog className={cls} style={iconStyle} />;
    case 'group': return <BoxSelect className={cls} style={iconStyle} />;
    default: return <Package className={cls} style={iconStyle} />;
  }
}

/**
 * A node in the hierarchy tree built from model nodes via c4ParentId.
 */
interface TreeNode {
  node: ModelNode;
  children: TreeNode[];
  /** Whether this node is already rendered on the canvas in the current view */
  isVisible: boolean;
  /** Whether this node has a child view but is not placed in ANY diagram */
  hasOrphanedChildView?: boolean;
}

/**
 * Build a flat list of ModelNodes into a parent-child tree using c4ParentId.
 * Nodes whose c4ParentId does not point to another node in the list become roots.
 */
function buildNodeTree(
  allNodes: ModelNode[], 
  visibleIds: Set<string>,
  globallyVisibleNodeIds: Set<string>,
  nodeToChildView: Record<string, string>
): TreeNode[] {
  const idSet = new Set(allNodes.map((n) => n.id));
  const byParent = new Map<string, ModelNode[]>();
  const roots: ModelNode[] = [];

  for (const node of allNodes) {
    const parentId = node.c4ParentId && idSet.has(node.c4ParentId) ? node.c4ParentId : null;
    if (parentId) {
      if (!byParent.has(parentId)) byParent.set(parentId, []);
      byParent.get(parentId)!.push(node);
    } else {
      roots.push(node);
    }
  }

  function makeTreeNode(node: ModelNode): TreeNode {
    const children = (byParent.get(node.id) ?? []).map(makeTreeNode);
    const isVisible = visibleIds.has(node.id);
    const hasOrphanedChildView = !globallyVisibleNodeIds.has(node.id) && !!nodeToChildView[node.id];

    return { node, children, isVisible, hasOrphanedChildView };
  }

  return roots.map(makeTreeNode);
}

/**
 * A single row in the existing-nodes hierarchy tree.
 * Handles expand/collapse and action (add hidden / select visible).
 */
interface TreeNodeRowProps {
  treeNode: TreeNode;
  depth: number;
  expandedIds: Set<string>;
  onToggle: (id: string) => void;
  onAdd?: (id: string) => void;
  onSelect?: (id: string) => void;
}

import { AlertTriangle } from 'lucide-react';

const TreeNodeRow: React.FC<TreeNodeRowProps> = ({
  treeNode,
  depth,
  expandedIds,
  onToggle,
  onAdd,
  onSelect,
}) => {
  const { node, children, isVisible } = treeNode;
  const hasChildren = children.length > 0;
  const isExpanded = expandedIds.has(node.id);
  const c4Type = node.data?.c4Type ?? '';
  const label = node.data?.label ?? node.id;

  const handleRowClick = () => {
    if (isVisible) {
      onSelect?.(node.id);
    } else {
      onAdd?.(node.id);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleRowClick();
    }
  };

  const handleChevronClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggle(node.id);
  };

  return (
    <div>
      <div
        className={`flex items-center gap-1.5 py-1.5 pr-2 cursor-pointer transition-colors duration-150 group ${
          isVisible ? 'opacity-50' : ''
        }`}
        style={{ paddingLeft: `${6 + depth * 14}px` }}
        role="menuitem"
        tabIndex={0}
        onClick={handleRowClick}
        onKeyDown={handleKeyDown}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLDivElement).style.backgroundColor = '#1a1a1a';
          if (isVisible) (e.currentTarget as HTMLDivElement).style.opacity = '0.75';
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLDivElement).style.backgroundColor = 'transparent';
          if (isVisible) (e.currentTarget as HTMLDivElement).style.opacity = '0.5';
        }}
        aria-label={
          isVisible
            ? `Select ${label} on canvas`
            : `Add ${label} to this view`
        }
      >
        {/* Chevron — always takes space; only interactive if has children */}
        <button
          className={`shrink-0 rounded-none p-0.5 transition-transform duration-150 ${
            hasChildren
              ? 'cursor-pointer'
              : 'invisible pointer-events-none'
          }`}
          style={{ borderRadius: 0 }}
          onMouseEnter={(e) => { if (hasChildren) (e.currentTarget as HTMLElement).style.backgroundColor = '#282828'; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
          onClick={hasChildren ? handleChevronClick : undefined}
          tabIndex={-1}
          aria-hidden={!hasChildren}
        >
          <ChevronRight
            className={`h-3 w-3 transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}
            style={{ color: '#555555' }}
          />
        </button>

        {/* C4 type icon */}
        {renderSmallIcon(c4Type)}

        {/* Label */}
        <span className="flex-1 truncate text-xs font-medium min-w-0 flex items-center gap-1.5" style={{ color: '#E5E5E5' }}>
          {label}
          {treeNode.hasOrphanedChildView && (
            <div title="This node has an orphaned child view because it is not placed in any diagram.">
              <AlertTriangle className="h-3 w-3 text-yellow-500" />
            </div>
          )}
        </span>

        {/* Action indicator */}
        {isVisible ? (
          <span className="shrink-0 text-[9px] uppercase tracking-wide font-semibold pr-1" style={{ color: '#555555' }}>
            on canvas
          </span>
        ) : (
          <button
            className="shrink-0 flex items-center justify-center h-4 w-4 rounded-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 mr-1 cursor-pointer"
            style={{ borderRadius: 0, color: '#808080' }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = '#282828'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
            tabIndex={-1}
            aria-label={`Add ${label}`}
            onClick={(e) => { e.stopPropagation(); onAdd?.(treeNode.node.id); }}
          >
            <Plus className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Children — rendered when expanded */}
      {hasChildren && isExpanded && (
        <div>
          {children.map((child) => (
            <TreeNodeRow
              key={child.node.id}
              treeNode={child}
              depth={depth + 1}
              expandedIds={expandedIds}
              onToggle={onToggle}
              onAdd={onAdd}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * NodePalette - Interactive panel for adding C4 Model nodes to the canvas
 *
 * Displays available node types filtered by the current view kind, plus a hierarchical
 * section showing all model nodes of relevant types. Hidden nodes can be added to the
 * view; already-visible nodes can be selected on the canvas.
 */
const NodePalette: React.FC<NodePaletteProps> = ({
  onNodeDragStart,
  onNodeSelect,
  className = '',
  isOpen = true,
  activeViewKind = 'context',
  onExistingNodeAdd,
  onExistingNodeSelect,
}) => {
  // Hooks must be before any early return
  const modelNodes = useModelStore((s) => s.nodes);
  const modelEdges = useModelStore((s) => s.edges);
  const activeViewId = useModelStore((s) => s.activeViewId);
  const views = useModelStore((s) => s.views);
  const viewConfig = useModelStore((s) => s.viewConfig);
  const nodeToChildView = useModelStore((s) => s.nodeToChildView);

  // Expand/collapse state for tree rows — starts fully collapsed
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const allowedTypes = useMemo(
    () => getPaletteNodeTypesForView(activeViewKind),
    [activeViewKind]
  );

  const filteredPaletteItems = useMemo(
    () => PALETTE_ITEMS.filter((item) => item.c4Type === 'group' || allowedTypes.includes(item.c4Type)),
    [allowedTypes]
  );

  // Compute all relevant model nodes (both visible and hidden) and the visible set
  const { visibleNodeIds, allRelevantNodes, globallyVisibleNodeIds } = useMemo(() => {
    const view = views[activeViewId];
    if (!view) return { visibleNodeIds: new Set<string>(), allRelevantNodes: [], globallyVisibleNodeIds: new Set<string>() };
    const { nodeIds } = resolveVisibleSets(modelNodes, modelEdges, view, viewConfig);
    
    // Resolving across all diagrams to figure out global true visibility 
    const globalVis = new Set<string>();
    for (const v of Object.values(views)) {
      const vResult = resolveVisibleSets(modelNodes, modelEdges, v, viewConfig);
      for (const id of vResult.nodeIds) {
        if (v.scopeNodeId !== id) {
          globalVis.add(id);
        }
      }
    }

    const relevant = Object.values(modelNodes).filter((node) => {
      const c4Type = node.data?.c4Type ?? '';
      return allowedTypes.includes(c4Type);
    });
    return { visibleNodeIds: nodeIds, allRelevantNodes: relevant, globallyVisibleNodeIds: globalVis };
  }, [modelNodes, modelEdges, activeViewId, views, viewConfig, allowedTypes]);

  // Build the hierarchy tree from the flat list
  const tree = useMemo(
    () => buildNodeTree(allRelevantNodes, visibleNodeIds, globallyVisibleNodeIds, nodeToChildView),
    [allRelevantNodes, visibleNodeIds, globallyVisibleNodeIds, nodeToChildView]
  );

  const handleToggle = useCallback((nodeId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }, []);

  if (!isOpen) {
    return null;
  }

  /**
   * Converts a palette item to a NodeType for the workflow system.
   * Group items use type 'group' so the drop handler can detect them;
   * c4Type is omitted for group since it is not a C4 semantic type.
   */
  const buildNodeType = (item: PaletteItem): NodeType => {
    if (item.c4Type === 'group') {
      return {
        type: 'group',
        label: item.label,
        icon: item.iconKey,
        data: {
          label: item.label,
          description: item.description,
          // c4Type intentionally omitted — group detection uses nodeType.type === 'group'
        },
      };
    }
    return {
      type: 'workflow',
      label: item.label,
      icon: item.iconKey,
      data: {
        label: item.label,
        description: item.description,
        c4Type: item.c4Type,
      },
    };
  };

  /**
   * Handles keyboard interaction for node selection
   */
  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
    nodeType: NodeType
  ): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onNodeSelect?.(nodeType);
    }
  };

  const showExistingSection =
    allRelevantNodes.length > 0 && (onExistingNodeAdd != null || onExistingNodeSelect != null);

  return (
    <div
      className={STYLES.container}
      role="menu"
      aria-label="Node palette"
      style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
    >
      {/* Header — fixed height, never shrinks */}
      <header
        className={STYLES.header}
        style={{ borderBottom: '1px solid #333333' }}
      >
        <h2 className={STYLES.headerTitle} style={{ color: '#E5E5E5', fontFamily: "'Inter', sans-serif" }}>
          Add Node
        </h2>
      </header>

      {/* Node type grid — intrinsic height */}
      <div className="grid grid-cols-2 gap-2 px-3 py-3" role="group" aria-label="Available node types">
        {filteredPaletteItems.map((item) => {
          const nodeType = buildNodeType(item);

          return (
            <div
              key={item.c4Type}
              className={STYLES.item}
              role="menuitem"
              tabIndex={0}
              draggable={true}
              onDragStart={(event) => onNodeDragStart(event, nodeType)}
              onClick={() => onNodeSelect?.(nodeType)}
              onKeyDown={(event) => handleKeyDown(event, nodeType)}
              onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.backgroundColor = '#1a1a1a'; (e.currentTarget as HTMLDivElement).style.borderColor = '#404040'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.backgroundColor = 'transparent'; (e.currentTarget as HTMLDivElement).style.borderColor = '#333333'; }}
              aria-label={`Add ${item.label}`}
              style={{
                backgroundColor: 'transparent',
                border: '1px solid #333333',
                borderRadius: 0,
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '12px 8px',
              }}
            >
              <span className={STYLES.itemIcon} style={{ color: '#808080' }} aria-hidden="true">
                {renderPaletteIcon(item.iconKey)}
              </span>
              <span className={STYLES.itemLabel} style={{ color: '#E5E5E5' }}>{item.label}</span>
            </div>
          );
        })}
      </div>

      {/* Existing nodes — grows row-by-row; capped at 6 visible rows then scrolls */}
      {showExistingSection && (
        <>
          <div className={STYLES.sectionHeader} style={{ borderBottom: '1px solid #333333' }}>
            <h3 className={STYLES.headerTitle} style={{ color: '#E5E5E5', fontFamily: "'Inter', sans-serif" }}>
              Existing Nodes
            </h3>
          </div>
          <div
            className="space-y-0.5 py-1"
            role="group"
            aria-label="Existing model nodes"
            style={{ maxHeight: '186px', overflowY: 'auto' }}
          >
            {tree.map((treeNode) => (
              <TreeNodeRow
                key={treeNode.node.id}
                treeNode={treeNode}
                depth={0}
                expandedIds={expandedIds}
                onToggle={handleToggle}
                onAdd={onExistingNodeAdd}
                onSelect={onExistingNodeSelect}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};

NodePalette.displayName = 'NodePalette';

export default NodePalette;
