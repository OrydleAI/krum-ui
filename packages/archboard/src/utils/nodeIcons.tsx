/**
 * Shared node icon rendering utility.
 * Extracted from TerminalSystemNode for reuse across SidePanel and other components.
 */

import { Cog, FileCode2, Globe, Group, Package, User } from 'lucide-react';

const SUPPORTED_ICON_KEYS = new Set([
  'system',
  'context',
  'person',
  'container',
  'component',
  'code',
  'group',
]);

export function normalizeIconKey(icon: string | undefined): string | undefined {
  if (!icon) return undefined;
  const normalized = icon.trim().toLowerCase();
  return SUPPORTED_ICON_KEYS.has(normalized) ? normalized : undefined;
}

/**
 * Renders an icon element for the given icon key or c4Type string.
 * Returns null if the key is not recognized.
 */
export function renderHeaderIcon(
  icon: string | undefined,
  className: string = 'h-4 w-4'
): React.JSX.Element | null {
  const iconKey = normalizeIconKey(icon);
  if (!iconKey) return null;

  switch (iconKey) {
    case 'system':
    case 'context':
      return <Globe className={className} />;
    case 'person':
      return <User className={className} />;
    case 'container':
      return <Package className={className} />;
    case 'component':
      return <Cog className={className} />;
    case 'code':
      return <FileCode2 className={className} />;
    case 'group':
      return <Group className={className} />;
    default:
      return null;
  }
}
