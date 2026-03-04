import type { NodeType } from '../types/workflow';

export type CanonicalNodeType = 'system' | 'person' | 'container' | 'component' | 'store';

export interface ExtendedNodeType extends NodeType {
  preferredWidth: number;
  preferredHeight: number;
  color: string;
}

export const DEFAULT_NODE_TYPES: ExtendedNodeType[] = [
  {
    type: 'system',
    label: 'System',
    icon: 'system',
    color: '#2563eb',
    preferredWidth: 360,
    preferredHeight: 220,
    data: {
      label: 'System',
      description: 'Top-level system boundary',
      c4Type: 'system',
    },
  },
  {
    type: 'person',
    label: 'Person',
    icon: 'person',
    color: '#7c3aed',
    preferredWidth: 220,
    preferredHeight: 120,
    data: {
      label: 'Person',
      description: 'External actor or user',
      c4Type: 'person',
    },
  },
  {
    type: 'container',
    label: 'Container',
    icon: 'container',
    color: '#10b981',
    preferredWidth: 280,
    preferredHeight: 160,
    data: {
      label: 'Container',
      description: 'Executable unit or data store',
      c4Type: 'container',
    },
  },
  {
    type: 'component',
    label: 'Component',
    icon: 'component',
    color: '#f59e0b',
    preferredWidth: 220,
    preferredHeight: 120,
    data: {
      label: 'Component',
      description: 'Internal module or capability',
      c4Type: 'component',
    },
  },
  {
    type: 'store',
    label: 'Data Store',
    icon: 'store',
    color: '#0ea5e9',
    preferredWidth: 280,
    preferredHeight: 160,
    data: {
      label: 'Data Store',
      description: 'Database or persistent storage',
      c4Type: 'store',
    },
  },
];

const nodeTypeMap = new Map(DEFAULT_NODE_TYPES.map((nodeType) => [nodeType.type, nodeType]));

const PERSON_TYPES = new Set(['person', 'external', 'third-party', 'user', 'actor']);
const SYSTEM_TYPES = new Set(['system', 'context', 'c4-context']);
const CONTAINER_TYPES = new Set([
  'container',
  'service',
  'custom-service',
  'microservice',
  'api',
  'custom-api',
  'database',
  'custom-database',
  'cache',
  'queue',
  'worker',
  'custom-worker',
  'ui',
  'custom-ui',
  'frontend',
  'mobile',
  'server',
  'cloud',
  'network',
  'security',
]);
const COMPONENT_TYPES = new Set([
  'component',
  'code',
  'file',
  'module',
  'class',
  'function',
]);

export function mapLegacyTypeToCanonicalType(
  registryType: string | undefined
): CanonicalNodeType {
  const type = (registryType ?? '').toLowerCase();

  if (type === 'system' || type === 'person' || type === 'container' || type === 'component' || type === 'store') {
    return type as CanonicalNodeType;
  }

  if (PERSON_TYPES.has(type)) return 'person';
  if (SYSTEM_TYPES.has(type)) return 'system';
  if (CONTAINER_TYPES.has(type)) return 'container';
  if (COMPONENT_TYPES.has(type)) return 'component';

  return 'component';
}

export function getNodeType(type: string): ExtendedNodeType | undefined {
  return nodeTypeMap.get(type);
}

export function getAllNodeTypes(): ExtendedNodeType[] {
  return [...DEFAULT_NODE_TYPES];
}
