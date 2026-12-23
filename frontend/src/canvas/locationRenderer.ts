/**
 * Drawing prop locations (#85): the footprint (when it has one) in the kind's colour, a
 * round marker with the kind's icon, and an arrow the way it faces. A location shown with a
 * chance below 100% (shownChance) has dashed outlines; one in a group has a ring in the group's colour. A plain
 * point with nothing set keeps the simple marker drawn for points (drawObjectShape).
 */

import type { LocationKind } from '../data/locationKinds';
import type { GroupRule, Location } from '../utils/locations';
import { facingPoint, footprintCorners, shownChance } from '../utils/locations';
import { regionHue } from '../utils/regions';
import { objectColor } from './canvasUtils';
import { upright } from './mirrorView';

/** Marker radius, screen pixels. */
export const LOCATION_MARKER_PX = 9;
/** How far the facing arrow's tip is from the centre, screen pixels. */
export const LOCATION_ARROW_PX = 17;

const _ICON_FONT = "12px 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', -apple-system, 'Segoe UI', sans-serif";

/** The colour a group is tinted with (from its name, so it's the same everywhere). */
export const groupColor = (group: string, alpha = 1) => `hsla(${regionHue(group)}, 75%, 60%, ${alpha})`;

/**
 * Whether a location draws as an ordinary object instead (drawObjectShape): with no kind,
 * chance, group or facing, a point keeps the simple point marker, and a rectangle stays a
 * named area, as Tiled rectangles always have. One that's turned is drawn turned, as a
 * location.
 */
export function isPlainLocation(loc: Location, kind: LocationKind | null): boolean {
  return !kind && loc.chance === 1 && !loc.group && !loc.facing;
}

export function drawLocation(ctx: CanvasRenderingContext2D, loc: Location, kind: LocationKind | null, rules: Record<string, GroupRule>, zoom: number): void {
  const color = kind?.color ?? objectColor(loc.type);
  const cx = loc.x * zoom, cy = loc.y * zoom;
  const dash = shownChance(loc, rules) < 1 ? [4, 3] : [];
  ctx.save();
  const corners = footprintCorners(loc);
  if (corners) {
    ctx.beginPath();
    corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * zoom, p.y * zoom) : ctx.lineTo(p.x * zoom, p.y * zoom)));
    ctx.closePath();
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * 0.25;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.setLineDash(dash);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  // The facing arrow, under the marker
  const tip = facingPoint(loc, LOCATION_ARROW_PX / zoom), base = facingPoint(loc, (LOCATION_MARKER_PX - 2) / zoom);
  const side = (LOCATION_ARROW_PX - LOCATION_MARKER_PX) * 0.6;
  const dx = (tip.x - base.x) * zoom, dy = (tip.y - base.y) * zoom, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len * side, ny = dx / len * side;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(tip.x * zoom, tip.y * zoom);
  ctx.lineTo(base.x * zoom + nx, base.y * zoom + ny);
  ctx.lineTo(base.x * zoom - nx, base.y * zoom - ny);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.stroke();
  // A ring in the group's colour
  if (loc.group) {
    ctx.beginPath();
    ctx.arc(cx, cy, LOCATION_MARKER_PX + 3, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = groupColor(loc.group);
    ctx.stroke();
  }
  // The marker and icon
  ctx.beginPath();
  ctx.arc(cx, cy, LOCATION_MARKER_PX, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(25,25,25,0.85)';
  ctx.fill();
  ctx.setLineDash(dash);
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = kind ? _ICON_FONT : "bold 10px -apple-system, 'Segoe UI', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  upright(ctx, cx, () => ctx.fillText(kind?.icon ?? (loc.name.charAt(0) || '?').toUpperCase(), cx, cy + 0.5));
  ctx.restore();
}
