import { describe, it, expect } from 'vitest';
import type { TmjMap } from '../types/tmj';
import { hexLayout, hexPolygon, hexTopLeft } from '../canvas/hexGeometry';
import { renderHeadroomOverlay } from '../canvas/headroomOverlay';
import { renderHexMap } from '../canvas/hexRenderer';
import { renderTileMap } from '../canvas/tileRenderer';

/** A drawing context that notes the screen positions of the corners it's given, through save, restore and translate. */
function recorder() {
  let at = { x: 0, y: 0 };
  const saved: { x: number; y: number }[] = [], corners: [number, number][] = [];
  const own: Record<string, unknown> = {
    canvas: { width: 800, height: 600 },
    save: () => { saved.push(at); }, restore: () => { at = saved.pop()!; },
    translate: (x: number, y: number) => { at = { x: at.x + x, y: at.y + y }; },
    moveTo: (x: number, y: number) => { corners.push([at.x + x, at.y + y]); },
    rect: (x: number, y: number) => { corners.push([at.x + x, at.y + y]); },
  };
  const ctx = new Proxy(own, { get: (t, k) => (k in t ? t[k as string] : () => undefined), set: () => true });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, corners };
}

const map = (orientation: 'orthogonal' | 'hexagonal') => ({
  type: 'map', orientation, width: 4, height: 3, tilewidth: 32, tileheight: 32, hexsidelength: 16, staggeraxis: 'x', staggerindex: 'odd',
  tilesets: [], layers: [{ id: 1, name: 'Ground', type: 'tilelayer', visible: true, opacity: 1, x: 0, y: 0, width: 4, height: 3, data: Array(12).fill(0) }],
}) as unknown as TmjMap;

// Only column 2, row 1 has a lower ceiling than the rest
const grid = Float64Array.from({ length: 12 }, (_, i) => (i === 6 ? 200 : 270));

describe('the headroom overlay', () => {
  for (const orientation of ['orthogonal', 'hexagonal'] as const) {
    it(`stays on its cells as the map is panned and zoomed (${orientation})`, () => {
      const m = map(orientation);
      for (const [zoom, pan] of [[1, { x: 0, y: 0 }], [1, { x: 70, y: -45 }], [2.5, { x: -130, y: 220 }]] as const) {
        const { ctx, corners } = recorder();
        let drawn: [number, number][] = [];
        const options = {
          view: { zoom, pan }, showGrid: false, onImageLoad: () => undefined,
          afterTileLayers: (c: CanvasRenderingContext2D) => { const before = corners.length; renderHeadroomOverlay(c, m, grid, 270, zoom); drawn = corners.slice(before); },
        };
        if (orientation === 'hexagonal') renderHexMap(ctx, m, options); else renderTileMap(ctx, m, options);
        const layout = hexLayout(m), corner = hexPolygon(layout)[0], topLeft = hexTopLeft(layout, 2, 1);
        const want = orientation === 'hexagonal' ? [topLeft.x + corner.x, topLeft.y + corner.y] : [64, 32];
        expect(drawn).toHaveLength(1);
        expect(drawn[0][0]).toBeCloseTo(want[0] * zoom + pan.x);
        expect(drawn[0][1]).toBeCloseTo(want[1] * zoom + pan.y);
      }
    });
  }
});
