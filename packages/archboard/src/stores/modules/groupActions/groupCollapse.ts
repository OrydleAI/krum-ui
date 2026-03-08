import type { Node } from '@xyflow/react';
import type { WorkflowStateForGroups } from './types';
import { useModelStore } from '../../modelStore';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createGroupCollapseActions = (set: any, get: any) => ({
  collapseGroup: (groupId: string) => {
    const state: WorkflowStateForGroups = get();
    const groupNode = state.nodes.find(
      (node: Node) =>
        node.id === groupId &&
        (node.type === 'group' || (node.type === 'custom' && node.data?.originalType === 'group'))
    );
    if (!groupNode || groupNode.data?.isCollapsed) return;

    useModelStore.getState().updateGroupCollapse(groupId, true);
    get().rederiveFromModel();
  },

  expandGroup: (groupId: string) => {
    const state: WorkflowStateForGroups = get();
    const groupNode = state.nodes.find(
      (node: Node) =>
        node.id === groupId &&
        (node.type === 'group' || node.type === 'collapsed-group' || (node.type === 'custom' && node.data?.originalType === 'group'))
    );
    if (!groupNode) return;

    useModelStore.getState().updateGroupCollapse(groupId, false);
    get().rederiveFromModel();
    set((current: WorkflowStateForGroups) => {
      const newHiddenNodes = { ...current.hiddenNodes };
      const newHiddenEdges = { ...current.hiddenEdges };
      delete newHiddenNodes[groupId];
      delete newHiddenEdges[groupId];
      return {
        hiddenNodes: newHiddenNodes,
        hiddenEdges: newHiddenEdges,
      };
    });
  },

  toggleGroupCollapse: (groupId: string) => {
    const state = get();
    const groupNode = state.nodes.find(
      (node: Node) =>
        node.id === groupId &&
        (node.type === 'group' || node.type === 'collapsed-group' || (node.type === 'custom' && node.data?.originalType === 'group'))
    );
    if (!groupNode) return;

    if (groupNode.type === 'collapsed-group' || groupNode.data?.isCollapsed) {
      get().expandGroup(groupId);
    } else {
      get().collapseGroup(groupId);
    }
  },

  expandCollapsedNode: (nodeId: string) => {
    const state = get();
    const node = state.nodes.find((n: Node) => n.id === nodeId);

    if (!node) return;

    // New mechanism: 'collapsed-group' type
    if (node.type === 'collapsed-group') {
      get().expandGroup(nodeId);
      return;
    }

    // Legacy mechanism: 'custom' type with isCollapsed + originalType flags
    if (node.type === 'custom' && node.data?.isCollapsed && node.data?.originalType === 'group') {
      get().expandGroup(nodeId);
    }
  },
});
