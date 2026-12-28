/** Regions of the maps above and below, placed on the open map (#82). */
import { describe, expect, it } from 'vitest';
import { mapExtent, relatedMaps } from '../utils/crossScale';
import type { MapSource, RelatedMap } from '../utils/crossScale';
import { insideShape } from '../utils/ceilings';
import { clipShape } from '../utils/crossScaleAreas';
import { distinctRegions, ghostRegions, shownGhostRegions, withRegionsBelow } from '../utils/crossScaleRegions';
import type { GhostRegion } from '../utils/crossScaleRegions';
import { shapeArea } from '../utils/regions';
import type { TmjObject } from '../types/tmj';
import type { WorldSetNode } from '../types/worldSet';

const box = (id: number, name: string, x0: number, y0: number, x1: number, y1: number, extra: Partial<TmjObject> = {}): TmjObject => ({
  id, name, type: 'region', x: x0, y: y0, width: 0, height: 0, visible: true,
  polygon: [{ x: 0, y: 0 }, { x: x1 - x0, y: 0 }, { x: x1 - x0, y: y1 - y0 }, { x: 0, y: y1 - y0 }], ...extra,
});
const grid = (mpu: number, objects: TmjObject[], layerVisible = true): MapSource => ({
  mpu,
  map: {
    orientation: 'orthogonal', width: 20, height: 20, tilewidth: 10, tileheight: 10, nextlayerid: 3, nextobjectid: 50, tilesets: [], metersPerUnit: mpu,
    layers: [{ type: 'objectgroup', id: 2, name: 'Regions', visible: layerVisible, opacity: 1, offsetx: 0, offsety: 0, color: '#fff', objects }],
  },
});
const node = (mapName: string, parentMapName: string | null): WorldSetNode => ({ mapName, parentMapName, parentAnchor: parentMapName ? { col: 5, row: 5 } : null, z: 0 });
// The kingdom covers world px 40..60, the town kingdom px 40..60: ten times the detail each time
const nodes = [node('world', null), node('kingdom', 'world'), node('town', 'kingdom')];

function open(name: string, sources: Record<string, MapSource>) {
  const related = relatedMaps(name, nodes, (n) => sources[n]);
  const rect = mapExtent(sources[name].map);
  return { related, rect, ghosts: ghostRegions(related, rect) };
}
const byName = (ghosts: GhostRegion[], name: string) => ghosts.find((g) => g.name === name)!;
const all = { above: true, below: true };
const names = (ghosts: GhostRegion[]) => ghosts.map((g) => `${g.source.name}:${g.name}`);

describe('clipShape', () => {
  const r = { x0: 0, y0: 0, x1: 10, y1: 10 };
  it('keeps the part inside', () => {
    const parts = clipShape([{ x: -5, y: 2 }, { x: 5, y: 2 }, { x: 5, y: 8 }, { x: -5, y: 8 }], r);
    expect(parts.map(shapeArea)).toEqual([30]);
    expect(clipShape([{ x: 20, y: 20 }, { x: 30, y: 20 }, { x: 30, y: 30 }], r)).toEqual([]);
    const around = [{ x: -5, y: -5 }, { x: 15, y: -5 }, { x: 15, y: 15 }, { x: -5, y: 15 }];
    expect(clipShape(around, r).map(shapeArea)).toEqual([100]);
  });

  it('gives a part for each time a hollow shape comes in', () => {
    // A C open to the east, its back beside the map; the same drawn the other way round
    const c = [{ x: -9, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 3 }, { x: -7, y: 3 }, { x: -7, y: 7 }, { x: 6, y: 7 }, { x: 6, y: 9 }, { x: -9, y: 9 }];
    for (const shape of [c, [...c].reverse()]) {
      const parts = clipShape(shape, r);
      expect(parts.map(shapeArea)).toEqual([12, 12]);
      for (const part of parts) expect(part).toHaveLength(4);
    }
  });

  it('holds just the spots that are in both, whatever the shape', () => {
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let n = 0; n < 150; n++) {
      const cx = random() * 14 - 2, cy = random() * 14 - 2, corners = 5 + Math.floor(random() * 12);
      const star = Array.from({ length: corners }, (_, i) => {
        const a = (i / corners) * 2 * Math.PI, d = 1 + random() * 14;
        return { x: cx + d * Math.cos(a), y: cy + d * Math.sin(a) };
      });
      const parts = clipShape(star, r);
      for (let k = 0; k < 40; k++) {
        const x = random() * 16 - 3, y = random() * 16 - 3;
        const inside = x > 0 && x < 10 && y > 0 && y < 10 && insideShape(star, x, y);
        expect(parts.filter((part) => insideShape(part, x, y))).toHaveLength(inside ? 1 : 0);
      }
    }
  });
});

describe('regions from other maps', () => {
  const sources = {
    world: grid(1000, [box(1, 'North', 0, 0, 50, 200), box(2, 'Realm', 0, 0, 200, 200), box(3, 'Far', 100, 100, 150, 150), box(4, 'Hidden', 45, 45, 55, 55, { visible: false })]),
    kingdom: grid(100, []),
    town: grid(10, [box(5, 'Docks', 0, 0, 100, 200)], false),
  };
  const { ghosts, rect } = open('kingdom', sources);

  it("an ancestor's region is placed on the open map, its name in the part that shows", () => {
    const north = byName(ghosts, 'North');
    expect(north.clipTo).toEqual(rect);
    expect(north.covers).toBe(false);
    expect(Math.max(...north.copies[0].paths[0].map((p) => p.x))).toBeCloseTo(100); // world px 50
    expect(north.copies[0].label.x).toBeCloseTo(50);
    expect(north.copies[0].label.y).toBeCloseTo(100);
  });

  it("a child's region lies inside its footprint, whether or not its layer shows there", () => {
    const docks = byName(ghosts, 'Docks');
    expect(docks.clipTo.x1).toBeCloseTo(60); // its own map's area
    expect(docks.copies[0].paths[0].map((p) => p.x).sort((a, b) => a - b)[0]).toBeCloseTo(40);
    expect(docks.copies[0].label.x).toBeCloseTo(45);
  });

  it("leaves out regions elsewhere and those hidden by themselves, and doesn't draw one that covers the map", () => {
    expect(ghosts.map((g) => g.name).sort()).toEqual(['Docks', 'North', 'Realm']);
    expect(byName(ghosts, 'Realm').covers).toBe(true);
    expect(names(shownGhostRegions(ghosts, [], all)).sort()).toEqual(['town:Docks', 'world:North']);
  });

  it('one that covers the map is still listed, once per name', () => {
    expect(names(distinctRegions(ghosts, [], all)).sort()).toEqual(['town:Docks', 'world:North', 'world:Realm']);
    expect(names(distinctRegions(ghosts, ['REALM'], all)).sort()).toEqual(['town:Docks', 'world:North']);
  });

  it("Inspect finds a child map's region, unless its name is there already", () => {
    const at = (x: number, y: number, found: string[] = []) => withRegionsBelow(
      found.map((name) => ({ name, mapName: 'kingdom', id: 1, inherited: false })), ghosts, sources.kingdom.map, x, y,
    ).map((r) => `${r.mapName}:${r.name}`);
    expect(at(45, 50)).toEqual(['town:Docks']);
    expect(at(55, 50)).toEqual([]);
    expect(at(45, 50, ['docks'])).toEqual(['kingdom:docks']);
  });

  it('is measured, and named, by the part that shows', () => {
    // North reaches past the open map: 100 by 200 px of it show
    const north = byName(ghosts, 'North').copies[0];
    expect([north.shows.x1 - north.shows.x0, north.shows.y1 - north.shows.y0].map(Math.round)).toEqual([100, 200]);
    // A child's region past its map's edge: only the part on that map counts
    const past = open('kingdom', { ...sources, town: grid(10, [box(5, 'Docks', -300, 0, 100, 200)]) }).ghosts.find((g) => g.name === 'Docks')!;
    expect(past.copies[0].shows.x1 - past.copies[0].shows.x0).toBeCloseTo(10);
    expect(past.copies[0].label.x).toBeCloseTo(45);
  });

  it('follows the groups', () => {
    expect(names(shownGhostRegions(ghosts, [], { above: false, below: true }))).toEqual(['town:Docks']);
    expect(names(shownGhostRegions(ghosts, [], { above: true, below: false }))).toEqual(['world:North']);
  });

  it("a region the open map draws under the same name isn't drawn again", () => {
    expect(names(shownGhostRegions(ghosts, ['north '], all))).toEqual(['town:Docks']);
  });

  it('of two maps above with one name, the nearer is drawn', () => {
    const both = open('town', { world: grid(1000, [box(1, 'Bowl', 0, 0, 50, 200)]), kingdom: grid(100, [box(2, 'bowl', 0, 0, 51, 200)]), town: grid(10, []) });
    expect(names(both.ghosts).sort()).toEqual(['kingdom:bowl', 'world:Bowl']);
    expect(names(shownGhostRegions(both.ghosts, [], all))).toEqual(['kingdom:bowl']);
  });

  it('unnamed regions are drawn, each on its own', () => {
    const g = open('kingdom', { ...sources, world: grid(1000, [box(1, '', 0, 0, 50, 200), box(2, ' ', 45, 0, 200, 200)]) }).ghosts;
    expect(shownGhostRegions(g, [''], { above: true, below: false })).toHaveLength(2);
  });

  it('in a world that wraps, a region reaching past the edge shows on the turn that meets the map', () => {
    // A region drawn one turn (200 world px, 2000 here) to the west
    const west: RelatedMap[] = open('kingdom', { ...sources, world: grid(1000, [box(1, 'Isles', -160, 0, -150, 200)]) }).related.filter((m) => m.depth < 0);
    expect(ghostRegions(west, rect)).toEqual([]);
    const [isles] = ghostRegions(west, rect, 2000);
    expect(isles.copies).toHaveLength(1);
    expect(Math.min(...isles.copies[0].paths[0].map((p) => p.x))).toBeCloseTo(0);
  });
});
