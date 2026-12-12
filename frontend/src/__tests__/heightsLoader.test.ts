/** Opening a map loads its heights, and opening the same map again loads them again. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HeightPatch } from '../utils/heightGrid';
import type { TmjMap } from '../types/tmj';

const answers: Array<(patch: HeightPatch) => void> = [];
vi.mock('../api/client', () => ({
  getHeights: vi.fn(() => new Promise<HeightPatch>((resolve) => { answers.push(resolve); })),
}));

const { useMapStore } = await import('../store/mapStore');
const { loadOpenMapHeights } = await import('../components/useHeightsLoader');
const { getHeights } = await import('../api/client');

const map = (): TmjMap => ({
  orientation: 'orthogonal', width: 2, height: 2, tilewidth: 16, tileheight: 16,
  nextlayerid: 1, nextobjectid: 1, tilesets: [], layers: [],
  properties: [{ name: 'heights', type: 'string', value: 'heights/m' }],
});
const patch = (cm: number): HeightPatch => ({ cols: 3, rows: 3, cm: new Int32Array(9).fill(cm), mask: new Uint8Array(9) });
const s = () => useMapStore.getState();
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('loading heights', () => {
  beforeEach(() => { answers.length = 0; vi.mocked(getHeights).mockClear(); });

  it('opening the open map again clears its heights and counts as a new opening', async () => {
    s().loadMap(map(), 'm', 'ws');
    const first = s().mapLoads;
    loadOpenMapHeights();
    answers[0](patch(100));
    await settle();
    expect(s().heights?.cm[0]).toBe(100);

    s().loadMap(map(), 'm', 'ws'); // the same map, opened again
    expect(s().heights).toBeNull();
    expect(s().mapLoads).toBe(first + 1); // so the loader's effect runs again
    loadOpenMapHeights();
    expect(getHeights).toHaveBeenCalledTimes(2);
    answers[1](patch(200));
    await settle();
    expect(s().heights?.cm[0]).toBe(200);
  });

  it('drops an answer that comes after the map was opened again', async () => {
    s().loadMap(map(), 'm', 'ws');
    loadOpenMapHeights();
    s().loadMap(map(), 'm', 'ws');
    loadOpenMapHeights();
    answers[0](patch(1)); // the first opening's answer, late
    await settle();
    expect(s().heights).toBeNull();
    answers[1](patch(2));
    await settle();
    expect(s().heights?.cm[0]).toBe(2);
  });

  it('does nothing for a map without elevation, or with heights already loaded', () => {
    s().loadMap({ ...map(), properties: [] }, 'plain', 'ws');
    loadOpenMapHeights();
    s().loadMap(map(), 'm', 'ws');
    s().setHeights(patch(5));
    loadOpenMapHeights();
    expect(getHeights).not.toHaveBeenCalled();
  });
});
