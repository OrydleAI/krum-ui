import { create } from "zustand";
import type { ArchWorkflowJSON } from "@krum/archboard";

interface ArchCacheEntry {
  workflow: ArchWorkflowJSON;
  version: number;
  updatedAt: string;
  lastSyncedAt: number;
}

interface ArchCacheState {
  cacheByProjectId: Record<number, ArchCacheEntry>;
  /** Incremented when the diagram agent submits operations; arch-tab subscribes to trigger reload */
  archReloadToken: number;
  setProjectCache: (projectId: number, entry: ArchCacheEntry) => void;
  clearProjectCache: (projectId: number) => void;
  bumpArchReload: () => void;
}

export const useArchCacheStore = create<ArchCacheState>()((set) => ({
  cacheByProjectId: {},
  archReloadToken: 0,
  setProjectCache: (projectId, entry) =>
    set((state) => ({
      cacheByProjectId: {
        ...state.cacheByProjectId,
        [projectId]: entry,
      },
    })),
  clearProjectCache: (projectId) =>
    set((state) => {
      const nextCache = { ...state.cacheByProjectId };
      delete nextCache[projectId];
      return { cacheByProjectId: nextCache };
    }),
  bumpArchReload: () =>
    set((state) => ({ archReloadToken: state.archReloadToken + 1 })),
}));
