import { describe, it, expect } from 'vitest';
import { useMapStore } from '../store/mapStore';
import { tilesetForGid } from '../types/tmj';
import type { TmjMap, TmjTileset } from '../types/tmj';

const ts = (name: string, firstgid: number, tilecount: number): TmjTileset => ({
  firstgid, name, tilewidth: 16, tileheight: 16, tilecount, columns: tilecount, image: '',
  tiles: Array.from({ length: tilecount }, (_, id) => ({ id, type: `${name} ${id}`, properties: [] })),
});

describe('removeTileset', () => {
  it('keeps the other tilesets\' firstgid, so painted tiles keep their meaning', () => {
    // Coarse (GIDs 1-28) and Fine (29-60); the map is painted with Fine's tiles 0 and 3
    const coarse = ts('Coarse', 1, 28);
    const fine = ts('Fine', 29, 32);
    const map: TmjMap = {
      orientation: 'orthogonal', width: 2, height: 1, tilewidth: 16, tileheight: 16, nextlayerid: 2, nextobjectid: 1,
      tilesets: [coarse, fine],
      layers: [{ type: 'tilelayer', id: 1, name: 'Ground', width: 2, height: 1, visible: true, opacity: 1, offsetx: 0, offsety: 0, data: [29, 32] }],
    };
    const s = () => useMapStore.getState();
    s().loadMap(map, 'm', 'ws');
    s().removeTileset(1);
    const after = s().mapData!;
    expect(after.tilesets.map((t) => [t.name, t.firstgid])).toEqual([['Fine', 29]]);
    expect(after.layers[0].type === 'tilelayer' && after.layers[0].data).toEqual([29, 32]);
    const named = (gid: number) => tilesetForGid(after, gid)?.tiles.find((t) => t.id === gid - 29)?.type;
    expect([named(29), named(32)]).toEqual(['Fine 0', 'Fine 3']);
    // The store's previous tileset objects aren't changed in place
    expect(fine.firstgid).toBe(29);
    expect(s().isDirty).toBe(true);
  });
});
