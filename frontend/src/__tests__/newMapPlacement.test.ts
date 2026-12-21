import { describe, expect, it } from 'vitest';
import { childNodeAt, finerScale, viewCentre } from '../utils/newMapPlacement';
import { childRect } from '../utils/worldSetUtils';
import type { TmjMap } from '../types/tmj';

const square = (width: number, height: number, tile = 10): TmjMap => ({
  orientation: 'orthogonal', width, height, tilewidth: tile, tileheight: tile, nextlayerid: 1, nextobjectid: 1, tilesets: [], layers: [],
});

describe('placing a new map as it is made', () => {
  it('starts a step finer than its parent', () => {
    expect(finerScale('city')).toBe('town');
    expect(finerScale('battle')).toBe('room');
    expect(finerScale('room')).toBeNull();
    expect(finerScale(undefined)).toBeNull();
  });

  it('the middle of the view, in map pixels', () => {
    expect(viewCentre(2, { x: -100, y: 40 }, { width: 800, height: 600 })).toEqual({ x: 250, y: 130 });
  });

  it('is centred where asked, else in the middle of its parent', () => {
    const parent = square(40, 30), child = square(20, 20);
    const at = childNodeAt('house', child, 2, 'town', parent, 50, { x: 125, y: 83 });
    expect(at).toMatchObject({ mapName: 'house', parentMapName: 'town', z: 0, zLabel: null });
    const r = childRect(20, 20, 2, 50, at.parentAnchor!, at.parentOffset);
    expect(r.left + r.width / 2).toBeCloseTo(12.5, 9);
    expect(r.top + r.height / 2).toBeCloseTo(8.3, 9);
    const middle = childNodeAt('house', child, 2, 'town', parent, 50);
    const m = childRect(20, 20, 2, 50, middle.parentAnchor!, middle.parentOffset);
    expect([m.left + m.width / 2, m.top + m.height / 2]).toEqual([20, 15]);
  });

  it('stays on its parent, and without cell sizes is anchored at the cell', () => {
    const parent = square(40, 30), child = square(20, 20);
    expect(childNodeAt('x', child, 2, 'town', parent, 50, { x: -500, y: 9000 }).parentAnchor).toEqual({ col: 0, row: 29 });
    const plain = childNodeAt('x', child, undefined, 'town', parent, 50, { x: 125, y: 83 });
    expect(plain.parentAnchor).toEqual({ col: 12, row: 8 });
    expect(plain.parentOffset).toBeUndefined();
  });
});
