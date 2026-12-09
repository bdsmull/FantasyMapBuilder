import { describe, it, expect, beforeEach } from 'vitest';
import { checkTerrain, describeMismatch, groundAt, terrainTable } from '../utils/terrainMismatch';
import { childToParent, invert } from '../utils/crossScaleLines';
import { getWarnings } from '../utils/hierarchyPanelLogic';
import { useMapStore } from '../store/mapStore';
import type { TmjMap, TmjTileset, TmjTileLayer, TmjProperty } from '../types/tmj';
import type { WorldSetNode } from '../types/worldSet';

type Tile = [name: string, code?: string];

const tileset = (name: string, firstgid: number, tiles: Tile[]): TmjTileset => ({
  firstgid, name, tilewidth: 16, tileheight: 16, tilecount: tiles.length, columns: tiles.length, image: '',
  tiles: tiles.map(([type, code], id) => ({ id, type, properties: code ? [{ name: 'code', type: 'string', value: code }] : [] })),
});

// A legend-style tileset: gids 1..
const LEGEND: Tile[] = [['Grassy Plains', 'p'], ['Dense Forest', 'F'], ['Deep Salt Water', 'O'], ['Shallow Salt Water', 'o'], ['Large Mountains', 'M'], ['Small Mountains', 'm']];
const [PLAINS, FOREST, DEEP, SHALLOW, LARGE_MTN, SMALL_MTN] = [1, 2, 3, 4, 5, 6];

const layer = (w: number, h: number, data: number[], id = 1, name = 'Ground'): TmjTileLayer => ({
  type: 'tilelayer', id, name, width: w, height: h, visible: true, opacity: 1, offsetx: 0, offsety: 0, data,
});

const square = (w: number, h: number, tilesets: TmjTileset[], fill: number, properties?: TmjProperty[]): TmjMap => ({
  orientation: 'orthogonal', width: w, height: h, tilewidth: 16, tileheight: 16,
  nextlayerid: 2, nextobjectid: 1, tilesets, properties,
  layers: [layer(w, h, new Array(w * h).fill(fill))],
});

const paint = (map: TmjMap, col: number, row: number, gid: number, layerIndex = 0) => {
  (map.layers[layerIndex] as TmjTileLayer).data[row * map.width + col] = gid;
};

/**
 * Parent 6 x 6 cells of 10 m; child 8 x 8 cells of 5 m (2 x 2 child cells per parent
 * cell), anchored so it covers parent cells 1..4 exactly.
 */
function scene(childFill = PLAINS, parentFill = PLAINS, childTilesets = [tileset('Legend', 1, LEGEND)]) {
  const parent = square(6, 6, [tileset('Legend', 1, LEGEND)], parentFill);
  const child = square(8, 8, childTilesets, childFill);
  const toParent = childToParent(child, 5, parent, 10, { col: 3, row: 3 }, null);
  return { parent, child, toChild: invert(toParent) };
}

describe('checkTerrain', () => {
  it('finds nothing where parent and child agree, and counts the cells it compared', () => {
    const { parent, child, toChild } = scene();
    const r = checkTerrain(parent, child, 'child', toChild);
    expect(r.checked).toBe(16);
    expect(r.mismatches).toEqual([]);
  });

  it('flags a cell whose terrain the child doesn\'t show there, with the tile to update it to', () => {
    const { parent, child, toChild } = scene();
    // Parent cell (1, 1) is child cells 0..1 x 0..1
    for (const [c, r] of [[0, 0], [1, 0], [0, 1], [1, 1]]) paint(child, c, r, FOREST);
    const [m, ...rest] = checkTerrain(parent, child, 'child', toChild).mismatches;
    expect(rest).toEqual([]);
    expect(m).toMatchObject({
      col: 1, row: 1, child: 'child', childTerrain: 'Dense Forest', share: 1, parentTerrain: 'Grassy Plains',
      waterOnly: false, fix: { layerIndex: 0, gid: FOREST },
    });
    expect(describeMismatch(m)).toBe("'child' is mostly Dense Forest (100%) here");
  });

  it('accepts a cell whose terrain makes up at least a quarter of the child under it', () => {
    const { parent, child, toChild } = scene();
    for (const [c, r] of [[0, 0], [1, 0], [0, 1]]) paint(child, c, r, FOREST); // 75% forest, 25% plains
    expect(checkTerrain(parent, child, 'child', toChild).mismatches).toEqual([]);
  });

  it('counts variants of a terrain as a match (deep and shallow water, large and small mountains)', () => {
    const { parent, child, toChild } = scene(DEEP, SHALLOW);
    paint(parent, 1, 1, LARGE_MTN);
    for (const [c, r] of [[0, 0], [1, 0], [0, 1], [1, 1]]) paint(child, c, r, SMALL_MTN);
    expect(checkTerrain(parent, child, 'child', toChild).mismatches).toEqual([]);
  });

  it('compares built-in tiles from before 2.2.0 by their codes', () => {
    // The parent uses the old built-in names (no codes) first, then the legend
    const old = tileset('Default Hex', 1, [['Plains'], ['Forest'], ['Ocean'], ['Coast']]);
    const legend = tileset('Legend', 5, LEGEND);
    const parent = square(6, 6, [old, legend], 1); // old Plains everywhere
    const child = square(8, 8, [tileset('Legend', 1, LEGEND)], PLAINS);
    for (const [c, r] of [[0, 0], [1, 0], [0, 1], [1, 1]]) paint(child, c, r, DEEP);
    const toChild = invert(childToParent(child, 5, parent, 10, { col: 3, row: 3 }, null));
    const r = checkTerrain(parent, child, 'child', toChild);
    expect(r.checked).toBe(16);
    // Old Plains matches Grassy Plains; the sea cell differs, and the update paints the parent's first tile for it (old Ocean)
    expect(r.mismatches.map((m) => [m.col, m.row, m.fix?.gid])).toEqual([[1, 1, 3]]);
  });

  it('compares only water vs. land when the parent has no tile for the child\'s terrain', () => {
    const town = tileset('Town', 1, [['Meadow'], ['River'], ['Yard']]);
    const { parent, child, toChild } = scene(1, PLAINS, [town]);
    // Cell (1, 1): all river; cell (2, 1): half river (not enough to disagree with land)
    for (const [c, r] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [2, 1]]) paint(child, c, r, 2);
    const ms = checkTerrain(parent, child, 'child', toChild).mismatches;
    expect(ms.map((m) => [m.col, m.row])).toEqual([[1, 1]]);
    expect(ms[0]).toMatchObject({ waterOnly: true, fix: null, waterShare: 1 });
    expect(describeMismatch(ms[0])).toBe("'child' is mostly water here");

    // A water cell over land
    paint(parent, 4, 4, DEEP);
    const water = checkTerrain(parent, child, 'child', toChild).mismatches.find((m) => m.col === 4);
    expect(water && describeMismatch(water)).toBe("'child' is mostly land here");
  });

  it('flags an unpainted parent cell over a painted child', () => {
    const { parent, child, toChild } = scene();
    paint(parent, 2, 3, 0);
    const [m] = checkTerrain(parent, child, 'child', toChild).mismatches;
    expect(m).toMatchObject({ col: 2, row: 3, parentTerrain: null, fix: { layerIndex: 0, gid: PLAINS } });
    expect(describeMismatch(m)).toBe("Not painted; 'child' is mostly Grassy Plains (100%) here");
  });

  it('skips cells the child covers less than half of, or leaves mostly unpainted', () => {
    const parent = square(6, 6, [tileset('Legend', 1, LEGEND)], PLAINS);
    const covered = (cells: number) => {
      const child = square(cells, cells, [tileset('Legend', 1, LEGEND)], FOREST);
      return checkTerrain(parent, child, 'child', invert(childToParent(child, 5, parent, 10, { col: 3, row: 3 }, null))).checked;
    };
    expect(covered(2)).toBe(1); // exactly one parent cell
    expect(covered(1)).toBe(0); // a quarter of one

    const { parent: p2, child: c2, toChild: t2 } = scene(0);
    expect(checkTerrain(p2, c2, 'child', t2).checked).toBe(0);
  });

  it('works on hex parents', () => {
    const hexParent: TmjMap = {
      ...square(8, 8, [tileset('Legend', 1, LEGEND)], PLAINS),
      orientation: 'hexagonal', tilewidth: 80, tileheight: 70, hexsidelength: 40, staggeraxis: 'x', staggerindex: 'odd',
    };
    const child = square(40, 40, [tileset('Legend', 1, LEGEND)], FOREST);
    const toChild = invert(childToParent(child, 1, hexParent, 10, { col: 4, row: 4 }, null));
    const r = checkTerrain(hexParent, child, 'child', toChild);
    expect(r.checked).toBeGreaterThanOrEqual(9);
    expect(r.mismatches.length).toBe(r.checked);
    expect(r.mismatches.every((m) => m.fix?.gid === FOREST)).toBe(true);
  });

  it('follows a child across the seam of a world that wraps', () => {
    const wrap = [{ name: 'wrapX', type: 'bool' as const, value: true }];
    const parent = square(6, 6, [tileset('Legend', 1, LEGEND)], PLAINS, wrap);
    const child = square(8, 8, [tileset('Legend', 1, LEGEND)], FOREST);
    // Anchored on the east edge: covers parent columns 4, 5 and (round the seam) 0, 1
    const toChild = invert(childToParent(child, 5, parent, 10, { col: 6, row: 3 }, null));
    const cols = new Set(checkTerrain(parent, child, 'child', toChild).mismatches.map((m) => m.col));
    expect([...cols].sort()).toEqual([0, 1, 4, 5]);
  });
});

describe('groundAt and terrainTable', () => {
  it('takes the lowest painted tile layer, or the lowest tile layer when unpainted', () => {
    const map = square(2, 1, [tileset('Legend', 1, LEGEND)], 0);
    map.layers.push(layer(2, 1, [FOREST, 0], 2, 'Top'));
    paint(map, 0, 0, PLAINS);
    expect(groundAt(map, 0, 0)).toEqual({ layerIndex: 0, gid: PLAINS });
    expect(groundAt(map, 1, 0)).toEqual({ layerIndex: 0, gid: 0 });
    paint(map, 0, 0, 0);
    expect(groundAt(map, 0, 0)).toEqual({ layerIndex: 1, gid: FOREST });
  });

  it('keys tiles by code, else by name, and knows water', () => {
    const t = terrainTable(square(1, 1, [tileset('Legend', 1, LEGEND), tileset('Town', 7, [['Meadow'], ['Mill Pond']])], 0));
    expect(t.info(FOREST)).toMatchObject({ key: 'c:F', name: 'Dense Forest', water: false });
    expect(t.info(DEEP)).toMatchObject({ key: 'c:O', family: 'f:water', water: true });
    expect(t.info(8)).toMatchObject({ key: 'n:mill pond', water: true });
    expect(t.info(0)).toBeNull();
    expect(t.gidFor('c:o')).toBe(SHALLOW);
    expect(t.gidFor('n:meadow')).toBe(7);
  });
});

describe('Terrain mismatch warning', () => {
  it('shows in the hierarchy panel', () => {
    const nodes: WorldSetNode[] = [
      { mapName: 'world', parentMapName: null, parentAnchor: null, z: 0 },
      { mapName: 'land', parentMapName: 'world', parentAnchor: { col: 3, row: 3 }, z: 0 },
    ];
    const map = (mpu: number): TmjMap => ({ ...square(8, 8, [], 0), metersPerUnit: mpu });
    const w = getWarnings(nodes[1], {
      mapDataCache: { world: map(10), land: map(5) },
      knownMapNames: new Set(['world', 'land']),
      allNodes: nodes,
      terrainMismatch: { land: "3 cells of 'world' differ from this map's terrain" },
    });
    expect(w).toContain("Terrain mismatch: 3 cells of 'world' differ from this map's terrain");
  });
});

describe('applyTileChanges', () => {
  const s = () => useMapStore.getState();
  const cell = (l: number, i: number) => (s().mapData!.layers[l] as TmjTileLayer).data[i];
  beforeEach(() => {
    const map = square(3, 1, [], 1);
    map.layers.push(layer(3, 1, [0, 0, 0], 2, 'Top'));
    s().loadMap(map, 'm', 'ws');
  });

  it('sets tiles on several layers as one undo step', () => {
    s().applyTileChanges([
      { layerIndex: 0, col: 0, row: 0, newGid: 4 },
      { layerIndex: 1, col: 2, row: 0, newGid: 5 },
      { layerIndex: 0, col: 1, row: 0, newGid: 1 }, // unchanged
      { layerIndex: 0, col: 9, row: 0, newGid: 4 }, // off the map
    ]);
    expect([cell(0, 0), cell(1, 2)]).toEqual([4, 5]);
    expect(s().past).toHaveLength(1);
    expect(s().isDirty).toBe(true);
    s().undo();
    expect([cell(0, 0), cell(1, 2)]).toEqual([1, 0]);
    s().redo();
    expect([cell(0, 0), cell(1, 2)]).toEqual([4, 5]);
  });

  it('does nothing when nothing changes', () => {
    s().applyTileChanges([{ layerIndex: 0, col: 0, row: 0, newGid: 1 }]);
    expect(s().past).toHaveLength(0);
  });
});
