import { describe, expect, it } from 'vitest';
import type { TmjMap } from '../types/tmj';
import type { WorldSetNode } from '../types/worldSet';
import { placeOnNewParent, withMapsAbove } from '../utils/newParent';
import { cellToPixel } from '../utils/worldSurface';
import { mapFrame, pixelToWorld } from '../utils/worldCoords';
import type { WorldMapSource } from '../utils/worldCoords';

const map = (width: number, height: number, mpu: number, extra: Partial<TmjMap> = {}): WorldMapSource => ({
  mpu, map: { orientation: 'orthogonal', width, height, tilewidth: 32, tileheight: 32, layers: [], tilesets: [], nextlayerid: 1, nextobjectid: 1, ...extra },
});
const hex: Partial<TmjMap> = { orientation: 'hexagonal', tilewidth: 80, tileheight: 70, hexsidelength: 40, staggeraxis: 'x', staggerindex: 'odd' };
const node = (mapName: string, parentMapName: string | null, col = 0, row = 0, parentOffset?: { x: number; y: number }): WorldSetNode =>
  ({ mapName, parentMapName, parentAnchor: parentMapName ? { col, row } : null, z: 0, ...(parentOffset ? { parentOffset } : {}) });

const MAPS: Record<string, WorldMapSource | undefined> = {
  world: map(40, 30, 1000, hex), kingdom: map(50, 50, 200, hex), county: map(30, 20, 100), town: map(20, 20, 10), isles: map(10, 10, 100), moon: map(20, 20, 1000), blank: undefined,
};
const NODES = [
  node('world', null), node('kingdom', 'world', 12, 9), node('county', 'kingdom', 25, 30, { x: 0.3, y: -0.2 }),
  node('town', 'world', 12, 10, { x: 0.21, y: 0.37 }), node('isles', 'world', 35, 3), node('moon', null), node('blank', 'world', 2, 2), node('hut', 'blank', 1, 1),
];
const lookup = (nodes: WorldSetNode[]) => (name: string) => (nodes.some((n) => n.mapName === name) ? MAPS[name] : undefined);
/** The middle of a map, in world meters. */
const middle = (name: string, nodes: WorldSetNode[]) => {
  const { map: m } = MAPS[name]!, p = cellToPixel(m, m.width / 2, m.height / 2);
  return pixelToWorld(mapFrame(name, nodes, lookup(nodes))!, m, p.x, p.y);
};
const move = (name: string, to: string, nodes = NODES) => placeOnNewParent(name, to, nodes, lookup(nodes));

describe('a placed map given another parent', () => {
  it('stays where it is in the world, on a finer parent, a coarser one, and square or hex', () => {
    for (const [name, to] of [['town', 'kingdom'], ['town', 'county'], ['county', 'world']]) {
      const place = move(name, to);
      if (!('anchor' in place)) throw new Error(place.problem);
      const moved = NODES.map((n) => (n.mapName === name ? node(name, to, place.anchor.col, place.anchor.row, place.offset ?? undefined) : n));
      const a = middle(name, NODES), b = middle(name, moved);
      expect([b.x - a.x, b.y - a.y].map((d) => Math.abs(d) < 1e-6), `${name} on ${to}`).toEqual([true, true]);
    }
  });

  it('says why it can’t', () => {
    expect(move('town', 'isles')).toEqual({ problem: '"isles" doesn\'t cover that spot' });
    expect(move('town', 'moon')).toEqual({ problem: '"moon" isn\'t part of the same world' });
    expect(move('town', 'blank')).toEqual({ problem: '"blank" has no scale, or its file can\'t be read' });
    expect(move('blank', 'kingdom')).toEqual({ problem: '"blank" has no scale, or its file can\'t be read' });
    MAPS.hut = map(5, 5, 1);
    expect(move('hut', 'town')).toEqual({ problem: 'a map above "hut" has no scale, or its file can\'t be read' });
    expect(move('town', 'hut')).toEqual({ problem: 'a map above "hut" has no scale, or its file can\'t be read' });
  });

  it('finds its place across the seam of a wrapped world', () => {
    const wrapped: Record<string, WorldMapSource> = { ring: map(40, 20, 1000, { properties: [{ name: 'wrapX', type: 'bool', value: true }] }), edge: map(40, 40, 100), camp: map(10, 10, 10) };
    // edge spans columns 38 to 42 of 40; camp is at column 1.5, on its far side
    const nodes = [node('ring', null), node('edge', 'ring', 40, 10), node('camp', 'ring', 1, 10)];
    const place = placeOnNewParent('camp', 'edge', nodes, (n) => wrapped[n]);
    expect(place).toMatchObject({ anchor: { col: 35, row: 25 } });
  });

  it('needs the maps above both', () => {
    expect(withMapsAbove(NODES, ['county', 'town']).sort()).toEqual(['county', 'kingdom', 'town', 'world']);
    expect(withMapsAbove([node('a', 'b'), node('b', 'a')], ['a'])).toEqual(['a', 'b']);
  });
});
