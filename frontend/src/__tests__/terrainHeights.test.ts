import { describe, it, expect } from 'vitest';
import {
  tileTerrainHeight, terrainLookup, cellTerrain, heightsFromTerrain, hasTerrainHeights,
  suggestTerrainHeight, suggestTerrainOffset, withTerrainHeight, hasRelativeTerrain, hasAbsoluteTerrain, tilesetIsRelative, sampleNeighbours, terrainGaps, describeTerrainGaps,
} from '../utils/terrainHeights';
import { builtinTilesetFor, builtinTilesetsFor, COARSE_DETAIL_TILESET, FINE_DETAIL_TILESET } from '../data/defaultTilesets';
import { hexNeighbours } from '../utils/heightGrid';
import { createPatch } from '../utils/heightGrid';
import { useMapStore } from '../store/mapStore';
import type { TmjMap, TmjTileLayer, TmjTileEntry } from '../types/tmj';

const tile = (id: number, type: string, base?: number | string, relief?: number): TmjTileEntry => ({
  id, type, properties: [
    { name: 'color_r', type: 'int', value: 1 },
    ...(base !== undefined ? [{ name: 'heightBase', type: 'float' as const, value: base }] : []),
    ...(relief !== undefined ? [{ name: 'heightRelief', type: 'float' as const, value: relief }] : []),
  ],
});
const layer = (id: number, w: number, h: number, data: number[]): TmjTileLayer => ({
  type: 'tilelayer', id, name: `L${id}`, width: w, height: h, visible: true, opacity: 1, offsetx: 0, offsety: 0, data,
});
// GIDs: 1 Plains 100 m, 2 Hills 400 m, 3 Road (no settings), 4 Mountains 2000 m
const tileset = {
  firstgid: 1, name: 'Terrain', tilewidth: 16, tileheight: 16, tilecount: 4, columns: 4, image: '',
  tiles: [tile(0, 'Plains', 100, 20), tile(1, 'Hills', 400, 150), tile(2, 'Road'), tile(3, 'Mountains', '2000')],
};
const square = (w: number, h: number, layers: TmjTileLayer[]): TmjMap => ({
  orientation: 'orthogonal', width: w, height: h, tilewidth: 16, tileheight: 16,
  nextlayerid: 9, nextobjectid: 1, tilesets: [tileset], layers,
});

describe('tile settings', () => {
  it('reads base and relief in cm; a string base is accepted; relief is never negative', () => {
    expect(tileTerrainHeight(tile(0, 'x', 100, 20))).toEqual({ baseCm: 10000, reliefCm: 2000, relative: false });
    expect(tileTerrainHeight(tile(0, 'x', '12.5'))).toEqual({ baseCm: 1250, reliefCm: 0, relative: false });
    expect(tileTerrainHeight(tile(0, 'x', 0, -5))).toEqual({ baseCm: 0, reliefCm: 0, relative: false });
    expect(tileTerrainHeight(tile(0, 'x'))).toBeNull();
  });

  it('looks tiles up by GID, ignoring flip flags', () => {
    const lookup = terrainLookup(square(1, 1, []));
    expect(lookup(2)?.baseCm).toBe(40000);
    expect(lookup((0x80000000 | 2) >>> 0)?.baseCm).toBe(40000);
    expect(lookup(3)).toBeNull();
    expect(lookup(0)).toBeNull();
    expect(hasTerrainHeights(square(1, 1, []))).toBe(true);
  });

  it('a cell takes the topmost layer with settings: a road over hills is hills', () => {
    const map = square(2, 1, [layer(1, 2, 1, [2, 1]), layer(2, 2, 1, [3, 4])]);
    expect(cellTerrain(map).map((t) => t?.baseCm)).toEqual([40000, 200000]);
  });
});

describe('heightsFromTerrain', () => {
  it('ramps between types instead of a cliff, keeps hand-set and unpainted samples', () => {
    // Row of 6 cells: Plains x3, Hills x3; one row
    const map = square(6, 1, [layer(1, 6, 1, [1, 1, 1, 2, 2, 2])]);
    const patch = createPatch(map, -999);
    const { cm, changed } = heightsFromTerrain(map, patch);
    expect(changed).toBe(14);
    const row = Array.from(cm.slice(0, 7));
    for (let i = 1; i < row.length; i++) expect(row[i]).toBeGreaterThanOrEqual(row[i - 1]);
    expect(row[0]).toBeCloseTo(10000, -2);
    expect(row[6]).toBeCloseTo(40000, -2);
    expect(row[3]).toBe(25000); // the boundary corner: halfway

    patch.mask[3] = 1;
    expect(heightsFromTerrain(map, patch).cm[3]).toBe(-999);

    const bare = square(2, 1, [layer(1, 2, 1, [3, 0])]);
    const r = heightsFromTerrain(bare, createPatch(bare, 55));
    expect(r.changed).toBe(0);
    expect(Array.from(r.cm)).toEqual(new Array(6).fill(55));
  });

  it('a hex map of one type is that type everywhere', () => {
    const map: TmjMap = {
      ...square(5, 5, [layer(1, 5, 5, new Array(25).fill(4))]),
      orientation: 'hexagonal', tilewidth: 80, tileheight: 70, hexsidelength: 40, staggeraxis: 'x', staggerindex: 'odd',
    };
    const { cm, changed } = heightsFromTerrain(map, createPatch(map, 0));
    expect(changed).toBe(25);
    expect(new Set(cm)).toEqual(new Set([200000]));
  });
});

describe('sampleNeighbours (hex)', () => {
  it('matches hexNeighbours for every hex, for each stagger', () => {
    for (const [staggeraxis, staggerindex] of [['x', 'odd'], ['x', 'even'], ['y', 'odd'], ['y', 'even']] as const) {
      const map: TmjMap = {
        ...square(7, 6, []), orientation: 'hexagonal', tilewidth: 80, tileheight: 70, hexsidelength: 40, staggeraxis, staggerindex,
      };
      const ns = sampleNeighbours(map, 7, 6);
      for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 7; col++) {
          const expected = hexNeighbours(map, col, row).map((n) => n.row * 7 + n.col).sort((a, b) => a - b);
          expect(ns(row * 7 + col).sort((a, b) => a - b)).toEqual(expected);
        }
      }
    }
  });
});

describe('suggestions', () => {
  it('recognises common names, most specific first', () => {
    expect(suggestTerrainHeight('Flood Plain')?.baseM).toBe(10);
    expect(suggestTerrainHeight('Plains')?.baseM).toBe(100);
    expect(suggestTerrainHeight('Mountains')).toEqual({ baseM: 2000, reliefM: 800 });
    expect(suggestTerrainHeight('Deep Ocean')?.baseM).toBe(-3000);
    expect(suggestTerrainHeight('Low Ice')?.baseM).toBe(200);
    expect(suggestTerrainHeight('Canyon')).toBeNull();
  });

  it('suggests a height for every Coarse Detail terrain tile, with salt water below sea level', () => {
    for (const tile of COARSE_DETAIL_TILESET.tiles ?? []) {
      const category = tile.properties?.find((q) => q.name === 'category')?.value;
      if (category === 'TERRAIN') expect(suggestTerrainHeight(tile.type ?? ''), tile.type).not.toBeNull();
    }
    expect(suggestTerrainHeight('Deep Salt Water')?.baseM).toBe(-200);
    expect(suggestTerrainHeight('Shallow Salt Water')?.baseM).toBe(-5);
    expect(suggestTerrainHeight('Deep Fresh Water')?.baseM).toBe(-30);
    expect(suggestTerrainHeight('Shallow Fresh Water')?.baseM).toBe(-2);
    expect(suggestTerrainHeight('Salt Water')?.baseM).toBe(-5); // Fine Detail's shallow sea
    expect(suggestTerrainHeight('Woods')?.baseM).toBe(200);
    expect(suggestTerrainHeight('Wood Floor')).toBeNull(); // a floor, not a wood
    expect(suggestTerrainHeight('Forested Foothills')?.baseM).toBe(800);
    expect(suggestTerrainHeight('Large Forested Mountains')?.baseM).toBe(2500);
    expect(suggestTerrainHeight('Large Rocky Mountains')?.baseM).toBe(2500);
    expect(suggestTerrainHeight('Small Rocky Mountains')?.baseM).toBe(1500);
    expect(suggestTerrainHeight('Small Forested Mountains')?.baseM).toBe(1500);
    expect(suggestTerrainHeight('Grassy Plateau')?.baseM).toBe(1000);
    expect(suggestTerrainHeight('High Ice')?.baseM).toBe(2000);
    expect(suggestTerrainHeight('Low Ice')?.baseM).toBe(200);
    expect(suggestTerrainHeight('Sandy Desert')?.baseM).toBe(300);
    expect(suggestTerrainHeight('Rocky Desert')?.baseM).toBe(300);
    expect(suggestTerrainHeight('Sand')?.baseM).toBe(2);
    expect(suggestTerrainHeight('Forested Hills')?.baseM).toBe(400);
  });

  it('replaces only the height properties', () => {
    const props = withTerrainHeight(tile(0, 'x', 1, 1).properties, 5, null);
    expect(props).toEqual([{ name: 'color_r', type: 'int', value: 1 }, { name: 'heightBase', type: 'float', value: 5 }]);
  });
});

describe('setTileProperties (store)', () => {
  it('changes the tiles in one tileset and marks the map changed', () => {
    const s = () => useMapStore.getState();
    s().loadMap(square(1, 1, [layer(1, 1, 1, [1])]), 'm', 'ws');
    s().setTileProperties(1, { 2: withTerrainHeight([], 3, 1) });
    const t = s().mapData!.tilesets[0].tiles[2];
    expect(tileTerrainHeight(t)).toEqual({ baseCm: 300, reliefCm: 100, relative: false });
    expect(s().isDirty).toBe(true);
    expect(s().mapData!.tilesets[0].tiles[0]).toBe(tileset.tiles[0]);
  });
});

describe('terrain without base heights', () => {
  // A second tileset (GIDs 5-6) with no height settings at all
  const plain = {
    firstgid: 5, name: 'Default Hex', tilewidth: 16, tileheight: 16, tilecount: 2, columns: 2, image: '',
    tiles: [tile(0, 'Plains'), tile(1, 'Forest')],
  };
  const map = (data: number[], top?: number[]): TmjMap => ({
    ...square(3, 2, [layer(1, 3, 2, data), ...(top ? [layer(2, 3, 2, top)] : [])]),
    tilesets: [tileset, plain],
  });

  it('lists the painted types that left cells without a height, most cells first, and empty cells', () => {
    const { gaps, emptyCells } = terrainGaps(map([5, 6, 6, 1, 3, 0]));
    expect(gaps).toEqual([
      { tileset: 'Default Hex', type: 'Forest', cells: 2 },
      { tileset: 'Default Hex', type: 'Plains', cells: 1 },
      { tileset: 'Terrain', type: 'Road', cells: 1 },
    ]);
    expect(emptyCells).toBe(1);
    expect(describeTerrainGaps(gaps, emptyCells)).toBe(
      'No height setting for Forest, Plains (Default Hex); Road (Terrain): 4 cells kept their current height. '
      + '1 unpainted cell kept its current height.',
    );
  });

  it('a road over terrain with a height is not a gap; nothing missing says nothing', () => {
    expect(terrainGaps(map([1, 2, 4, 1, 2, 4], [3, 3, 0, 0, 0, 0])).gaps).toEqual([]);
    expect(describeTerrainGaps([], 0)).toBe('');
  });
});

describe('built-in tilesets', () => {
  it('Coarse Detail for Town scale and larger, Fine Detail for Site and smaller, else by shape', () => {
    expect(COARSE_DETAIL_TILESET.name).toBe('Coarse Detail');
    expect(FINE_DETAIL_TILESET.name).toBe('Fine Detail');
    expect(builtinTilesetFor('town', 'orthogonal')).toBe(COARSE_DETAIL_TILESET);
    expect(builtinTilesetFor('world', 'orthogonal')).toBe(COARSE_DETAIL_TILESET);
    expect(builtinTilesetFor('site', 'hexagonal')).toBe(FINE_DETAIL_TILESET);
    expect(builtinTilesetFor(undefined, 'hexagonal')).toBe(COARSE_DETAIL_TILESET);
    expect(builtinTilesetFor('custom', 'orthogonal')).toBe(FINE_DETAIL_TILESET);
  });

  it('new maps from Town to Local scale also get Fine Detail, after Coarse Detail', () => {
    const names = (scale: string | undefined, o = 'hexagonal') => builtinTilesetsFor(scale, o).map((t) => t.name);
    for (const s of ['town', 'city', 'local']) expect(names(s), s).toEqual(['Coarse Detail', 'Fine Detail']);
    for (const s of ['province', 'kingdom', 'continent', 'world']) expect(names(s), s).toEqual(['Coarse Detail']);
    for (const s of ['site', 'dungeon', 'battle', 'room']) expect(names(s, 'orthogonal'), s).toEqual(['Fine Detail']);
    expect(names(undefined)).toEqual(['Coarse Detail']);
  });
});

describe('relative terrain (offsets from the ground)', () => {
  const offsetTile = (id: number, type: string, offset: number, relief?: number): TmjTileEntry => ({
    id, type, properties: [
      { name: 'heightOffset', type: 'float', value: offset },
      ...(relief !== undefined ? [{ name: 'heightRelief', type: 'float' as const, value: relief }] : []),
    ],
  });
  // GIDs 1-4 absolute (as above), 5 Field +0, 6 Pond −1.5 m, 7 Quay +1 m
  const detail = {
    firstgid: 5, name: 'Detail', tilewidth: 16, tileheight: 16, tilecount: 3, columns: 3, image: '',
    tiles: [offsetTile(0, 'Field', 0, 0.5), offsetTile(1, 'Pond', -1.5, 0.3), offsetTile(2, 'Quay', 1)],
  };
  const map = (data: number[], w = data.length) => ({
    ...square(w, 1, [layer(1, w, 1, data)]), orientation: 'hexagonal' as const, staggeraxis: 'x' as const, staggerindex: 'odd' as const,
    hexsidelength: 8, tilesets: [tileset, detail],
  });

  it('reads an offset as relative; a base wins over an offset', () => {
    expect(tileTerrainHeight(offsetTile(0, 'Pond', -1.5, 0.3))).toEqual({ baseCm: -150, reliefCm: 30, relative: true });
    const both = { id: 0, type: 'x', properties: [
      { name: 'heightOffset', type: 'float' as const, value: 2 }, { name: 'heightBase', type: 'float' as const, value: 7 },
    ] };
    expect(tileTerrainHeight(both)).toEqual({ baseCm: 700, reliefCm: 0, relative: false });
  });

  it('sets relative terrain on the ground under each sample, absolute terrain at its own height', () => {
    // Hex map: one sample per cell. Ground rises 10 m per cell from 100 m
    const m = map([5, 6, 7, 1]);
    const ground = (i: number) => 10_000 + i * 1000;
    const { cm, changed } = heightsFromTerrain(m, createPatch(m, 0), ground);
    expect(changed).toBe(4);
    expect(hasRelativeTerrain(m)).toBe(true);
    expect(hasAbsoluteTerrain(m)).toBe(true);
    // Before smoothing: field 100 m, pond 109.5 m, quay 121 m, plains 100 m (absolute); smoothing
    // blends neighbours, so check the ordering it keeps and that the field follows the ground
    // A field (offset 0) follows the rising ground (smoothing evens out the ends)
    const raw = heightsFromTerrain(map([5, 5, 5]), createPatch(map([5, 5, 5]), 0), ground).cm;
    expect(raw[1]).toBe(11_000);
    expect(raw[0]).toBeLessThan(raw[1]);
    expect(raw[2]).toBeGreaterThan(raw[1]);
    // On level ground the field is exactly the ground
    expect([...heightsFromTerrain(map([5, 5, 5]), createPatch(map([5, 5, 5]), 0), () => 5000).cm]).toEqual([5000, 5000, 5000]);
    expect(cm[1]).toBeLessThan(cm[2]);
  });

  it('without a ground, measures from sea level', () => {
    const m = map([6, 6]);
    expect([...heightsFromTerrain(m, createPatch(m, 0)).cm]).toEqual([-150, -150]);
  });

  it('square maps mix absolute and relative types at a corner by their share', () => {
    // 2 x 1 cells: Plains (100 m) | Field (+0): the shared corners average 100 m and the ground
    const m = { ...square(2, 1, [layer(1, 2, 1, [1, 5])]), tilesets: [tileset, detail] };
    const { cm } = heightsFromTerrain(m, createPatch(m, 0), () => 2000);
    // Corner samples (3 x 2): left column plains only, right column field only, middle mixed
    expect(cm[0]).toBeGreaterThan(cm[2]);
    expect(cm[2]).toBeGreaterThanOrEqual(2000);
  });

  it('writes an offset with withTerrainHeight(relative), replacing a base', () => {
    const props = withTerrainHeight(tile(0, 'x', 1, 1).properties, -1.5, 0.3, true);
    expect(props).toEqual([
      { name: 'color_r', type: 'int', value: 1 },
      { name: 'heightOffset', type: 'float', value: -1.5 },
      { name: 'heightRelief', type: 'float', value: 0.3 },
    ]);
  });

  it('suggests offsets for detail terrain names, and none for walls and objects', () => {
    const s = (n: string) => suggestTerrainOffset(n);
    expect(s('Fresh Water')).toEqual({ offsetM: -1.5, reliefM: 0.3 });
    expect(s('Deep Salt Water')?.offsetM).toBe(-8);
    expect(s('Deep Fresh Water')?.offsetM).toBe(-4);
    expect(s('Riverbed')?.offsetM).toBe(-2);
    expect(s('Cobbled Road')).toEqual({ offsetM: 0.1, reliefM: 0.1 });
    expect(s('Wood Floor')).toEqual({ offsetM: 0.2, reliefM: 0 });
    expect(s('Quay')?.offsetM).toBe(1);
    expect(s('Town Blocks')?.offsetM).toBe(0.3);
    expect(s('Winter corn')).toEqual({ offsetM: 0, reliefM: 0.5 });
    expect(s('Pasture')).toEqual({ offsetM: 0, reliefM: 1 });
    expect(s('Woodland')).toEqual({ offsetM: 0, reliefM: 1.5 });
    expect(s('Heath')?.reliefM).toBe(2);
    for (const n of ['Stone Wall', 'Wood Wall', 'Cliff', 'Tree', 'Rock', 'Bridge', 'Door', 'Chest']) expect(s(n), n).toBeNull();
  });
});

describe('tilesetIsRelative (the Heights editor\'s starting mode)', () => {
  const bare = (name: string) => ({ name, tiles: [tile(0, 'Grass'), tile(1, 'Sand')] });
  it('goes by the settings a tileset has', () => {
    expect(tilesetIsRelative(tileset)).toBe(false); // base heights
    expect(tilesetIsRelative(FINE_DETAIL_TILESET)).toBe(true); // offsets
    expect(tilesetIsRelative(COARSE_DETAIL_TILESET)).toBe(false);
    // Fine Detail's offsets, renamed and with Coarse's name: still relative
    expect(tilesetIsRelative({ ...FINE_DETAIL_TILESET, name: 'Coarse Detail' })).toBe(true);
  });

  it('without settings: relative, except Coarse Detail and its numbered copies', () => {
    expect(tilesetIsRelative(bare('Fine Detail'))).toBe(true);
    expect(tilesetIsRelative(bare('Nauram Town'))).toBe(true);
    expect(tilesetIsRelative(bare('Coarse Detail'))).toBe(false);
    expect(tilesetIsRelative(bare('Coarse Detail (2)'))).toBe(false);
  });
});
