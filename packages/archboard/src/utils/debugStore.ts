/**
 * Debug utilities for diagnosing cross-project node contamination issues
 * 
 * Usage in browser console:
 *   import { debugStore } from './utils/debugStore';
 *   debugStore.logState('checkpoint-name');
 *   debugStore.logLocalStorage();
 */

import { useWorkflowStore } from '../stores/workflowStore';
import type { LegacyWorkflowJSON } from '../types/workflow';

export const debugStore = {
  /**
   * Log current Zustand store state
   */
  logState: (label: string) => {
    try {
      const state = useWorkflowStore.getState();
      console.group(`🔍 [${label}] Store State`);
      console.log('📊 Nodes:', state.nodes.length);
      console.table(state.nodes.map(n => ({
        id: n.id,
        label: (n.data as any)?.label || 'N/A',
        type: n.type,
        position: `${n.position.x}, ${n.position.y}`
      })));
      console.log('🔗 Edges:', state.edges.length);
      console.table(state.edges.map(e => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: (e.data as any)?.edgeType || 'N/A'
      })));
      console.log('📝 Sticky Notes:', state.stickyNotes.length);
      console.log('🎯 Selected Nodes:', state.selectedNodes);
      console.log('🎯 Selected Edges:', state.selectedEdges);
      console.log('💾 Is Dirty:', state.isDirty);
      console.log('📦 Current Project ID:', (window as any).__currentProjectId || localStorage.getItem('current_project_id'));
      console.groupEnd();
    } catch (error) {
      console.error('❌ Error logging store state:', error);
    }
  },

  /**
   * Log localStorage state (drafts and current project)
   */
  logLocalStorage: () => {
    try {
      console.group('📦 LocalStorage State');
      
      // Check workflow drafts
      const drafts = JSON.parse(localStorage.getItem('workflow_draft') || '{}');
      const draftEntries = Object.keys(drafts).map(id => ({
        projectId: id,
        nodeCount: drafts[id]?.nodes?.length || 0,
        edgeCount: Object.keys(drafts[id]?.connections || {}).length,
        timestamp: drafts[id]?.timestamp ? new Date(drafts[id].timestamp).toISOString() : 'N/A'
      }));
      
      if (draftEntries.length > 0) {
        console.log('📝 Drafts:');
        console.table(draftEntries);
      } else {
        console.log('📝 No drafts found');
      }
      
      // Check current project ID
      const currentProjectId = localStorage.getItem('current_project_id');
      console.log('🎯 Current Project ID:', currentProjectId || 'Not set');
      
      // Check auth token (for debugging)
      const authToken = localStorage.getItem('auth_token');
      console.log('🔐 Auth Token:', authToken ? 'Present' : 'Not found');
      
      console.groupEnd();
    } catch (error) {
      console.error('❌ Error logging localStorage:', error);
    }
  },

  /**
   * Compare store state with expected project data
   */
  compareWithProject: (projectId: string, expectedNodes: number) => {
    const state = useWorkflowStore.getState();
    const actualNodes = state.nodes.length;
    
    console.group(`🔍 Comparison: Project ${projectId}`);
    console.log('Expected nodes:', expectedNodes);
    console.log('Actual nodes:', actualNodes);
    console.log('Match:', actualNodes === expectedNodes ? '✅' : '❌');
    
    if (actualNodes !== expectedNodes) {
      console.warn('⚠️ Node count mismatch!');
      console.log('Store nodes:', state.nodes.map(n => ({
        id: n.id,
        label: (n.data as any)?.label
      })));
    }
    
    console.groupEnd();
    
    return actualNodes === expectedNodes;
  },

  /**
   * Check for node ID collisions
   */
  checkNodeIdCollisions: () => {
    const state = useWorkflowStore.getState();
    const nodeIds = state.nodes.map(n => n.id);
    const duplicates = nodeIds.filter((id, index) => nodeIds.indexOf(id) !== index);
    
    console.group('🔍 Node ID Collision Check');
    if (duplicates.length > 0) {
      console.error('❌ Found duplicate node IDs:', duplicates);
    } else {
      console.log('✅ No duplicate node IDs found');
    }
    console.log('Total nodes:', nodeIds.length);
    console.log('Unique IDs:', new Set(nodeIds).size);
    console.groupEnd();
    
    return duplicates.length === 0;
  },

  /**
   * Verify project isolation (check if nodes from other projects leaked)
   */
  verifyProjectIsolation: (currentProjectId: string, expectedNodeLabels: string[]) => {
    const state = useWorkflowStore.getState();
    const actualLabels = state.nodes.map(n => (n.data as any)?.label).filter(Boolean);
    
    console.group(`🔍 Project Isolation Check: ${currentProjectId}`);
    console.log('Expected labels:', expectedNodeLabels);
    console.log('Actual labels:', actualLabels);
    
    const unexpected = actualLabels.filter(label => !expectedNodeLabels.includes(label));
    const missing = expectedNodeLabels.filter(label => !actualLabels.includes(label));
    
    if (unexpected.length > 0) {
      console.error('❌ Unexpected nodes found:', unexpected);
    }
    if (missing.length > 0) {
      console.error('❌ Missing expected nodes:', missing);
    }
    
    const isIsolated = unexpected.length === 0 && missing.length === 0;
    console.log('Isolation:', isIsolated ? '✅' : '❌');
    console.groupEnd();
    
    return isIsolated;
  },

  /**
   * Clear all drafts (useful for testing)
   */
  clearAllDrafts: () => {
    try {
      localStorage.removeItem('workflow_draft');
      console.log('✅ Cleared all workflow drafts');
      return true;
    } catch (error) {
      console.error('❌ Error clearing drafts:', error);
      return false;
    }
  },

  /**
   * Export current store state as JSON (for debugging)
   */
  exportStoreState: (): LegacyWorkflowJSON => {
    return useWorkflowStore.getState().exportWorkflow();
  },

  /**
   * Log network request details (to be called from network interceptor)
   */
  logNetworkRequest: (url: string, method: string, data?: any, response?: any) => {
    console.group(`🌐 Network ${method}: ${url}`);
    if (data) {
      console.log('Request:', data);
      if (data.canvas_data) {
        console.log('Canvas data nodes:', (data.canvas_data as any)?.nodes?.length || 0);
      }
    }
    if (response) {
      console.log('Response:', response);
      if (response.canvas_data) {
        console.log('Canvas data nodes:', (response.canvas_data as any)?.nodes?.length || 0);
      }
    }
    console.groupEnd();
  },

  /**
   * Full diagnostic report
   */
  fullDiagnostic: (label: string = 'Diagnostic') => {
    console.group(`🔍 ${label} - Full Diagnostic`);
    debugStore.logState(label);
    debugStore.logLocalStorage();
    debugStore.checkNodeIdCollisions();
    console.groupEnd();
  }
};

// Make available globally for browser console access
if (typeof window !== 'undefined') {
  (window as any).debugStore = debugStore;
}


