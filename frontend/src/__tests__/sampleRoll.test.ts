import { describe, it, expect } from 'vitest';
import { chooseLocations, unusedLocations } from '../utils/locationChoice';
import { readLocations } from '../utils/locations';
import { drawIfLocation, renderTileMap } from '../canvas/tileRenderer';
import { renderHexMap } from '../canvas/hexRenderer';
import { BUILTIN_LOCATION_KINDS } from '../data/locationKinds';
import { useViewStore } from '../store/viewStore';
import type { TmjMap, TmjObject } from '../types/tmj';

const obj = (o: Partial<TmjObject>): TmjObject => ({ id: 1, name: '', type: '', x: 0, y: 0, width: 0, height: 0, visible: true, ...o });
const group = (g: string) => [{ name: 'group', type: 'string' as const, value: g }];
const map: TmjMap = {
  orientation: 'orthogonal', width: 10, height: 10, tilewidth: 16, tileheight: 16, nextlayerid: 2, nextobjectid: 20, tilesets: [],
  layers: [{
    type: 'objectgroup', id: 1, name: 'Props', visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#fff',
    objects: [
      obj({ id: 1, type: 'door', point: true }),
      obj({ id: 2, type: 'chest', point: true, properties: group('Loot') }),
      obj({ id: 3, type: 'chest', point: true, properties: group('Loot') }),
      obj({ id: 4, type: 'chest', point: true, properties: group('Loot') }),
      obj({ id: 5, name: 'Well', point: true }),
    ],
  }],
};

describe('sample roll', () => {
  it("the unused locations are the ones the chooser doesn't pick", () => {
    for (const seed of ['1', '2', 'x']) {
      const used = chooseLocations(map, 'inn', seed);
      const unused = unusedLocations(map, 'inn', seed);
      expect([...used, ...unused].sort()).toEqual(readLocations(map, false).map((l) => l.id).sort());
      expect(used.filter((id) => unused.has(id))).toEqual([]);
      expect(unused.size).toBe(2); // two of the three chests
      expect(unused.has(1) || unused.has(5)).toBe(false); // always used
    }
  });

  it('an unused location is drawn faded, the rest as before', () => {
    const alphas: number[] = [];
    let alpha = 1;
    const saved: number[] = [];
    const ctx = new Proxy({}, {
      get: (_t, k) => (k === 'globalAlpha' ? alpha
        : k === 'save' ? () => saved.push(alpha)
        : k === 'restore' ? () => { alpha = saved.pop() ?? 1; }
        : k === 'arc' || k === 'fillText' ? () => alphas.push(alpha) : () => {}),
      set: (_t, k, v) => { if (k === 'globalAlpha') alpha = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    drawIfLocation(ctx, map.layers[0].type === 'objectgroup' ? map.layers[0].objects[1] : obj({}), BUILTIN_LOCATION_KINDS, {}, 1, true);
    expect(Math.max(...alphas)).toBeCloseTo(0.2);
    alphas.length = 0;
    drawIfLocation(ctx, map.layers[0].type === 'objectgroup' ? map.layers[0].objects[1] : obj({}), BUILTIN_LOCATION_KINDS, {}, 1);
    expect(Math.max(...alphas)).toBe(1);
  });

  it.each([['square', renderTileMap, map], ['hex', renderHexMap, { ...map, orientation: 'hexagonal' as const, staggeraxis: 'x' as const, staggerindex: 'odd' as const, hexsidelength: 8 }]] as const)(
    'outlines are dashed by the chance the list shows, %s', (_n, render, base) => {
      // One location drawn on a map with these group rules: is its marker dashed?
      const dashed = (chance: number, rules: object) => {
        const props = [...group('G'), { name: 'chance', type: 'float' as const, value: chance }];
        const m = {
          ...base, properties: [{ name: 'locationGroups', type: 'string' as const, value: JSON.stringify(rules) }],
          layers: [{ ...map.layers[0], objects: [obj({ id: 1, type: 'chest', point: true, properties: props })] }],
        } as TmjMap;
        const dashes: number[][] = [];
        const ctx = new Proxy({}, {
          get: (_t, k) => (k === 'globalAlpha' ? 1 : k === 'canvas' ? { width: 100, height: 100 } : k === 'setLineDash' ? (d: number[]) => dashes.push(d)
            : k === 'measureText' ? () => ({ width: 1 }) : () => {}),
          set: () => true,
        }) as unknown as CanvasRenderingContext2D;
        render(ctx, m, { view: { zoom: 1, pan: { x: 0, y: 0 } }, showGrid: false, onImageLoad: () => undefined });
        expect(dashes.length).toBeGreaterThan(0);
        return dashes.some((d) => d.length > 0);
      };
      expect(dashed(1, { G: { together: 0.5 } })).toBe(true); // 100% itself, in a 50% group
      expect(dashed(0.2, { G: { together: 1 } })).toBe(false); // 20% itself, in a group always used
      expect(dashed(0, { G: { together: 1 } })).toBe(true); // switched off
      expect(dashed(0.2, {})).toBe(true); // the group uses some: its own chance
      expect(dashed(1, {})).toBe(false);
    });

  it('the roll starts off; Roll again steps through the seed; turning it on or a new seed starts over', () => {
    const v = () => useViewStore.getState();
    expect(v().sampleRoll.on).toBe(false);
    v().setSampleRoll({ on: true, seed: 'tavern' });
    expect(v().sampleRoll).toEqual({ on: true, seed: 'tavern', roll: 1 });
    v().setSampleRoll({ roll: 2 });
    v().setSampleRoll({ roll: 3 });
    expect(v().sampleRoll.roll).toBe(3);
    v().setSampleRoll({ on: false });
    expect(v().sampleRoll).toEqual({ on: false, seed: 'tavern', roll: 3 });
    v().setSampleRoll({ on: true });
    expect(v().sampleRoll.roll).toBe(1); // the same sequence again
    v().setSampleRoll({ roll: 4 });
    v().setSampleRoll({ seed: 'inn' });
    expect(v().sampleRoll.roll).toBe(1);
    v().setSampleRoll({ roll: 0 });
    expect(v().sampleRoll.roll).toBe(1);
  });

  it("roll n is the roller's nth roll of the map", () => {
    const rolls = [1, 2, 3, 4].map((n) => [...unusedLocations(map, 'inn', 'tavern', n)].join());
    expect(new Set(rolls).size).toBeGreaterThan(1);
    expect(rolls[0]).toBe([...unusedLocations(map, 'inn', 'tavern')].join());
  });
});
