import { describe, it, expect, beforeEach } from 'vitest';
import { useMapStore } from '../store/mapStore';
import type { TmjMap, TmjObject } from '../types/tmj';

/**
 * The panels' fields apply as you type (commit="live" in ValueField). Each visit to a field
 * passes one merge key, so the store records it as one undo step, however much is typed.
 */
const map = (): TmjMap => ({
  orientation: 'orthogonal', width: 20, height: 20, tilewidth: 16, tileheight: 16, nextlayerid: 2, nextobjectid: 100, tilesets: [],
  layers: [{ type: 'objectgroup', id: 1, name: 'Objects', visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#fff', objects: [] }],
});
const s = () => useMapStore.getState();
const square = [{ x: 0, y: 0 }, { x: 64, y: 0 }, { x: 64, y: 64 }, { x: 0, y: 64 }];
const objectName = (id: number) => s().mapData!.layers.flatMap((l) => (l.type === 'objectgroup' ? l.objects : [])).find((o: TmjObject) => o.id === id)?.name;

describe('live field edits are one undo step per visit', () => {
  beforeEach(() => { s().loadMap(map(), 'm', 'ws'); s().setActiveLayer(0); });

  const kinds: Array<[string, () => number, (id: number, name: string, merge?: string) => void]> = [
    ['region', () => s().addRegion(square, 'Andra')!, (id, n, m) => s().updateRegion(id, { name: n }, m)],
    ['point', () => { s().addObject(0, { id: 50, name: 'Well', type: '', x: 5, y: 5, width: 0, height: 0, visible: true, point: true }); return 50; },
      (id, n, m) => s().updatePoint(id, { name: n }, m)],
    ['water body', () => s().addWaterBody(10, 10, 500)!, (id, n, m) => s().updateWaterBody(id, { name: n }, m)],
    ['spot height', () => s().addSpotHeight(10, 10, 500, 4)!, (id, n, m) => s().updateSpotHeight(id, { name: n }, m)],
    ['contour', () => s().addContour(square, true, 500, 4)!, (id, n, m) => s().updateContour(id, { name: n }, m)],
    ['ceiling', () => s().addCeiling(square, 300)!, (id, n, m) => s().updateCeiling(id, { name: n }, m)],
    ['shape', () => s().addShape(square, { name: '', type: 'house' })!, (id, n, m) => s().updateShape(id, { name: n }, m)],
  ];

  it.each(kinds)('a %s', (_kind, add, rename) => {
    const id = add();
    const before = objectName(id);
    const steps = s().past.length;
    for (const n of ['L', 'Lo', 'Lower ford']) rename(id, n, 'visit-1');
    expect(s().past.length).toBe(steps + 1);
    rename(id, 'Upper ford', 'visit-2'); // a new visit: a new step
    expect(s().past.length).toBe(steps + 2);
    s().undo();
    expect(objectName(id)).toBe('Lower ford');
    s().undo();
    expect(objectName(id)).toBe(before);
    rename(id, 'Ford'); // no key: always its own step
    rename(id, 'Fords');
    expect(s().past.length).toBe(steps + 2);
  });
});
