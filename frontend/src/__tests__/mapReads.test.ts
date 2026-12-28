/** Maps read to show with the open one: each fetched once, until something could have changed. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addFloorPlanLevel, copyFloorPlan, deleteFloorPlan, deleteFloorPlanLevel, renameFloorPlan, saveMap, saveWorldSet } from '../api/client';
import { readHeights, readMap, readMaps } from '../store/mapReads';
import { useMapStore } from '../store/mapStore';
import type { TmjMap } from '../types/tmj';
import type { WorldSet } from '../types/worldSet';

const map = { orientation: 'orthogonal', width: 2, height: 2, tilewidth: 10, tileheight: 10, layers: [], tilesets: [], nextlayerid: 1, nextobjectid: 1 } as TmjMap;
const open = () => useMapStore.getState().loadMap(map, 'open', 'ws');

describe('reading maps to show with the open one', () => {
  let fetched: string[];
  let missing: string[];
  beforeEach(() => {
    fetched = [];
    missing = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (init?.method) return new Response('{}');
      const name = url.split('/').slice(-2).join('/');
      fetched.push(name);
      return missing.includes(name) ? new Response('', { status: 404 }) : new Response(JSON.stringify(map));
    });
    open(); // each test starts with nothing read
  });

  it('fetches each once, also when asked again before it arrives', async () => {
    const [a, b] = await Promise.all([readMap('ws', 'town'), readMap('ws', 'town')]);
    expect(b).toBe(a);
    expect(await readMap('ws', 'town')).toBe(a);
    await readMap('other', 'town');
    missing = ['heights/town'];
    expect(await readHeights('ws', 'town')).toBeNull();
    expect(await readHeights('ws', 'town')).toBeNull();
    expect(fetched).toEqual(['maps/town', 'maps/town', 'heights/town']);
  });

  it('reads them again once a map is opened or saved, not when the world set is', async () => {
    await readMap('ws', 'town');
    await saveWorldSet('ws', { name: 'ws', nodes: [] } as unknown as WorldSet);
    await readMap('ws', 'town');
    expect(fetched).toHaveLength(1);
    await saveMap('ws', 'town', map);
    await readMap('ws', 'town');
    expect(fetched).toHaveLength(2);
    open();
    await readMap('ws', 'town');
    expect(fetched).toHaveLength(3);
  });

  it('reads them again once a floor plan\'s levels change', async () => {
    const changes = [
      () => addFloorPlanLevel('ws', 'inn', 0, 'above'), () => deleteFloorPlanLevel('ws', 'inn@1'),
      () => renameFloorPlan('ws', 'inn', 'tavern'), () => copyFloorPlan('ws', 'inn', 'tavern'), () => deleteFloorPlan('ws', 'inn'),
    ];
    for (const [i, change] of changes.entries()) {
      await readMap('ws', 'inn@1');
      expect(fetched).toHaveLength(i + 1);
      await change();
    }
  });

  it('shares what was read while the page loads with the first map opened', async () => {
    useMapStore.setState({ mapLoads: 0 });
    await readMap('ws', 'first');
    open();
    await readMap('ws', 'first');
    expect(fetched).toEqual(['maps/first']);
  });

  it("leaves out maps that can't be read, and tries them again next time", async () => {
    missing = ['maps/lost'];
    expect([...(await readMaps('ws', ['town', 'lost'])).keys()]).toEqual(['town']);
    missing = [];
    expect([...(await readMaps('ws', ['town', 'lost'])).keys()]).toEqual(['town', 'lost']);
    expect(fetched).toEqual(['maps/town', 'maps/lost', 'maps/lost']);
  });
});
