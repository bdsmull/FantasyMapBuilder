/**
 * Draws copies of floor plans (#86): the plan's outline, tinted by its type. Drawn above the
 * ground and roads and below every layer's points and labels; names are drawn with the other
 * shapes' (tileRenderer.ts). A copy whose plan isn't in the library is dashed.
 */
import type { TmjMap, TmjObject } from '../types/tmj';
import { isObjectLayer } from '../types/tmj';
import type { FloorPlan } from '../types/floorPlan';
import { copyRings, planOf } from '../utils/planCopies';
import { clipOut, hexToRgba, objectColor } from './canvasUtils';
import type { HiddenShapes } from './tileRenderer';

/** Draws one copy; `ctx` is moved by the pan, map pixels scale by `zoom`. */
export function drawCopy(ctx: CanvasRenderingContext2D, o: TmjObject, plan: FloorPlan | undefined, ppm: number | null, zoom: number): void {
  const color = objectColor(o.type);
  ctx.beginPath();
  for (const ring of copyRings(o, plan, ppm)) {
    ring.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * zoom, p.y * zoom) : ctx.lineTo(p.x * zoom, p.y * zoom)));
    ctx.closePath();
  }
  ctx.fillStyle = hexToRgba(color, 0.4);
  ctx.fill('evenodd'); // courtyards stay open
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash(plan ? [] : [5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Draws the map's shown copies, bottom layer first, except inside `hidden` areas (by object ID). */
export function drawCopies(ctx: CanvasRenderingContext2D, map: TmjMap, plans: FloorPlan[], ppm: number | null, zoom: number, hidden?: HiddenShapes): void {
  const byName = new Map(plans.map((p) => [p.name, p]));
  ctx.save();
  for (const layer of map.layers) {
    if (!isObjectLayer(layer) || !layer.visible) continue;
    ctx.globalAlpha = layer.opacity;
    for (const o of layer.objects) {
      const name = o.visible === false ? null : planOf(o);
      if (name === null) continue;
      const areas = hidden?.get(o.id);
      if (areas) { ctx.save(); clipOut(ctx, areas, zoom); }
      drawCopy(ctx, o, byName.get(name), ppm, zoom);
      if (areas) ctx.restore();
    }
  }
  ctx.restore();
}
