import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  saveWorldSet: vi.fn(async () => undefined),
}));

import { saveWorldSet } from '../api/client';
import { useWorldSetStore } from '../store/worldSetStore';
import type { WorldSetNode } from '../types/worldSet';
import { removeFromWorldSet, removeQuestion } from '../utils/removeMap';
import { mapsBelow } from '../utils/worldSetUtils';

const node = (mapName: string, parentMapName: string | null = null): WorldSetNode =>
  ({ mapName, parentMapName, parentAnchor: parentMapName ? { col: 1, row: 1 } : null, z: 0 });
const NODES = [node('world'), node('house', 'town'), node('kingdom', 'world'), node('town', 'kingdom'), node('isles', 'world')];
const left = () => useWorldSetStore.getState().activeWorldSet!.nodes.map((n) => n.mapName);

describe('removing a map from the world set', () => {
  const confirm = vi.fn(), alert = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('window', { confirm, alert });
    useWorldSetStore.setState({ activeWorldSetName: 'WS', activeWorldSet: { name: 'WS', version: '1.0', nodes: NODES } });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

  it('finds the maps below, nearest first', () => {
    expect(mapsBelow(NODES, 'kingdom')).toEqual(['town', 'house']);
    expect(mapsBelow(NODES, 'house')).toEqual([]);
    expect(mapsBelow([node('a', 'b'), node('b', 'a')], 'a')).toEqual(['b']); // a loop in a damaged file
  });

  it('asks when maps below would go too, and keeps everything on No', async () => {
    confirm.mockReturnValueOnce(false);
    expect(await removeFromWorldSet('kingdom')).toBe(false);
    expect(confirm.mock.calls[0][0]).toMatch(/2 maps below it[^]*• town\n[^]*• house\n/);
    expect(left()).toEqual(NODES.map((n) => n.mapName));
    expect(saveWorldSet).not.toHaveBeenCalled();
    confirm.mockReturnValueOnce(true);
    expect(await removeFromWorldSet('kingdom')).toBe(true);
    expect(left()).toEqual(['world', 'isles']);
    expect(saveWorldSet).toHaveBeenCalledTimes(1);
  });

  it('removes a map with none below without asking', async () => {
    expect(await removeFromWorldSet('house')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(left()).toEqual(['world', 'kingdom', 'town', 'isles']);
  });

  it('puts them back when the world set can’t be saved', async () => {
    vi.mocked(saveWorldSet).mockRejectedValueOnce(new Error('offline'));
    expect(await removeFromWorldSet('house')).toBe(false);
    expect(left()).toEqual(NODES.map((n) => n.mapName));
    expect(alert.mock.calls[0][0]).toContain('offline');
  });

  it('counts the rest of a long list', () => {
    const q = removeQuestion('x', Array.from({ length: 20 }, (_, i) => `m${i}`));
    expect(q).toContain('• m14\n  … and 5 more');
    expect(q).not.toContain('m15');
    expect(removeQuestion('x', ['y'])).toContain('with the map below it');
  });
});
