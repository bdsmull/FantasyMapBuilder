import { describe, expect, it } from 'vitest';
import { childNodeAt, finerScale, viewCentre, withParentTerrain } from '../utils/newMapPlacement';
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
    expect(childNodeAt('vault', child, 2, 'town', parent, 50, undefined, { z: -1, zLabel: 'Vault' })).toMatchObject({ z: -1, zLabel: 'Vault' });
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

  it("starts with its parent's terrain when it's blank", () => {
    const tileset = { firstgid: 1, name: 'T', tilewidth: 10, tileheight: 10, tilecount: 2, columns: 2, image: '', imagewidth: 0, imageheight: 0,
      tiles: [{ id: 0, type: 'Grass', properties: [] }, { id: 1, type: 'Water', properties: [] }] };
    const ground = (w: number, h: number, data: number[]) => ({ type: 'tilelayer' as const, id: 1, name: 'Ground', visible: true, opacity: 1, offsetx: 0, offsety: 0, width: w, height: h, data });
    // Parent: 4 × 4 cells of 50 m, water in the right half
    const parent = { ...square(4, 4), tilesets: [tileset], layers: [ground(4, 4, [1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2])] } as TmjMap;
    // Child: 20 × 20 cells of 5 m (100 m square), centred where the halves meet
    const child = { ...square(20, 20), tilesets: [tileset], layers: [ground(20, 20, new Array(400).fill(0))] } as TmjMap;
    const node = childNodeAt('c', child, 5, 'p', parent, 50, { x: 20, y: 20 });
    const filled = withParentTerrain(child, 5, node, parent, 50);
    const data = (filled.layers[0] as { data: number[] }).data;
    expect(data.slice(0, 20)).toEqual([...new Array(10).fill(1), ...new Array(10).fill(2)]);
    expect(data.every((g) => g > 0)).toBe(true);
    expect(withParentTerrain(child, 5, { ...node, z: -1 }, parent, 50)).toBe(child); // not underground
    expect(withParentTerrain(filled, 5, node, parent, 50)).toBe(filled); // not blank: left alone
    expect(withParentTerrain(child, undefined, node, parent, 50)).toBe(child);
  });
});
