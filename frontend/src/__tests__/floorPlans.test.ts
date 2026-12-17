import { describe, it, expect } from 'vitest';
import { blankLevelFrom, describeMapName, levelMapName, levelTitle, nextLevelZ, parseLevelMapName } from '../utils/floorPlans';
import type { TmjMap } from '../types/tmj';

/** A square map from rows of '#' (a tile) and '.' (none). */
function grid(rows: string[]): TmjMap {
  const width = rows[0].length, height = rows.length;
  return {
    orientation: 'orthogonal', width, height, tilewidth: 32, tileheight: 32, nextlayerid: 3, nextobjectid: 5, tilesets: [],
    properties: [{ name: 'heights', type: 'file', value: '../heights/x.tif' }, { name: 'note', type: 'string', value: 'kept' }],
    layers: [
      { type: 'tilelayer', id: 1, name: 'Floor', width, height, visible: true, opacity: 1, offsetx: 0, offsety: 0,
        data: rows.join('').split('').map((ch) => (ch === '#' ? 1 : 0)) },
      { type: 'tilelayer', id: 2, name: 'Walls', width, height, visible: false, opacity: 1, offsetx: 0, offsety: 0,
        data: new Array(width * height).fill(0) },
      { type: 'objectgroup', id: 3, name: 'Props', visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#fff',
        objects: [{ id: 4, name: '', type: 'door', x: 0, y: 0, width: 0, height: 0, visible: true, point: true }] },
    ],
  } as TmjMap;
}

describe('floor plan levels', () => {
  it('level map names', () => {
    expect(levelMapName('House A', 0)).toBe('House A@0');
    expect(parseLevelMapName('House A@-1')).toEqual({ plan: 'House A', z: -1 });
    expect(parseLevelMapName('nauram-town')).toBeNull();
    expect(parseLevelMapName('x@y')).toBeNull();
    expect(parseLevelMapName(null)).toBeNull();
  });

  it('titles', () => {
    expect(levelTitle({ z: 0, label: 'Ground' })).toBe('Level 0 (Ground)');
    expect(levelTitle({ z: -2 })).toBe('Level −2');
    const plans = [{ name: 'House A', levels: [{ z: 0, label: 'Ground' }] }];
    expect(describeMapName('House A@0', plans)).toBe('House A · Level 0 (Ground)');
    expect(describeMapName('House A@1', plans)).toBe('House A · Level 1');
    expect(describeMapName('town', plans)).toBe('town');
  });

  it('a new level goes above the top or below the bottom', () => {
    const plan = { name: 'p', levels: [{ z: -1 }, { z: 0 }, { z: 2 }] };
    expect(nextLevelZ(plan, 'above')).toBe(3);
    expect(nextLevelZ(plan, 'below')).toBe(-2);
    expect(nextLevelZ({ name: 'p', levels: [] }, 'above')).toBe(0);
  });

  it('a blank level keeps the layers, size and tilesets, without tiles, objects or heights', () => {
    const from = grid(['##', '#.']);
    const blank = blankLevelFrom(from);
    expect(blank.layers.map((l) => l.name)).toEqual(['Floor', 'Walls', 'Props']);
    expect(blank.layers.every((l) => (l.type === 'tilelayer' ? l.data.every((g) => g === 0) : l.objects.length === 0))).toBe(true);
    expect(blank.width).toBe(2);
    expect(blank.properties).toEqual([{ name: 'note', type: 'string', value: 'kept' }]);
    expect(from.layers[0].type === 'tilelayer' && from.layers[0].data[0]).toBe(1); // unchanged
  });
});
