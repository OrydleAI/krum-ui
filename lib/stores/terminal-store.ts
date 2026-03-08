/**
 * Terminal session zustand store.
 *
 * Manages terminal sessions per project, WebSocket connections, and UI state.
 */

import { create } from 'zustand';
import type { TerminalSession } from '@/lib/api/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TerminalTab {
  session: TerminalSession;
  /** Client-side buffer of lines for reconnection */
  buffer: string[];
  /** WebSocket instance (managed by the component, stored here for cleanup) */
  ws: WebSocket | null;
  /** True while a command is in-flight */
  isExecuting: boolean;
}

interface TerminalState {
  /** Currently open terminal tabs, keyed by session_id */
  tabs: Record<string, TerminalTab>;
  /** Which tab is currently visible */
  activeTabId: string | null;
  /** Whether the terminal panel is open */
  isOpen: boolean;

  // Actions
  addTab: (session: TerminalSession) => void;
  removeTab: (sessionId: string) => void;
  setActiveTab: (sessionId: string) => void;
  setWs: (sessionId: string, ws: WebSocket | null) => void;
  setExecuting: (sessionId: string, executing: boolean) => void;
  appendBuffer: (sessionId: string, data: string) => void;
  updateSession: (sessionId: string, partial: Partial<TerminalSession>) => void;
  toggleOpen: () => void;
  setOpen: (open: boolean) => void;
  clearAll: () => void;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useTerminalStore = create<TerminalState>()((set, get) => ({
  tabs: {},
  activeTabId: null,
  isOpen: false,

  addTab: (session) =>
    set((state) => ({
      tabs: {
        ...state.tabs,
        [session.session_id]: {
          session,
          buffer: [],
          ws: null,
          isExecuting: false,
        },
      },
      activeTabId: session.session_id,
      isOpen: true,
    })),

  removeTab: (sessionId) =>
    set((state) => {
      const { [sessionId]: removed, ...rest } = state.tabs;
      // Close WS if any
      removed?.ws?.close();
      const ids = Object.keys(rest);
      return {
        tabs: rest,
        activeTabId:
          state.activeTabId === sessionId
            ? ids[ids.length - 1] ?? null
            : state.activeTabId,
        isOpen: ids.length > 0 ? state.isOpen : false,
      };
    }),

  setActiveTab: (sessionId) => set({ activeTabId: sessionId }),

  setWs: (sessionId, ws) =>
    set((state) => {
      const tab = state.tabs[sessionId];
      if (!tab) return state;
      return {
        tabs: { ...state.tabs, [sessionId]: { ...tab, ws } },
      };
    }),

  setExecuting: (sessionId, executing) =>
    set((state) => {
      const tab = state.tabs[sessionId];
      if (!tab) return state;
      return {
        tabs: { ...state.tabs, [sessionId]: { ...tab, isExecuting: executing } },
      };
    }),

  appendBuffer: (sessionId, data) =>
    set((state) => {
      const tab = state.tabs[sessionId];
      if (!tab) return state;
      return {
        tabs: {
          ...state.tabs,
          [sessionId]: { ...tab, buffer: [...tab.buffer, data] },
        },
      };
    }),

  updateSession: (sessionId, partial) =>
    set((state) => {
      const tab = state.tabs[sessionId];
      if (!tab) return state;
      return {
        tabs: {
          ...state.tabs,
          [sessionId]: {
            ...tab,
            session: { ...tab.session, ...partial },
          },
        },
      };
    }),

  toggleOpen: () => set((state) => ({ isOpen: !state.isOpen })),
  setOpen: (open) => set({ isOpen: open }),

  clearAll: () => {
    // Close all WebSockets before clearing
    const { tabs } = get();
    Object.values(tabs).forEach((tab) => tab.ws?.close());
    set({ tabs: {}, activeTabId: null, isOpen: false });
  },
}));
