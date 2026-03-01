/* eslint-disable @typescript-eslint/no-explicit-any */
import type { GroupActionsInterface } from './groupActions/types';
import { createGroupBoundaryActions } from './groupActions/groupBoundaries';
import { createGroupCollapseActions } from './groupActions/groupCollapse';
import { createGroupLifecycleActions } from './groupActions/groupLifecycle';
import { createNodeAttachmentActions } from './groupActions/nodeAttachment';

export type { GroupActionsInterface } from './groupActions/types';

export const createGroupActions = (set: any, get: any): GroupActionsInterface => ({
  ...createGroupLifecycleActions(set, get),
  ...createGroupCollapseActions(set, get),
  ...createNodeAttachmentActions(set,get),
  ...createGroupBoundaryActions(set),
});
