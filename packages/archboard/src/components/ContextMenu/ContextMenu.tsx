import React from 'react';
import { useEffect, useRef, Fragment } from 'react';
import { useWorkflowStore } from '../../stores/workflowStore';
import type { Node } from '@xyflow/react';
import {
  Ban,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Expand,
  FolderClosed,
  FolderOpen,
  GitFork,
  Group,
  Minimize2,
  Palette,
  Pencil,
  Plus,
  Scissors,
  SquareCheck,
  StickyNote,
  Trash2,
  Ungroup,
  Unlink,
  WandSparkles,
} from 'lucide-react';

interface ActionMenuItem {
  action: string;
  label: string;
  shortcut?: string | string[];
  icon: React.ReactNode;
  danger?: boolean;
}

interface SeparatorMenuItem {
  type: 'separator';
}

type MenuItem = ActionMenuItem | SeparatorMenuItem;

interface ContextMenuProps {
  onAction?: (action: string) => void;
  selectedNodes?: Node[];
}

function ContextMenu({ onAction, selectedNodes = [] }: ContextMenuProps): React.JSX.Element | null {
  const menuRef = useRef<HTMLDivElement>(null);
  const { contextMenu, closeMenu } = useWorkflowStore();
  const iconClass = 'h-3.5 w-3.5';
  const classes = {
    contextMenu:
      'fixed z-[9999] min-w-[200px] border rounded-none px-0 py-1 shadow-lg',
    separator: 'my-1 h-px',
    menuItem:
      'flex w-full cursor-pointer items-center justify-between border-none bg-transparent px-3 py-1.5 text-left text-sm transition-colors',
    menuItemDanger: 'text-[#FF4A4A] hover:bg-[rgba(255,74,74,0.08)] hover:text-[#FF4A4A]',
    menuItemSafe: 'text-[var(--dashboard-text)] hover:bg-[var(--dashboard-surface-subtle)]',
    menuItemIcon: 'shrink-0',
    menuItemLabel: 'ml-2 flex-1 text-left',
    shortcutContainer: 'ml-auto text-xs text-[var(--dashboard-text-muted)]',
    shortcutKey:
      'bg-[var(--dashboard-surface-elevated)] px-1 py-0.5 font-mono text-xs text-[var(--dashboard-text)]',
    shortcutSeparator: 'mx-1',
  } as const;

  // Check if any selected nodes are sticky notes
  const hasSelectedStickyNotes = selectedNodes.some(node => node.type === 'sticky-note');
  const hasSelectedRegularNodes = selectedNodes.some(node => node.type !== 'sticky-note');

  // Check grouping conditions - require at least 2 non-sticky-note nodes to group
  const groupableNodes = selectedNodes.filter(node => node.type !== 'sticky-note');
  const canGroup = groupableNodes.length >= 2;

  // Check if selected nodes are grouped (have a parentId) or are group nodes themselves
  const hasGroupedNodes = selectedNodes.some(node =>
    node.parentId || node.type === 'group' || (node.type === 'custom' && node.data?.originalType === 'group')
  );
  const canUngroup = hasGroupedNodes && selectedNodes.length >= 1 && !selectedNodes.some(n => n.data?.isScopeGroup);

  // Check detach conditions - can detach if single node has a parent group
  const canDetach = selectedNodes.length === 1 && selectedNodes.some(node =>
    node.parentId && node.type !== 'group' // Only non-group nodes can be detached
  );

  // Check collapse/expand conditions for groups and C4 nodes
  const selectedNode = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const isGroupNode = selectedNode && (
    selectedNode.type === 'group' ||
    (selectedNode.type === 'custom' && selectedNode.data?.originalType === 'group')
  );
  const isC4Node = selectedNode && selectedNode.data?.c4Level &&
    selectedNode.data?.children &&
    Array.isArray(selectedNode.data.children) &&
    selectedNode.data.children.length > 0;

  const canCollapse = selectedNode && !selectedNode.data?.isScopeGroup && (
    (isGroupNode && !selectedNode.data?.isCollapsed) ||
    (isC4Node && !selectedNode.data?.collapsed)
  );
  const canExpand = selectedNode && !selectedNode.data?.isScopeGroup && (
    (isGroupNode && selectedNode.data?.isCollapsed) ||
    (isC4Node && selectedNode.data?.collapsed)
  );

  // Drillable node: single non-group node with a drillable C4 type
  const isDrillableNode = Boolean(
    selectedNode &&
    !isGroupNode &&
    ['system', 'container', 'store'].includes(String(selectedNode.data?.c4Type ?? ''))
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as HTMLElement)) {
        closeMenu();
      }
    };

    const handleEscapeKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenu();
      }
    };

    if (contextMenu.menuType !== 'none') {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscapeKey);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, [contextMenu.menuType, closeMenu]);

  if (contextMenu.menuType === 'none') {
    return null;
  }

  function handleMenuAction(action: string): void {
    onAction?.(action);
    if (action !== 'change-color') {
      closeMenu();
    }
  }

  function handleSpecialAction(action: string): void {
    handleMenuAction(action);
  }

  const globalMenuItems: MenuItem[] = [
    { action: 'add-node', label: 'Add node', shortcut: 'Tab', icon: <Plus className={iconClass} /> },
    { action: 'add-sticky', label: 'Sticky note', shortcut: 'Shift+S', icon: <StickyNote className={iconClass} /> },
    { type: 'separator' },
    { action: 'select-all', label: 'Select all', shortcut: ['Ctrl', 'A'], icon: <SquareCheck className={iconClass} /> },
    { action: 'expand-all', label: 'Expand all', shortcut: 'Shift+E', icon: <Expand className={iconClass} /> },
    { action: 'reduce-all', label: 'Reduce all', shortcut: 'Shift+R', icon: <Minimize2 className={iconClass} /> },
    { action: 'tidy-up', label: 'Tidy up', shortcut: 'T', icon: <WandSparkles className={iconClass} /> },
    { type: 'separator' },
    { action: 'paste', label: 'Paste', shortcut: ['Ctrl', 'V'], icon: <ClipboardPaste className={iconClass} /> },
  ];

  const nodeMenuItems: MenuItem[] = [
    { action: 'rename', label: 'Rename', shortcut: 'F2', icon: <Pencil className={iconClass} /> },
    { action: 'copy', label: 'Copy', shortcut: ['Ctrl', 'C'], icon: <Copy className={iconClass} /> },
    { action: 'cut', label: 'Cut', shortcut: ['Ctrl', 'X'], icon: <Scissors className={iconClass} /> },
    { action: 'duplicate', label: 'Duplicate', shortcut: ['Ctrl', 'D'], icon: <CopyPlus className={iconClass} /> },
    { type: 'separator' },
    ...(canUngroup ? [{ action: 'ungroup', label: 'Ungroup', shortcut: ['Ctrl', 'Shift', 'G'], icon: <Ungroup className={iconClass} /> } as MenuItem] : []),
    ...(canDetach ? [{ action: 'detach', label: 'Detach from group', icon: <Unlink className={iconClass} /> } as MenuItem] : []),
    ...(canCollapse ? [{ action: 'collapse', label: 'Collapse', icon: <FolderClosed className={iconClass} /> } as MenuItem] : []),
    ...(canExpand ? [{ action: 'expand', label: 'Expand', icon: <FolderOpen className={iconClass} /> } as MenuItem] : []),
    ...(canUngroup || canDetach || canCollapse || canExpand ? [{ type: 'separator' } as MenuItem] : []),
    ...(isDrillableNode ? [{ action: 'drill', label: 'Drill into', icon: <GitFork className={iconClass} /> } as MenuItem] : []),
    ...(isDrillableNode ? [{ type: 'separator' } as MenuItem] : []),
    { action: 'delete', label: 'Delete', shortcut: 'Del', icon: <Trash2 className={iconClass} />, danger: true },
  ];

  const groupMenuItems: MenuItem[] = [
    { action: 'add-node-here', label: 'Add node inside', icon: <Plus className={iconClass} /> },
    { type: 'separator' },
    { action: 'rename', label: 'Rename', shortcut: 'F2', icon: <Pencil className={iconClass} /> },
    ...(canCollapse ? [{ action: 'collapse', label: 'Collapse', icon: <FolderClosed className={iconClass} /> } as MenuItem] : []),
    { type: 'separator' },
    { action: 'delete', label: 'Delete', shortcut: 'Del', icon: <Trash2 className={iconClass} />, danger: true },
  ];

  const collapsedGroupMenuItems: MenuItem[] = [
    { action: 'rename', label: 'Rename', shortcut: 'F2', icon: <Pencil className={iconClass} /> },
    { action: 'expand', label: 'Expand', icon: <FolderOpen className={iconClass} /> },
    { type: 'separator' },
    { action: 'delete', label: 'Delete', shortcut: 'Del', icon: <Trash2 className={iconClass} />, danger: true },
  ];

  const edgeMenuItems: MenuItem[] = [
    { action: 'rename', label: 'Rename', shortcut: 'F2', icon: <Pencil className={iconClass} /> },
    { type: 'separator' },
    { action: 'delete', label: 'Delete', shortcut: 'Del', icon: <Trash2 className={iconClass} />, danger: true },
  ];

  const selectionMenuItems: MenuItem[] = [
    { action: 'add-node', label: 'Add node', shortcut: 'Tab', icon: <Plus className={iconClass} /> },
    { type: 'separator' },
    // Show "Change Color" for sticky note nodes, "Rename" for regular nodes/edges
    hasSelectedStickyNotes && !hasSelectedRegularNodes
      ? { action: 'change-color', label: 'Change color', shortcut: 'F2', icon: <Palette className={iconClass} /> }
      : { action: 'rename', label: 'Rename', shortcut: 'F2', icon: <Pencil className={iconClass} /> },
    { type: 'separator' },
    { action: 'copy', label: 'Copy', shortcut: ['Ctrl', 'C'], icon: <Copy className={iconClass} /> },
    { action: 'duplicate', label: 'Duplicate', shortcut: ['Ctrl', 'D'], icon: <CopyPlus className={iconClass} /> },
    { type: 'separator' },
    // Grouping options
    ...(canGroup ? [{ action: 'group', label: 'Group', shortcut: ['Ctrl', 'G'], icon: <Group className={iconClass} /> } as MenuItem] : []),
    ...(canUngroup ? [{ action: 'ungroup', label: 'Ungroup', shortcut: ['Ctrl', 'Shift', 'G'], icon: <Ungroup className={iconClass} /> } as MenuItem] : []),
    ...(canDetach ? [{ action: 'detach', label: 'Detach from group', icon: <Unlink className={iconClass} /> } as MenuItem] : []),
    ...(canCollapse ? [{ action: 'collapse', label: 'Collapse', icon: <FolderClosed className={iconClass} /> } as MenuItem] : []),
    ...(canExpand ? [{ action: 'expand', label: 'Expand', icon: <FolderOpen className={iconClass} /> } as MenuItem] : []),
    ...(canGroup || canUngroup || canDetach || canCollapse || canExpand ? [{ type: 'separator' } as MenuItem] : []),
    { action: 'select-all', label: 'Select all', shortcut: ['Ctrl', 'A'], icon: <SquareCheck className={iconClass} /> },
    { action: 'expand-all', label: 'Expand all', shortcut: 'Shift+E', icon: <Expand className={iconClass} /> },
    { action: 'reduce-all', label: 'Reduce all', shortcut: 'Shift+R', icon: <Minimize2 className={iconClass} /> },
    { action: 'tidy-up', label: 'Tidy up', shortcut: 'T', icon: <WandSparkles className={iconClass} /> },
    { action: 'clear-selection', label: 'Clear selection', shortcut: 'Esc', icon: <Ban className={iconClass} /> },
    { type: 'separator' },
    { action: 'delete', label: 'Delete', shortcut: 'Delete', icon: <Trash2 className={iconClass} />, danger: true },
  ];

  let menuItems: MenuItem[];
  switch (contextMenu.menuType) {
    case 'canvas':
    case 'global':
      menuItems = globalMenuItems;
      break;
    case 'node':
      menuItems = nodeMenuItems;
      break;
    case 'group':
      menuItems = groupMenuItems;
      break;
    case 'collapsed-group':
      menuItems = collapsedGroupMenuItems;
      break;
    case 'edge':
      menuItems = edgeMenuItems;
      break;
    case 'selection':
      menuItems = selectionMenuItems;
      break;
    default:
      menuItems = [];
  }

  function renderShortcut(shortcut: string | string[]): React.JSX.Element {
    if (Array.isArray(shortcut)) {
      return (
        <span className={classes.shortcutContainer}>
          {shortcut.map((key, index) => (
            <Fragment key={key}>
              {index > 0 && <span className={classes.shortcutSeparator}>+</span>}
              <kbd className={classes.shortcutKey}>{key}</kbd>
            </Fragment>
          ))}
        </span>
      );
    }
    return (
      <span className={classes.shortcutContainer}>
        <kbd className={classes.shortcutKey}>{shortcut}</kbd>
      </span>
    );
  }

  return (
    <div
      ref={menuRef}
      className={classes.contextMenu}
      style={{
        left: contextMenu.position.x,
        top: contextMenu.position.y,
        backgroundColor: 'var(--dashboard-surface-elevated)',
        borderColor: 'var(--dashboard-border-subtle)',
        boxShadow: 'var(--dashboard-shadow-strong)',
      }}
      role="menu"
      aria-label="context menu"
    >
      {menuItems.map((item, index) => {
        if ('type' in item && item.type === 'separator') {
          return (
            <div
              key={index}
              className={classes.separator}
              style={{ backgroundColor: 'var(--dashboard-border-subtle)' }}
              role="separator"
            />
          );
        }

        const actionItem = item as ActionMenuItem;

        return (
          <button
            key={actionItem.action}
            onClick={() => handleSpecialAction(actionItem.action)}
            className={`${classes.menuItem} ${actionItem.danger ? classes.menuItemDanger : classes.menuItemSafe}`}
            role="menuitem"
            aria-label={actionItem.label}
          >
            <span className={classes.menuItemIcon}>{actionItem.icon}</span>
            <span className={classes.menuItemLabel}>{actionItem.label}</span>
            {actionItem.shortcut && renderShortcut(actionItem.shortcut)}
          </button>
        );
      })}
    </div>
  );
}

export default ContextMenu;
