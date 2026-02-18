import React from 'react';
import { Cog, Globe, Package, User } from 'lucide-react';
import type { NodeType } from '../../types/workflow';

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
}

/**
 * C4 Model node type definition
 */
interface PaletteItem {
  readonly c4Type: 'system' | 'person' | 'container' | 'component';
  readonly label: string;
  readonly iconKey: 'system' | 'person' | 'container' | 'component';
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
    description: 'Executable unit or data store',
  },
  {
    c4Type: 'component',
    label: 'Component',
    iconKey: 'component',
    description: 'Internal module or capability',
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
    case 'component':
      return <Cog className={iconClass} />;
    default:
      return <Package className={iconClass} />;
  }
}

/**
 * NodePalette - Interactive panel for adding C4 Model nodes to the canvas
 *
 * Displays available node types (System, Person, Container, Component) that users
 * can either drag-and-drop onto the canvas or click to place at a specific position.
 *
 * @example
 * ```tsx
 * <NodePalette
 *   onNodeDragStart={handleDragStart}
 *   onNodeSelect={handleNodeClick}
 *   isOpen={isPaletteVisible}
 *   isEdgeInsertionMode={false}
 * />
 * ```
 */
const NodePalette: React.FC<NodePaletteProps> = ({
  onNodeDragStart,
  onNodeSelect,
  isEdgeInsertionMode = false,
  className = '',
  isOpen = true,
}) => {
  if (!isOpen) {
    return null;
  }

  /**
   * Converts a palette item to a NodeType for the workflow system
   */
  const buildNodeType = (item: PaletteItem): NodeType => ({
    type: 'workflow',
    label: item.label,
    icon: item.iconKey,
    data: {
      label: item.label,
      description: item.description,
      c4Type: item.c4Type,
    },
  });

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
        {PALETTE_ITEMS.map((item) => {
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
    </div>
  );
};

NodePalette.displayName = 'NodePalette';

export default NodePalette;
