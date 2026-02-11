import React from 'react';
import { useEffect, useRef, Fragment } from 'react';
import { useWorkflowStore } from '../../stores/workflowStore';
import type { Node } from '@xyflow/react';
import styles from './ContextMenu.module.css';

interface ActionMenuItem {
  action: string;
  label: string;
  shortcut?: string | string[];
  icon: string;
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

  // Check if any selected nodes are sticky notes
  const hasSelectedStickyNotes = selectedNodes.some(node => node.type === 'sticky-note');
  const hasSelectedRegularNodes = selectedNodes.some(node => node.type !== 'sticky-note');
  
  // Check grouping conditions - require at least 2 nodes to group
  const hasGroupableNodes = selectedNodes.length >= 2;
  const canGroup = hasGroupableNodes;
  
  // Check if selected nodes are grouped (have a parentId) or are group nodes themselves
  const hasGroupedNodes = selectedNodes.some(node => 
    node.parentId || node.type === 'group' || (node.type === 'custom' && node.data?.originalType === 'group')
  );
  const canUngroup = hasGroupedNodes && selectedNodes.length >= 1;
  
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
  
  const canCollapse = selectedNode && (
    (isGroupNode && !selectedNode.data?.isCollapsed) ||
    (isC4Node && !selectedNode.data?.collapsed)
  );
  const canExpand = selectedNode && (
    (isGroupNode && selectedNode.data?.isCollapsed) ||
    (isC4Node && selectedNode.data?.collapsed)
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
    if (action === 'add-node-here' && contextMenu.id) {
      handleMenuAction('add-node');
    } else {
      handleMenuAction(action);
    }
  }

  const globalMenuItems: MenuItem[] = [
    { action: 'add-node', label: 'Add node', shortcut: 'Tab', icon: '➕' },
    { action: 'add-sticky', label: 'Sticky note', shortcut: 'Shift+S', icon: '📝' },
    { type: 'separator' },
    { action: 'select-all', label: 'Select all', shortcut: ['Ctrl', 'A'], icon: '🔲' },
    { action: 'expand-all', label: 'Expand all', shortcut: 'Shift+E', icon: '📂' },
    { action: 'reduce-all', label: 'Reduce all', shortcut: 'Shift+R', icon: '🗂️' },
    { action: 'tidy-up', label: 'Tidy up', shortcut: 'T', icon: '📐' },
    { type: 'separator' },
    { action: 'paste', label: 'Paste', shortcut: ['Ctrl', 'V'], icon: '📋' }
  ];

  const nodeMenuItems: MenuItem[] = [
    { action: 'add-node-here', label: 'Add Node', icon: '➕' },
    { type: 'separator' },
    { action: 'rename', label: 'Rename', shortcut: 'F2', icon: '✏️' },
    { action: 'copy', label: 'Copy', shortcut: ['Ctrl', 'C'], icon: '📄' },
    { action: 'cut', label: 'Cut', shortcut: ['Ctrl', 'X'], icon: '✂️' },
    { action: 'duplicate', label: 'Duplicate', shortcut: ['Ctrl', 'D'], icon: '➕' },
    { type: 'separator' },
    ...(canUngroup ? [{ action: 'ungroup', label: 'Ungroup', shortcut: ['Ctrl', 'Shift', 'G'], icon: '📤' } as MenuItem] : []),
    ...(canDetach ? [{ action: 'detach', label: 'Detach from group', icon: '🔗' } as MenuItem] : []),
    ...(canCollapse ? [{ action: 'collapse', label: 'Collapse', icon: '🗂️' } as MenuItem] : []),
    ...(canExpand ? [{ action: 'expand', label: 'Expand', icon: '📂' } as MenuItem] : []),
    ...(canUngroup || canDetach || canCollapse || canExpand ? [{ type: 'separator' } as MenuItem] : []),
    { action: 'delete', label: 'Delete', shortcut: 'Del', icon: '🗑️', danger: true },
  ];

  const selectionMenuItems: MenuItem[] = [
    { action: 'add-node', label: 'Add node', shortcut: 'Tab', icon: '➕' },
    { type: 'separator' },
    // Show "Change Color" for sticky note nodes, "Rename" for regular nodes/edges
    hasSelectedStickyNotes && !hasSelectedRegularNodes
      ? { action: 'change-color', label: 'Change color', shortcut: 'F2', icon: '🎨' }
      : { action: 'rename', label: 'Rename', shortcut: 'F2', icon: '✏️' },
    { type: 'separator' },
    { action: 'copy', label: 'Copy', shortcut: ['Ctrl', 'C'], icon: '📄' },
    { action: 'duplicate', label: 'Duplicate', shortcut: ['Ctrl', 'D'], icon: '📑' },
    { type: 'separator' },
    // Grouping options
    ...(canGroup ? [{ action: 'group', label: 'Group', shortcut: ['Ctrl', 'G'], icon: '📦' } as MenuItem] : []),
    ...(canUngroup ? [{ action: 'ungroup', label: 'Ungroup', shortcut: ['Ctrl', 'Shift', 'G'], icon: '📤' } as MenuItem] : []),
    ...(canDetach ? [{ action: 'detach', label: 'Detach from group', icon: '🔗' } as MenuItem] : []),
    ...(canCollapse ? [{ action: 'collapse', label: 'Collapse', icon: '🗂️' } as MenuItem] : []),
    ...(canExpand ? [{ action: 'expand', label: 'Expand', icon: '📂' } as MenuItem] : []),
    ...(canGroup || canUngroup || canDetach || canCollapse || canExpand ? [{ type: 'separator' } as MenuItem] : []),
    { action: 'select-all', label: 'Select all', shortcut: ['Ctrl', 'A'], icon: '🔲' },
    { action: 'expand-all', label: 'Expand all', shortcut: 'Shift+E', icon: '📂' },
    { action: 'reduce-all', label: 'Reduce all', shortcut: 'Shift+R', icon: '🗂️' },
    { action: 'tidy-up', label: 'Tidy up', shortcut: 'T', icon: '📐' },
    { action: 'clear-selection', label: 'Clear selection', shortcut: 'Esc', icon: '🚫' },
    { type: 'separator' },
    { action: 'delete', label: 'Delete', shortcut: 'Delete', icon: '🗑️', danger: true }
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
    case 'selection':
      menuItems = selectionMenuItems;
      break;
    default:
      menuItems = [];
  }

  function renderShortcut(shortcut: string | string[]): React.JSX.Element {
    if (Array.isArray(shortcut)) {
      return (
        <span className={styles.shortcutContainer}>
          {shortcut.map((key, index) => (
            <Fragment key={key}>
              {index > 0 && <span className={styles.shortcutSeparator}>+</span>}
              <kbd className={styles.shortcutKey}>{key}</kbd>
            </Fragment>
          ))}
        </span>
      );
    }
    return (
      <span className={styles.shortcutContainer}>
        <kbd className={styles.shortcutKey}>{shortcut}</kbd>
      </span>
    );
  }

  return (
    <div
      ref={menuRef}
      className={styles.contextMenu}
      style={{
        left: contextMenu.position.x,
        top: contextMenu.position.y
      }}
      role="menu"
      aria-label="context menu"
    >
      {menuItems.map((item, index) => {
        if ('type' in item && item.type === 'separator') {
          return (
            <div
              key={index}
              className={styles.separator}
              role="separator"
            />
          );
        }
        
        const actionItem = item as ActionMenuItem;

        return (
          <button
            key={actionItem.action}
            onClick={() => handleSpecialAction(actionItem.action)}
            className={`${styles.menuItem} ${actionItem.danger ? styles.menuItemDanger : ''}`}
            role="menuitem"
            aria-label={actionItem.label}
          >
            <span className={styles.menuItemIcon}>{actionItem.icon}</span>
            <span className={styles.menuItemLabel}>{actionItem.label}</span>
            {actionItem.shortcut && renderShortcut(actionItem.shortcut)}
          </button>
        );
      })}
    </div>
  );
};

export default ContextMenu;
