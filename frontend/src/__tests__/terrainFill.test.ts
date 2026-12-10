import { describe, it, expect } from 'vitest';
import { applyFill, fillFromParent, isBlank } from '../utils/terrainFill';
import { childToParent } from '../utils/crossScaleLines';
import { cellCenter } from '../canvas/canvasUtils';
import { pixelToHex, hexLayout } from '../canvas/hexGeometry';
import type { TmjMap, TmjTileset, TmjTileLayer, TmjProperty } from '../types/tmj';

type Tile = [name: string, code?: string];

const tileset = (name: string, firstgid: number, tiles: Tile[]): TmjTileset => ({
  firstgid, name, tilewidth: 16, tileheight: 16, tilecount: tiles.length, columns: tiles.length, image: '',
  tiles: tiles.map(([type, code], id) => ({ id, type, properties: code ? [{ name: 'code', type: 'string', value: code }] : [] })),
});

const LEGEND: Tile[] = [['Grassy Plains', 'p'], ['Dense Forest', 'F'], ['Deep Salt Water', 'O'], ['Shallow Salt Water', 'o'], ['Large Mountains', 'M'], ['Small Mountains', 'm']];
const [PLAINS, FOREST, DEEP, , LARGE_MTN] = [1, 2, 3, 4, 5];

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

/** The filled tile at a child cell, or undefined when the fill leaves it alone. */
const at = (changes: ReturnType<typeof fillFromParent>['changes'], col: number, row: number) =>
  changes.find((c) => c.col === col && c.row === row)?.newGid;

/**
 * Parent 6 x 6 cells of 10 m; a blank child 8 x 8 cells of 5 m (2 x 2 child cells per
 * parent cell), anchored so it covers parent cells 1..4: child cell (c, r) lies in
 * parent cell (1 + c/2, 1 + r/2).
 */
function scene(childTilesets = [tileset('Legend', 1, LEGEND)], anchor = { col: 3, row: 3 }, properties?: TmjProperty[]) {
  const parent = square(6, 6, [tileset('Legend', 1, LEGEND)], PLAINS, properties);
  const child = square(8, 8, childTilesets, 0);
  return { parent, child, toParent: childToParent(child, 5, parent, 10, anchor, null) };
}

describe('fillFromParent', () => {
  it("gives each child cell the terrain of the parent cell under its centre", () => {
    const { parent, child, toParent } = scene();
    paint(parent, 1, 1, FOREST);
    paint(parent, 4, 4, DEEP);
    const r = fillFromParent(parent, child, toParent);
    expect(r.over).toBe(64);
    expect(r.changes).toHaveLength(64);
    expect(r.unmatched).toEqual([]);
    expect([at(r.changes, 0, 0), at(r.changes, 1, 1), at(r.changes, 2, 0)]).toEqual([FOREST, FOREST, PLAINS]);
    expect([at(r.changes, 6, 6), at(r.changes, 7, 7), at(r.changes, 5, 7)]).toEqual([DEEP, DEEP, PLAINS]);
    expect(r.changes.every((c) => c.layerIndex === 0)).toBe(true);
  });

  it('fills only empty cells, leaving any painted on any tile layer', () => {
    const { parent, child, toParent } = scene();
    child.layers.push(layer(8, 8, new Array(64).fill(0), 2, 'Top'));
    paint(child, 0, 0, LARGE_MTN);
    paint(child, 1, 0, FOREST, 1);
    const r = fillFromParent(parent, child, toParent);
    expect(r.changes).toHaveLength(62);
    expect([at(r.changes, 0, 0), at(r.changes, 1, 0)]).toEqual([undefined, undefined]);
  });

  it('uses another variant of a terrain the child lacks, and reports terrains with none', () => {
    // The child has plains and shallow water only
    const { parent, child, toParent } = scene([tileset('Small', 1, [['Grassy Plains', 'p'], ['Shallow Salt Water', 'o']])]);
    paint(parent, 1, 1, DEEP);
    paint(parent, 2, 1, FOREST);
    const r = fillFromParent(parent, child, toParent);
    expect(at(r.changes, 0, 0)).toBe(2); // shallow for deep
    expect(at(r.changes, 2, 0)).toBeUndefined();
    expect(r.unmatched).toEqual(['Dense Forest']);
    expect(r.changes).toHaveLength(60);
  });

  it('matches built-in tiles from before 2.2.0 by their codes', () => {
    const { child } = scene();
    const parent = square(6, 6, [tileset('Default Hex', 1, [['Plains'], ['Forest'], ['Ocean']])], 3); // old Ocean
    const r = fillFromParent(parent, child, childToParent(child, 5, parent, 10, { col: 3, row: 3 }, null));
    expect(r.changes).toHaveLength(64);
    expect(r.changes.every((c) => c.newGid === DEEP)).toBe(true);
  });

  it('leaves cells off the parent, or over unpainted parent cells, empty', () => {
    const { parent, child, toParent } = scene(undefined, { col: 0, row: 0 }); // covers parent cells -2..1
    paint(parent, 1, 1, 0);
    const r = fillFromParent(parent, child, toParent);
    expect(r.over).toBe(16); // child cells 4..7 x 4..7
    expect(r.changes).toHaveLength(12);
    expect(at(r.changes, 7, 7)).toBeUndefined();
    expect(at(r.changes, 4, 4)).toBe(PLAINS);
  });

  it('follows a child across the seam of a world that wraps', () => {
    const wrap = [{ name: 'wrapX', type: 'bool' as const, value: true }];
    // Anchored on the east edge: covers parent columns 4, 5 and (round the seam) 0, 1
    const { parent, child, toParent } = scene(undefined, { col: 6, row: 3 }, wrap);
    for (let row = 0; row < 6; row++) paint(parent, 0, row, FOREST);
    const r = fillFromParent(parent, child, toParent);
    expect(r.changes).toHaveLength(64);
    expect([at(r.changes, 3, 0), at(r.changes, 4, 0), at(r.changes, 5, 7), at(r.changes, 6, 0)]).toEqual([PLAINS, FOREST, FOREST, PLAINS]);
  });

  it('works on hex parents', () => {
    const parent: TmjMap = {
      ...square(8, 8, [tileset('Legend', 1, LEGEND)], PLAINS),
      orientation: 'hexagonal', tilewidth: 80, tileheight: 70, hexsidelength: 40, staggeraxis: 'x', staggerindex: 'odd',
    };
    paint(parent, 4, 4, FOREST);
    const child = square(40, 40, [tileset('Legend', 1, LEGEND)], 0);
    const toParent = childToParent(child, 1, parent, 10, { col: 4, row: 4 }, null);
    const r = fillFromParent(parent, child, toParent);
    expect(r.changes.length).toBe(r.over);
    const layout = hexLayout(parent);
    for (const c of r.changes) {
      const centre = cellCenter(child, c.col, c.row);
      const p = { x: centre.x * toParent.sx + toParent.ox, y: centre.y * toParent.sy + toParent.oy };
      const hex = pixelToHex(layout, p.x, p.y, parent.width, parent.height)!;
      expect(c.newGid).toBe(hex.col === 4 && hex.row === 4 ? FOREST : PLAINS);
    }
    expect(r.changes.some((c) => c.newGid === FOREST)).toBe(true);
  });
});

describe('isBlank and applyFill', () => {
  it('tells a map with no tiles, and paints a fill into a copy', () => {
    const { parent, child, toParent } = scene();
    expect(isBlank(child)).toBe(true);
    expect(isBlank(parent)).toBe(false);
    const filled = applyFill(child, fillFromParent(parent, child, toParent).changes);
    expect(isBlank(filled)).toBe(false);
    expect((filled.layers[0] as TmjTileLayer).data.every((g) => g === PLAINS)).toBe(true);
    expect(isBlank(child)).toBe(true); // the original is untouched
  });
});
