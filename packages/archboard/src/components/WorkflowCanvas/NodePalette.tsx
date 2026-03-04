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
  /** Whether the palette is in edge insertion mode (disables drag-and-drop) */
  isEdgeInsertionMode?: boolean;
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

/** Styling constants for glassy, frosted theme matching WorkflowNodes */
const STYLES = {
  container: 'text-slate-100',
  header: 'border-b border-[rgba(38,38,38,0.5)] px-4 py-2 flex flex-col justify-center mb-4',
  headerSubtitle: 'text-xs font-semibold uppercase tracking-wide text-slate-400',
  headerTitle: 'text-base font-semibold text-slate-100',
  content: 'space-y-2',
  item: 'flex cursor-pointer items-center gap-3 rounded-lg border border-[rgba(38,38,38,0.4)] px-5 py-5 transition-all duration-200 hover:border-[rgba(58,58,58,0.7)] hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]',
  itemIcon: 'text-xl',
  itemTextContainer: 'flex flex-col text-left',
  itemLabel: 'text-sm font-semibold text-slate-100',
  itemDescription: 'text-xs text-slate-400',
  sectionHeader: 'mt-4 border-b border-[rgba(38,38,38,0.5)] px-4 py-2 flex flex-col justify-center mb-2',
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
  const iconClass = 'h-3.5 w-3.5 text-slate-400 shrink-0';
  switch (c4Type) {
    case 'system': return <Globe className={iconClass} />;
    case 'person': return <User className={iconClass} />;
    case 'container': return <Package className={iconClass} />;
    case 'store': return <Database className={iconClass} />;
    case 'component': return <Cog className={iconClass} />;
    case 'group': return <BoxSelect className={iconClass} />;
    default: return <Package className={iconClass} />;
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
}

/**
 * Build a flat list of ModelNodes into a parent-child tree using c4ParentId.
 * Nodes whose c4ParentId does not point to another node in the list become roots.
 */
function buildNodeTree(allNodes: ModelNode[], visibleIds: Set<string>): TreeNode[] {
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
    return { node, children, isVisible: visibleIds.has(node.id) };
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
        className={`flex items-center gap-1.5 py-1.5 pr-2 rounded-md cursor-pointer transition-colors duration-150 group ${
          isVisible
            ? 'opacity-50 hover:opacity-75 hover:bg-white/5'
            : 'hover:bg-white/5'
        }`}
        style={{ paddingLeft: `${6 + depth * 14}px` }}
        role="menuitem"
        tabIndex={0}
        onClick={handleRowClick}
        onKeyDown={handleKeyDown}
        aria-label={
          isVisible
            ? `Select ${label} on canvas`
            : `Add ${label} to this view`
        }
      >
        {/* Chevron — always takes space; only interactive if has children */}
        <button
          className={`shrink-0 rounded p-0.5 transition-transform duration-150 ${
            hasChildren
              ? 'hover:bg-white/10 cursor-pointer'
              : 'invisible pointer-events-none'
          }`}
          onClick={hasChildren ? handleChevronClick : undefined}
          tabIndex={-1}
          aria-hidden={!hasChildren}
        >
          <ChevronRight
            className={`h-3 w-3 text-slate-500 transition-transform duration-150 ${
              isExpanded ? 'rotate-90' : ''
            }`}
          />
        </button>

        {/* C4 type icon */}
        {renderSmallIcon(c4Type)}

        {/* Label */}
        <span className="flex-1 truncate text-xs font-medium text-slate-200 min-w-0">
          {label}
        </span>

        {/* Action indicator */}
        {isVisible ? (
          <span className="shrink-0 text-[9px] uppercase tracking-wide text-slate-600 font-semibold pr-1">
            on canvas
          </span>
        ) : (
          <Plus className="shrink-0 h-3 w-3 text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity duration-100 mr-1" />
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
  isEdgeInsertionMode = false,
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
  const { visibleNodeIds, allRelevantNodes } = useMemo(() => {
    const view = views[activeViewId];
    if (!view) return { visibleNodeIds: new Set<string>(), allRelevantNodes: [] };
    const { nodeIds } = resolveVisibleSets(modelNodes, modelEdges, view, viewConfig);
    const relevant = Object.values(modelNodes).filter((node) => {
      const c4Type = node.data?.c4Type ?? '';
      return allowedTypes.includes(c4Type);
    });
    return { visibleNodeIds: nodeIds, allRelevantNodes: relevant };
  }, [modelNodes, modelEdges, activeViewId, views, viewConfig, allowedTypes]);

  // Build the hierarchy tree from the flat list
  const tree = useMemo(
    () => buildNodeTree(allRelevantNodes, visibleNodeIds),
    [allRelevantNodes, visibleNodeIds]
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
      className={`${STYLES.container} ${className}`.trim()}
      role="menu"
      aria-label="Node palette"
    >
      {/* Header Section */}
      <header className={STYLES.header}>
        <div className={STYLES.headerSubtitle}>New node</div>
        <h2 className={STYLES.headerTitle}>Choose a canonical type</h2>
      </header>

      {/* Node Items */}
      <div className={STYLES.content} role="group" aria-label="Available node types">
        {filteredPaletteItems.map((item) => {
          const nodeType = buildNodeType(item);

          return (
            <div
              key={item.c4Type}
              className={STYLES.item}
              role="menuitem"
              tabIndex={0}
              draggable={!isEdgeInsertionMode}
              onDragStart={(event) => onNodeDragStart(event, nodeType)}
              onClick={() => onNodeSelect?.(nodeType)}
              onKeyDown={(event) => handleKeyDown(event, nodeType)}
              aria-label={`Add ${item.label}: ${item.description}`}
              style={{
                backgroundColor: 'rgba(32, 32, 32, 0.7)',
              }}
            >
              <span className={STYLES.itemIcon} aria-hidden="true">
                {renderPaletteIcon(item.iconKey)}
              </span>
              <div className={STYLES.itemTextContainer}>
                <span className={STYLES.itemLabel}>{item.label}</span>
                <span className={STYLES.itemDescription}>{item.description}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Existing nodes section — hierarchical tree of all relevant model nodes */}
      {showExistingSection && (
        <>
          <div className={STYLES.sectionHeader}>
            <div className={STYLES.headerSubtitle}>Existing nodes</div>
            <h2 className="text-sm font-semibold text-slate-100">Add or select</h2>
          </div>
          <div
            className="space-y-0.5 px-1"
            role="group"
            aria-label="Existing model nodes"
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
