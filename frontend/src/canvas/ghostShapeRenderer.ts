/**
 * Draws the shapes of the maps above and below (#82): as the open map's own shapes, but faded and
 * named in italics. Drawn over the roads and under this map's own shapes.
 */
import { inRect } from '../utils/crossScaleShapes';
import type { ShownGhostShape } from '../utils/crossScaleShapes';
import { planOf } from '../utils/planCopies';
import { clipOut, hexToRgba, objectColor } from './canvasUtils';
import type { ViewState } from './canvasUtils';
import { NAME_FONT, drawFittedName } from './tileRenderer';

/** A shape smaller than this on screen (its longer side) is left out: hundreds would be specks. */
const _MIN_PX = 3;

/** `ctx` is moved by the view's pan. */
export function drawGhostShapes(ctx: CanvasRenderingContext2D, shown: ShownGhostShape[], view: ViewState, alpha: number): void {
  if (!shown.length) return;
  const { zoom, pan } = view;
  // What the canvas shows, in map pixels
  const seen = { x0: -pan.x / zoom, y0: -pan.y / zoom, x1: (ctx.canvas.width - pan.x) / zoom, y1: (ctx.canvas.height - pan.y) / zoom };
  const drawn = shown.flatMap(({ ghost, exclude }) => ghost.copies
    .filter(({ bounds: b }) => Math.max(b.x1 - b.x0, b.y1 - b.y0) * zoom >= _MIN_PX
      && b.x1 >= seen.x0 && b.x0 <= seen.x1 && b.y1 >= seen.y0 && b.y0 <= seen.y1)
    .map((copy) => ({ ghost, exclude, copy })));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 2;
  for (const { ghost, exclude, copy: { rings, bounds: b } } of drawn) {
    const color = objectColor(ghost.object.type), r = ghost.clipTo;
    const clipped = exclude.length > 0 || b.x0 < r.x0 || b.x1 > r.x1 || b.y0 < r.y0 || b.y1 > r.y1;
    if (clipped) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x0 * zoom, r.y0 * zoom, (r.x1 - r.x0) * zoom, (r.y1 - r.y0) * zoom);
      ctx.clip();
      clipOut(ctx, exclude, zoom);
    }
    ctx.beginPath();
    for (const ring of rings) {
      ring.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * zoom, p.y * zoom) : ctx.lineTo(p.x * zoom, p.y * zoom)));
      ctx.closePath();
    }
    ctx.fillStyle = hexToRgba(color, planOf(ghost.object) === null ? 0.24 : 0.4);
    ctx.fill('evenodd'); // courtyards stay open
    ctx.strokeStyle = color;
    ctx.stroke();
    if (clipped) ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.font = `italic ${NAME_FONT}`;
  for (const { ghost, exclude, copy: { label, bounds: b } } of drawn) {
    if (!ghost.name || !inRect(label, ghost.clipTo) || exclude.some((r) => inRect(label, r))) continue;
    drawFittedName(ctx, ghost.name, objectColor(ghost.object.type), label, b.x1 - b.x0, b.y1 - b.y0, zoom);
  }
  ctx.restore();
}
