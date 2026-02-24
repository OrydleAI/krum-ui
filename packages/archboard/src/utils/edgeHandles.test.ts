import { describe, expect, it } from 'vitest';
import { areHandlesValidPair } from './edgeHandles';

describe('edgeHandles.areHandlesValidPair', () => {
  it('allows opposite horizontal pairs', () => {
    expect(areHandlesValidPair('left', 'right')).toBe(true);
    expect(areHandlesValidPair('right', 'left')).toBe(true);
  });

  it('allows same-side horizontal pairs', () => {
    expect(areHandlesValidPair('left', 'left')).toBe(true);
    expect(areHandlesValidPair('right', 'right')).toBe(true);
  });

  it('allows normalized role-specific horizontal handle ids', () => {
    expect(areHandlesValidPair('left-source', 'left')).toBe(true);
    expect(areHandlesValidPair('right', 'right-target')).toBe(true);
  });

  it('keeps vertical pairs directional-opposite only', () => {
    expect(areHandlesValidPair('top', 'bottom')).toBe(true);
    expect(areHandlesValidPair('bottom', 'top')).toBe(true);
    expect(areHandlesValidPair('top', 'top')).toBe(false);
    expect(areHandlesValidPair('bottom', 'bottom')).toBe(false);
  });

  it('rejects mixed-axis pairs', () => {
    expect(areHandlesValidPair('left', 'top')).toBe(false);
    expect(areHandlesValidPair('right', 'bottom')).toBe(false);
  });
});
