import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIN_SECTION_PX, USUAL_HEIGHTS, moveDivider, storeHeights, storedHeights } from '../utils/sectionHeights';

describe('the left panel’s section heights', () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => { items.set(k, v); },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('trade between the two sides of a divider, down to the smallest', () => {
    expect(moveDivider(200, 300, 50)).toEqual({ above: 250, below: 250 });
    expect(moveDivider(200, 300, -50)).toEqual({ above: 150, below: 350 });
    expect(moveDivider(200, 300, 900)).toEqual({ above: 400, below: MIN_SECTION_PX });
    expect(moveDivider(200, 300, -900)).toEqual({ above: MIN_SECTION_PX, below: 400 });
  });

  it('let a section squeezed below the smallest grow, but not shrink', () => {
    expect(moveDivider(60, 300, -20)).toEqual({ above: 60, below: 300 });
    expect(moveDivider(60, 300, 20)).toEqual({ above: 80, below: 280 });
    expect(moveDivider(300, 60, 20)).toEqual({ above: 300, below: 60 });
  });

  it('are remembered; damaged values are ignored', () => {
    expect(storedHeights()).toEqual(USUAL_HEIGHTS);
    storeHeights({ maps: 320, floorPlans: 150 });
    expect(storedHeights()).toEqual({ maps: 320, floorPlans: 150 });
    for (const bad of ['tall', '-5', '0', '', 'Infinity']) {
      localStorage.setItem('sectionHeight.maps', bad);
      expect(storedHeights().maps).toBe(USUAL_HEIGHTS.maps);
    }
  });

  it('have the same smallest and usual size in the stylesheet', async () => {
    const fs = await import(/* @vite-ignore */ 'node:fs' as string);
    const css: string = fs.readFileSync(new URL('../App.css', import.meta.url), 'utf8');
    const rule = css.slice(css.indexOf('.hierarchy-panel, .floorplans-section {')).split('}')[0];
    expect(rule).toContain(`flex: 0 1 ${USUAL_HEIGHTS.maps}px`);
    expect(rule).toContain(`min-height: ${MIN_SECTION_PX}px`);
  });
});
