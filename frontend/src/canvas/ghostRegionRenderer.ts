/**
 * Draws the regions of the maps above and below (#82): as the open map's own regions, in the
 * color of their name, but fainter, dashed and named in italics, so it's clear they belong to
 * another map.
 */
import { regionHue } from '../utils/regions';
import type { GhostRegion } from '../utils/crossScaleRegions';
import type { ViewState } from './canvasUtils';

/** A region smaller than this on screen (its longer side) is left out: it would be a speck. */
const _MIN_PX = 12;
const _FONT = "italic 500 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

export function drawGhostRegions(ctx: CanvasRenderingContext2D, ghosts: GhostRegion[], view: ViewState): void {
  if (!ghosts.length) return;
  const { zoom, pan } = view;
  const labels: { text: string; x: number; y: number; hue: number }[] = [];
  ctx.save();
  ctx.translate(pan.x, pan.y);
  ctx.lineJoin = 'round';
  ctx.font = _FONT;
  for (const g of ghosts) {
    const hue = regionHue(g.name);
    ctx.save();
    if (g.clipTo) {
      const r = g.clipTo;
      ctx.beginPath();
      ctx.rect(r.x0 * zoom, r.y0 * zoom, (r.x1 - r.x0) * zoom, (r.y1 - r.y0) * zoom);
      ctx.clip();
    }
    for (const { points, label } of g.copies) {
      const xs = points.map((p) => p.x * zoom), ys = points.map((p) => p.y * zoom);
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      if (Math.max(w, h) < _MIN_PX) continue;
      ctx.beginPath();
      points.forEach((_, i) => (i === 0 ? ctx.moveTo(xs[i], ys[i]) : ctx.lineTo(xs[i], ys[i])));
      ctx.closePath();
      ctx.fillStyle = `hsla(${hue}, 65%, 55%, 0.06)`;
      ctx.fill();
      ctx.setLineDash([]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.stroke();
      ctx.setLineDash([8, 5]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = `hsla(${hue}, 65%, 60%, 0.95)`;
      ctx.stroke();
      // The name, where it fits
      if (g.name && ctx.measureText(g.name).width <= w) labels.push({ text: g.name, x: label.x * zoom, y: label.y * zoom, hue });
    }
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  for (const l of labels) {
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.strokeText(l.text, l.x, l.y);
    ctx.fillStyle = `hsl(${l.hue}, 60%, 82%)`;
    ctx.fillText(l.text, l.x, l.y);
  }
  ctx.restore();
}
