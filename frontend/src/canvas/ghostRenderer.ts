/**
 * Draws what the maps above and below have on the open map (#6, #82): as the open map's own roads,
 * rivers, shapes and regions, but fainter, with names in italics, so it's clear they belong to
 * another map.
 */
import { classForType } from '../data/lineClasses';
import type { LineClass } from '../data/lineClasses';
import { inRect } from '../utils/crossScale';
import type { Ghost, Rect, ShownGhost } from '../utils/crossScale';
import type { GhostLine } from '../utils/crossScaleLines';
import type { GhostRegion } from '../utils/crossScaleRegions';
import type { GhostShape } from '../utils/crossScaleShapes';
import type { Pt } from '../utils/lines';
import { planOf } from '../utils/planCopies';
import { regionHue } from '../utils/regions';
import { clipIn, clipOut, hexToRgba, objectColor, tracePath } from './canvasUtils';
import type { ViewState } from './canvasUtils';
import { drawLine } from './lineRenderer';
import { NAME_FONT, drawFittedName } from './tileRenderer';

const _GHOST_ALPHA = 0.55;
/** Areas smaller than this on screen (their longer side) are left out: hundreds would be specks. */
const _MIN_SHAPE_PX = 3;
const _MIN_REGION_PX = 12;
const _REGION_FONT = "italic 500 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

const _longSide = (r: Rect) => Math.max(r.x1 - r.x0, r.y1 - r.y0);

function _traceRings(ctx: CanvasRenderingContext2D, rings: Pt[][], zoom: number): void {
  ctx.beginPath();
  for (const ring of rings) { tracePath(ctx, ring, zoom); ctx.closePath(); }
}

/** How close to an area's edge is on it, as a part of its longer side. */
const _ON_EDGE = 1e-5;

/** Whether `b` lies in `r` without touching its edge. */
function _wellInside(b: Rect, r: Rect): boolean {
  const eps = _longSide(r) * _ON_EDGE;
  return b.x0 > r.x0 + eps && b.x1 < r.x1 - eps && b.y0 > r.y0 + eps && b.y1 < r.y1 - eps;
}

/** The outlines without the sides along the edge of `r`, where a copied shape was cut off. */
function _traceUncut(ctx: CanvasRenderingContext2D, rings: Pt[][], r: Rect, zoom: number): void {
  const eps = _longSide(r) * _ON_EDGE;
  const near = (a: number, b: number, at: number) => Math.abs(a - at) < eps && Math.abs(b - at) < eps;
  const cut = (p: Pt, q: Pt) => near(p.x, q.x, r.x0) || near(p.x, q.x, r.x1) || near(p.y, q.y, r.y0) || near(p.y, q.y, r.y1);
  ctx.beginPath();
  for (const ring of rings) {
    const n = ring.length, first = ring.findIndex((p, i) => cut(p, ring[(i + 1) % n]));
    if (first < 0) { tracePath(ctx, ring, zoom); ctx.closePath(); continue; }
    // Round from the end of a cut side, lifting the pen at each
    let line: Pt[] = [];
    for (let k = 1; k <= n; k++) {
      const p = ring[(first + k) % n];
      line.push(p);
      if (!cut(p, ring[(first + k + 1) % n])) continue;
      if (line.length > 1) tracePath(ctx, line, zoom);
      line = [];
    }
  }
}

/** `ctx` is moved by the view's pan. `ppm`: the open map's pixels per meter. */
export function drawGhostLines(ctx: CanvasRenderingContext2D, shown: ShownGhost<GhostLine>[], zoom: number, classes: LineClass[], ppm: number | null): void {
  for (const { ghost, exclude } of shown) {
    const cls = classForType(ghost.object.type, classes).cls;
    for (const { paths: [line] } of ghost.copies) {
      drawLine(ctx, { ...ghost.object, x: 0, y: 0, polyline: line }, zoom, cls, ppm, { exclude, clipTo: ghost.clipTo, alpha: _GHOST_ALPHA });
    }
  }
}

/** Drawn over the roads and under this map's own shapes. `ctx` is moved by the view's pan. */
export function drawGhostShapes(ctx: CanvasRenderingContext2D, shown: ShownGhost<GhostShape>[], view: ViewState): void {
  if (!shown.length) return;
  const { zoom, pan } = view;
  // What the canvas shows, in map pixels
  const seen = { x0: -pan.x / zoom, y0: -pan.y / zoom, x1: (ctx.canvas.width - pan.x) / zoom, y1: (ctx.canvas.height - pan.y) / zoom };
  const drawn = shown.flatMap(({ ghost, exclude }) => (ghost.covers ? [] : ghost.copies)
    .filter(({ shows: b }) => _longSide(b) * zoom >= _MIN_SHAPE_PX && b.x1 >= seen.x0 && b.x0 <= seen.x1 && b.y1 >= seen.y0 && b.y0 <= seen.y1)
    .map((copy) => ({ ghost, exclude, copy })));
  ctx.save();
  ctx.globalAlpha = _GHOST_ALPHA;
  ctx.lineWidth = 2;
  for (const { ghost, exclude, copy: { paths, bounds: b } } of drawn) {
    const color = objectColor(ghost.object.type), r = ghost.clipTo;
    const clipped = exclude.length > 0 || b.x0 < r.x0 || b.x1 > r.x1 || b.y0 < r.y0 || b.y1 > r.y1;
    if (clipped) {
      ctx.save();
      clipIn(ctx, r, zoom);
      clipOut(ctx, exclude, zoom);
    }
    _traceRings(ctx, paths, zoom);
    ctx.fillStyle = hexToRgba(color, planOf(ghost.object) === null ? 0.24 : 0.4);
    ctx.fill('evenodd'); // courtyards stay open
    ctx.strokeStyle = color;
    if (ghost.source.depth > 0 && !_wellInside(b, r)) _traceUncut(ctx, paths, r, zoom);
    ctx.stroke();
    if (clipped) ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.font = `italic ${NAME_FONT}`;
  for (const { ghost, exclude, copy: { label, shows: b } } of drawn) {
    if (!ghost.name || exclude.some((r) => inRect(label, r))) continue;
    drawFittedName(ctx, ghost.name, objectColor(ghost.object.type), label, b.x1 - b.x0, b.y1 - b.y0, zoom);
  }
  ctx.restore();
}

/** Drawn under this map's own regions, in the color of their name, dashed. */
export function drawGhostRegions(ctx: CanvasRenderingContext2D, ghosts: GhostRegion[], view: ViewState): void {
  if (!ghosts.length) return;
  const { zoom, pan } = view;
  const labels: { text: string; x: number; y: number; hue: number }[] = [];
  ctx.save();
  ctx.translate(pan.x, pan.y);
  ctx.lineJoin = 'round';
  ctx.font = _REGION_FONT;
  for (const g of ghosts) {
    const hue = regionHue(g.name);
    ctx.save();
    clipIn(ctx, g.clipTo, zoom);
    for (const { paths, label, shows } of g.copies) {
      if (_longSide(shows) * zoom < _MIN_REGION_PX) continue;
      _traceRings(ctx, paths, zoom);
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
      if (g.name && ctx.measureText(g.name).width <= (shows.x1 - shows.x0) * zoom) labels.push({ text: g.name, x: label.x * zoom, y: label.y * zoom, hue });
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

/** Outlines the selected line or shape (`closed`) of another map, where it shows. */
export function outlineGhost(ctx: CanvasRenderingContext2D, ghost: Ghost, view: ViewState, closed: boolean): void {
  ctx.save();
  ctx.translate(view.pan.x, view.pan.y);
  clipIn(ctx, ghost.clipTo, view.zoom);
  ctx.strokeStyle = 'rgba(255, 212, 0, 0.9)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  for (const path of ghost.copies.flatMap((c) => c.paths)) {
    tracePath(ctx, path, view.zoom);
    if (closed) ctx.closePath();
  }
  ctx.stroke();
  ctx.restore();
}
