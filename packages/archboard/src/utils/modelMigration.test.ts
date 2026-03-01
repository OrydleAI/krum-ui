import { describe, expect, it } from 'vitest';
import type { LegacyWorkflowJSON } from '../types/workflow';
import { detectVersion, migrateV1ToV2 } from './modelMigration';

describe('modelMigration', () => {
  it('detectVersion should treat record-based nodes payloads as v2 even without explicit version', () => {
    const payload = {
      nodes: {
        n1: { id: 'n1', type: 'default', data: { label: 'N1' } },
      },
      edges: {},
      stickyNotes: {},
      views: {},
      activeViewId: 'view_default',
    };

    expect(detectVersion(payload)).toBe(2);
  });

  it('migrateV1ToV2 should keep collapsed group expanded/original position in view layout', () => {
    const v1: LegacyWorkflowJSON = {
      nodes: [
        {
          id: 'g1',
          type: 'custom',
          position: { x: 180, y: 160 },
          data: {
            label: 'Group 1',
            isCollapsed: true,
            originalType: 'group',
            originalPosition: { x: 100, y: 100 },
          },
        },
      ],
      connections: {},
      stickyNotes: [],
      meta: {
        canvas: {
          zoom: 1,
          pan: { x: 0, y: 0 },
        },
      },
    };

    const v2 = migrateV1ToV2(v1);
    const view = v2.views[v2.activeViewId];

    expect(v2.nodes.g1.type).toBe('group');
    expect(view.layout.g1).toEqual({ x: 100, y: 100 });
    expect(view.groupState.g1).toEqual({ collapsed: true });
  });
});
