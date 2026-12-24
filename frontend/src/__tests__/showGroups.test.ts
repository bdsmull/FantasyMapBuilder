/**
 * The Show panel's groups (#82): This map, Maps above, Maps below. Each row and group is
 * remembered; a group's checkbox hides its rows without changing them; a line is hidden
 * only where a shown map refines it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ghostShown, shownRefinements } from '../utils/crossScaleLines';
import type { RelatedMap } from '../utils/crossScaleLines';

function fakeStorage(items = new Map<string, string>()): Storage {
  return {
    get length() { return items.size; },
    clear: () => items.clear(),
    getItem: (k: string) => items.get(k) ?? null,
    key: (i: number) => [...items.keys()][i] ?? null,
    removeItem: (k: string) => { items.delete(k); },
    setItem: (k: string, v: string) => { items.set(k, String(v)); },
  };
}

async function freshViewStore() {
  vi.resetModules();
  return import('../store/viewStore');
}

describe('Show groups: settings', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', fakeStorage()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows everything by default', async () => {
    const { useViewStore, shownOverlays } = await freshViewStore();
    expect(shownOverlays(useViewStore.getState())).toEqual({
      lines: { here: true, above: true, below: true }, regions: { above: true, below: true }, shapes: { above: true, below: true }, footprints: true, childHeights: true, terrainChecks: true,
    });
  });

  it("someone who hid Roads & rivers before the split still sees none from other maps", async () => {
    localStorage.setItem('showRoadsRivers', 'false');
    const { useViewStore, shownOverlays } = await freshViewStore();
    expect(shownOverlays(useViewStore.getState()).lines).toEqual({ here: false, above: false, below: false });
    // Turning one on is remembered on its own from then on
    useViewStore.getState().setShowLinesBelow(true);
    const again = await freshViewStore();
    expect(again.shownOverlays(again.useViewStore.getState()).lines).toEqual({ here: false, above: false, below: true });
  });

  it('regions from other maps start as Regions was, and follow their own row and group', async () => {
    localStorage.setItem('showRegions', 'false');
    const { useViewStore, shownOverlays } = await freshViewStore();
    expect(shownOverlays(useViewStore.getState()).regions).toEqual({ above: false, below: false });
    useViewStore.getState().setShowRegionsAbove(true);
    useViewStore.getState().setShowRegionsBelow(true);
    useViewStore.getState().setShowBelow(false);
    const again = await freshViewStore();
    expect(again.shownOverlays(again.useViewStore.getState()).regions).toEqual({ above: true, below: false });
  });

  it('shapes from other maps show at first, whatever Regions was, and follow their own row and group', async () => {
    localStorage.setItem('showRegions', 'false');
    const { useViewStore, shownOverlays } = await freshViewStore();
    expect(shownOverlays(useViewStore.getState()).shapes).toEqual({ above: true, below: true });
    useViewStore.getState().setShowShapesBelow(false);
    useViewStore.getState().setShowAbove(false);
    const again = await freshViewStore();
    expect(again.shownOverlays(again.useViewStore.getState()).shapes).toEqual({ above: false, below: false });
    expect(again.useViewStore.getState().showShapesAbove).toBe(true);
  });

  it("a group's checkbox hides its rows without changing them, and is remembered", async () => {
    const { useViewStore, shownOverlays } = await freshViewStore();
    const v = useViewStore.getState();
    v.setShowTerrainChecks(false);
    v.setShowBelow(false);
    let s = useViewStore.getState();
    expect(shownOverlays(s)).toMatchObject({ lines: { here: true, above: true, below: false }, footprints: false, childHeights: false, terrainChecks: false });
    expect([s.showLinesBelow, s.showFootprints, s.showChildHeights, s.showTerrainChecks]).toEqual([true, true, true, false]);
    const again = await freshViewStore();
    expect(again.useViewStore.getState().showBelow).toBe(false);
    again.useViewStore.getState().setShowBelow(true);
    s = again.useViewStore.getState();
    expect(again.shownOverlays(s)).toMatchObject({ lines: { below: true }, footprints: true, childHeights: true, terrainChecks: false });
  });

  it('remembers each row of Maps above and Maps below', async () => {
    const { useViewStore } = await freshViewStore();
    const v = useViewStore.getState();
    v.setShowLinesAbove(false);
    v.setShowFootprints(false);
    v.setShowChildHeights(false);
    const s = (await freshViewStore()).useViewStore.getState();
    expect([s.showAbove, s.showLinesAbove, s.showBelow, s.showFootprints, s.showChildHeights, s.showLinesBelow]).toEqual([true, false, true, false, false, true]);
  });
});

describe('Show groups: the elevation rows are remembered', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', fakeStorage()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('keeps on/off and opacity, but not the stream detail (it depends on the map)', async () => {
    vi.resetModules();
    let { useMapStore } = await import('../store/mapStore');
    expect(useMapStore.getState().elevationView).toMatchObject({ visible: true, hillshade: true, water: true, flow: false, headroom: false, opacity: 0.6 });
    useMapStore.getState().setElevationView({ visible: false, flow: true, opacity: 0.3, streamSamples: 500 });
    vi.resetModules();
    ({ useMapStore } = await import('../store/mapStore'));
    expect(useMapStore.getState().elevationView).toMatchObject({ visible: false, hillshade: true, flow: true, opacity: 0.3, streamSamples: null });
  });

  it('ignores a damaged stored value', async () => {
    localStorage.setItem('elevationView', '{"visible": "no", "flow": true');
    vi.resetModules();
    const { useMapStore } = await import('../store/mapStore');
    expect(useMapStore.getState().elevationView.visible).toBe(true);
  });
});

describe('Show groups: which lines from other maps show', () => {
  const rel = (name: string, depth: number) => ({ name, depth } as RelatedMap);
  const related = [rel('world', -2), rel('region', -1), rel('town', 1), rel('district', 2)];

  it("an ancestor's line follows Maps above, a descendant's Maps below", () => {
    const shown = { here: true, above: false, below: true };
    expect(ghostShown({ source: rel('region', -1) }, shown)).toBe(false);
    expect(ghostShown({ source: rel('town', 1) }, shown)).toBe(true);
  });

  it('a line is hidden only where a shown map refines it', () => {
    // A world road refined by the region (above), the open map, and a town (below)
    const index = new Map([['world#1', ['region', 'kingdom', 'town']], ['kingdom#4', ['town']]]);
    const all = { here: true, above: true, below: true };
    expect(shownRefinements(index, 'kingdom', related, all)).toEqual(index);
    // Maps below off: the town's copy isn't drawn, so the line isn't hidden in the town
    expect(shownRefinements(index, 'kingdom', related, { ...all, below: false })).toEqual(new Map([['world#1', ['region', 'kingdom']]]));
    // This map's lines off: the world road shows on the open map itself
    expect(shownRefinements(index, 'kingdom', related, { ...all, here: false })).toEqual(new Map([['world#1', ['region', 'town']], ['kingdom#4', ['town']]]));
  });
});
