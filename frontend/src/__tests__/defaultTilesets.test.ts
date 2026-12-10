import { describe, it, expect } from 'vitest';
import { BUILTIN_TILESETS, COARSE_DETAIL_TILESET, FINE_DETAIL_TILESET, TILE_CODE } from '../data/defaultTilesets';
import type { TmjTileset } from '../types/tmj';
import { suggestTerrainHeight, suggestTerrainOffset, tileTerrainHeight } from '../utils/terrainHeights';

/** The terrain types of the world legend (geography.md), by letter. */
const _LEGEND_CODES = 'MmLlHhRrTtPpDdFfWwOoIiSs'.split('');
/** Codes the editor adds for its other types: volcano, tundra, city, dungeon. */
const _EXTRA_CODES = 'vuCc'.split('');

function codes(ts: TmjTileset): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tile of ts.tiles ?? []) {
    const code = tile.properties?.find((p) => p.name === TILE_CODE)?.value;
    if (typeof code === 'string') out[tile.type ?? ''] = code;
  }
  return out;
}

describe('built-in tilesets', () => {
  it('Fine Detail comes with relative heights on its ground tiles; walls and objects have none', () => {
    const fine = (name: string) => tileTerrainHeight(FINE_DETAIL_TILESET.tiles!.find((t) => t.type === name));
    for (const tile of FINE_DETAIL_TILESET.tiles!) {
      const cat = tile.properties?.find((p) => p.name === 'category')?.value;
      const own = tileTerrainHeight(tile);
      if (cat !== 'TERRAIN') { expect(own, tile.type).toBeNull(); continue; }
      const s = suggestTerrainOffset(tile.type ?? '')!;
      expect(own, tile.type).toEqual({ baseCm: Math.round(s.offsetM * 100), reliefCm: Math.round(s.reliefM * 100), relative: true });
    }
    expect(fine('Fresh Water')).toEqual({ baseCm: -150, reliefCm: 30, relative: true });
    expect(fine('Grass')).toEqual({ baseCm: 0, reliefCm: 100, relative: true });
    expect(fine('Road')).toEqual({ baseCm: 10, reliefCm: 10, relative: true });
  });

  it('Coarse Detail comes with the suggested heights on its landscape tiles; City and Dungeon have none', () => {
    for (const tile of COARSE_DETAIL_TILESET.tiles ?? []) {
      const own = tileTerrainHeight(tile);
      if (tile.type === 'City' || tile.type === 'Dungeon') {
        expect(own, tile.type).toBeNull();
        continue;
      }
      const s = suggestTerrainHeight(tile.type ?? '')!;
      expect(own, tile.type).toEqual({ baseCm: s.baseM * 100, reliefCm: s.reliefM * 100, relative: false });
    }
    expect(tileTerrainHeight(COARSE_DETAIL_TILESET.tiles![0])).toEqual({ baseCm: 250_000, reliefCm: 90_000, relative: false });
    expect(FINE_DETAIL_TILESET.tiles!.every((t) => tileTerrainHeight(t)?.relative !== false)).toBe(true);
  });

  it('Coarse Detail has a tile for every legend code and the added ones, once each', () => {
    expect(Object.values(codes(COARSE_DETAIL_TILESET)).sort()).toEqual([..._LEGEND_CODES, ..._EXTRA_CODES].sort());
    expect(Object.keys(codes(COARSE_DETAIL_TILESET))).toHaveLength(COARSE_DETAIL_TILESET.tiles.length);
  });

  it('Coarse Detail lists the legend types in the legend order, the others beside them', () => {
    const tiles = COARSE_DETAIL_TILESET.tiles ?? [];
    const coded = tiles.map((t) => t.properties?.find((p) => p.name === TILE_CODE)?.value).filter((c) => c !== undefined);
    expect(coded).toEqual('MmvLlHhRrTtPpDdFfWwOoIiuSsCc'.split(''));
    const names = tiles.map((t) => t.type);
    expect(names.slice(0, 5)).toEqual([
      'Large Rocky Mountains', 'Small Rocky Mountains', 'Volcano', 'Large Forested Mountains', 'Small Forested Mountains',
    ]);
    expect(names.indexOf('Tundra')).toBe(names.indexOf('Low Ice') + 1);
    expect(names.slice(-2)).toEqual(['City', 'Dungeon']);
  });

  it('Fine Detail gives every tile its own code', () => {
    const fine = codes(FINE_DETAIL_TILESET);
    expect(Object.keys(fine)).toHaveLength(32);
    expect(FINE_DETAIL_TILESET.tiles).toHaveLength(32);
    expect(new Set(Object.values(fine)).size).toBe(32);
  });

  it('Fine Detail uses a legend letter only on that very type, and no other Coarse Detail letter', () => {
    const fine = codes(FINE_DETAIL_TILESET);
    const coarse = codes(COARSE_DETAIL_TILESET);
    const shared = Object.entries(fine).filter(([, c]) => Object.values(coarse).includes(c));
    expect(Object.fromEntries(shared)).toEqual({
      Snow: 'i', Ice: 'I', Tundra: 'u',
      'Fresh Water': 'w', 'Deep Fresh Water': 'W', 'Salt Water': 'o', 'Deep Salt Water': 'O',
      Wetlands: 'S', Swamp: 's', 'Dense Forest': 'F',
    });
    // Same code, same kind of tile: the Coarse Detail tile's name ends like the Fine one's
    for (const [name, code] of shared) {
      const coarseName = Object.entries(coarse).find(([, c]) => c === code)![0];
      const core = name.replace(/^(Deep |Fresh |Salt )+/, '').replace('Snow', 'Ice');
      expect(coarseName).toContain(core);
    }
  });

  it.each(BUILTIN_TILESETS.map((ts) => [ts.name, ts] as const))('%s: tile count, IDs and sheet size agree', (_name, ts) => {
    const tiles = ts.tiles ?? [];
    expect(tiles.map((t) => t.id)).toEqual(tiles.map((_, i) => i));
    expect(ts.tilecount).toBe(tiles.length);
    expect(ts.imagewidth).toBe(ts.columns * ts.tilewidth);
    expect(ts.imageheight).toBe(Math.ceil(ts.tilecount / ts.columns) * ts.tileheight);
  });
});
