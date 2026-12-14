/**
 * Objects drawn by their shape: Tiled saves polygons (and polylines) with zero width and
 * height, so "zero size" alone must not make an object a point.
 */
import { describe, it, expect } from 'vitest';
import { isPointObject } from '../canvas/canvasUtils';
import { renderTileMap } from '../canvas/tileRenderer';
import { renderHexMap } from '../canvas/hexRenderer';
import type { TmjMap, TmjObject } from '../types/tmj';

const obj = (o: Partial<TmjObject>): TmjObject => ({ id: 1, name: 'Near west field', type: 'field', x: 40, y: 40, width: 0, height: 0, visible: true, ...o });
const polygon = obj({ polygon: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 20 }, { x: 0, y: 20 }] });

/** A canvas context that records the calls made to it, with their arguments. */
function recorder(textWidth = 5) {
  const calls: Array<[string, unknown[]]> = [];
  const ctx = new Proxy({ canvas: { width: 400, height: 300 } } as Record<string, unknown>, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      if (k === 'measureText') return () => ({ width: textWidth });
      return (...a: unknown[]) => { calls.push([k, a]); };
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const withObjects = (map: Omit<TmjMap, 'layers'>, objects: TmjObject[]): TmjMap => ({
  ...map,
  layers: [{ type: 'objectgroup', id: 1, name: 'Fields', visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#fff', objects }],
} as TmjMap);
const square: Omit<TmjMap, 'layers'> = { orientation: 'orthogonal', width: 10, height: 10, tilewidth: 16, tileheight: 16, nextlayerid: 2, nextobjectid: 2, tilesets: [] };
const hex: Omit<TmjMap, 'layers'> = { ...square, orientation: 'hexagonal', hexsidelength: 10, staggeraxis: 'x', staggerindex: 'odd', tilewidth: 20, tileheight: 17 };

describe('objects drawn by their shape', () => {
  it('a zero-size polygon or polyline is not a point; a zero-size object without a shape is', () => {
    expect(isPointObject(polygon)).toBe(false);
    expect(isPointObject(obj({ polyline: [{ x: 0, y: 0 }, { x: 5, y: 5 }] }))).toBe(false);
    expect(isPointObject(obj({}))).toBe(true); // older files leave out "point"
    expect(isPointObject(obj({ point: true }))).toBe(true);
    expect(isPointObject(obj({ width: 10, height: 10 }))).toBe(false); // a rectangle
  });

  it.each([['square', square, renderTileMap], ['hex', hex, renderHexMap]] as const)('%s maps draw a polygon as its outline, not as a point marker', (_n, map, render) => {
    const r = recorder();
    render(r.ctx, withObjects(map, [polygon]), { view: { zoom: 1, pan: { x: 0, y: 0 } }, showGrid: false, onImageLoad: () => undefined });
    expect(r.calls.filter(([k]) => k === 'arc')).toEqual([]);
    expect(r.calls.filter(([k]) => k === 'fillText').map(([, a]) => a)).toEqual([['Near west field', 55, 50]]); // its name, not an initial
    const path = r.calls.filter(([k]) => k === 'moveTo' || k === 'lineTo').map(([, a]) => a);
    expect(path).toEqual([[40, 40], [70, 40], [70, 60], [40, 60]]);
    expect(r.calls.some(([k]) => k === 'closePath')).toBe(true);
  });

  it.each([['square', square, renderTileMap], ['hex', hex, renderHexMap]] as const)('%s maps still draw points as markers with their initial', (_n, map, render) => {
    const r = recorder();
    render(r.ctx, withObjects(map, [obj({ point: true, name: 'Inn' })]), { view: { zoom: 1, pan: { x: 0, y: 0 } }, showGrid: false, onImageLoad: () => undefined });
    expect(r.calls.filter(([k]) => k === 'arc')).toHaveLength(1);
    expect(r.calls.find(([k]) => k === 'fillText')?.[1][0]).toBe('I');
  });

  it('hex maps draw rectangles too (they used to draw only points)', () => {
    const r = recorder();
    renderHexMap(r.ctx, withObjects(hex, [obj({ width: 30, height: 20 })]), { view: { zoom: 1, pan: { x: 0, y: 0 } }, showGrid: false, onImageLoad: () => undefined });
    expect(r.calls.filter(([k]) => k === 'strokeRect').map(([, a]) => a)).toEqual([[40, 40, 30, 20]]);
  });

  const names = (r: ReturnType<typeof recorder>) => r.calls.filter(([k]) => k === 'fillText').map(([, a]) => a[0]);
  const draw = (r: ReturnType<typeof recorder>, objects: TmjObject[], zoom = 1) =>
    renderTileMap(r.ctx, withObjects(square, objects), { view: { zoom, pan: { x: 0, y: 0 } }, showGrid: false, onImageLoad: () => undefined });

  it("draws an area's name only when it fits inside the shape at this zoom", () => {
    // The polygon is 30 × 20 map pixels; a name 40 px wide needs 48 with the margins
    let r = recorder(40);
    draw(r, [polygon], 1);
    expect(names(r)).toEqual([]);
    r = recorder(40);
    draw(r, [polygon], 2);
    expect(names(r)).toEqual(['Near west field']);
  });

  it('leaves out names of shapes too short on screen, unnamed shapes, and hidden ones', () => {
    const flat = obj({ polygon: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 10 }, { x: 0, y: 10 }] }); // 10 px tall
    const r = recorder();
    draw(r, [flat, obj({ ...polygon, name: '  ' }), obj({ ...polygon, visible: false })]);
    expect(names(r)).toEqual([]);
  });

  it('names rectangles and ellipses at their centres, in place of the old initial', () => {
    const r = recorder();
    draw(r, [obj({ name: 'Market', width: 40, height: 30 }), obj({ name: 'Round tower', ellipse: true, width: 40, height: 40, x: 100 })]);
    expect(r.calls.filter(([k]) => k === 'fillText').map(([, a]) => a)).toEqual([['Market', 60, 55], ['Round tower', 120, 60]]);
  });

  it("a tile object's initial sits on its square at any zoom", () => {
    const r = recorder();
    draw(r, [obj({ name: 'Statue', gid: 1, x: 10, y: 10 })], 4);
    const square = r.calls.filter(([k]) => k === 'fillRect').slice(-1)[0]?.[1] as number[]; // after the background
    const initial = r.calls.filter(([k]) => k === 'fillText').map(([, a]) => a as [string, number, number])[1];
    expect(initial[0]).toBe('S');
    expect(initial[1]).toBeGreaterThanOrEqual(square[0]);
    expect(initial[1]).toBeLessThanOrEqual(square[0] + square[2]);
  });
});
