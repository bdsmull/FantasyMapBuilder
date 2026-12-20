import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PANEL_SIZES, clampPanelSize, storePanelSize, storedPanelSize } from '../utils/panelSizes';

describe('side panel sizes', () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => { items.set(k, v); },
      removeItem: (k: string) => { items.delete(k); },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('stay between their smallest size and a share of the window', () => {
    expect(clampPanelSize('right', 300.4, 1400)).toBe(300);
    expect(clampPanelSize('right', 20, 1400)).toBe(190);
    expect(clampPanelSize('right', 900, 1400)).toBe(560);
    expect(clampPanelSize('tools', 900, 1000)).toBe(700);
    expect(clampPanelSize('left', 900, 1400)).toBe(560);
    expect(clampPanelSize('left', 900, 800)).toBe(640); // narrow: it slides in over the map
    expect(clampPanelSize('left', 500, 150)).toBe(150); // a tiny window: still the smallest size
  });

  it('are remembered until reset; damaged values are ignored', () => {
    expect(storedPanelSize('left')).toBeNull();
    storePanelSize('left', 260);
    expect(storedPanelSize('left')).toBe(260);
    expect(storedPanelSize('right')).toBeNull();
    storePanelSize('left', null);
    expect(storedPanelSize('left')).toBeNull();
    for (const bad of ['wide', '-5', '0', '']) {
      localStorage.setItem('panelSize.left', bad);
      expect(storedPanelSize('left')).toBeNull();
    }
  });

  it('have the same usual sizes and limits in the stylesheet', async () => {
    const fs = await import(/* @vite-ignore */ 'node:fs' as string); // Vitest empties CSS imports
    const css: string = fs.readFileSync(new URL('../App.css', import.meta.url), 'utf8');
    expect(css).toContain(`--left: min(var(--left-size, ${PANEL_SIZES.left.initial(0)}px), ${PANEL_SIZES.left.share * 100}vw)`);
    expect(css).toContain(`width: min(var(--left-size, 220px), ${PANEL_SIZES.left.narrowShare! * 100}vw)`);
    expect(css).toContain(`--right: min(var(--right-size, ${PANEL_SIZES.right.initial(0)}px), ${PANEL_SIZES.right.share * 100}vw)`);
    expect(css).toContain(`--tools: min(var(--tools-size, ${PANEL_SIZES.tools.initial(100)}vh), ${PANEL_SIZES.tools.share * 100}vh)`);
  });
});
