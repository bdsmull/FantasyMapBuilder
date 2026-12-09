import { describe, it, expect } from 'vitest';
import { placeTooltip, TOOLTIP_OFFSET } from '../utils/tooltipPlacement';

const W = 1000, H = 800;

describe('placeTooltip', () => {
  it('goes below and to the right of the cursor when there is room', () => {
    expect(placeTooltip(100, 100, 200, 50, W, H)).toEqual({ left: 100 + TOOLTIP_OFFSET, top: 100 + TOOLTIP_OFFSET });
  });

  it('flips to the left near the right edge', () => {
    expect(placeTooltip(950, 100, 200, 50, W, H).left).toBe(950 - TOOLTIP_OFFSET - 200);
  });

  it('flips above near the bottom edge', () => {
    expect(placeTooltip(100, 780, 200, 50, W, H).top).toBe(780 - TOOLTIP_OFFSET - 50);
  });

  it('flips both ways in the bottom-right corner', () => {
    expect(placeTooltip(990, 790, 200, 50, W, H)).toEqual({ left: 990 - TOOLTIP_OFFSET - 200, top: 790 - TOOLTIP_OFFSET - 50 });
  });

  it('stays inside the window when it fits neither side', () => {
    const p = placeTooltip(500, 100, 900, 50, W, H);
    expect(p.left).toBeGreaterThanOrEqual(0);
    expect(p.left + 900).toBeLessThanOrEqual(W);
  });
});
