/**
 * Roads and rivers across map scales (#6, 6b): the lines of the maps above and below, placed on
 * the open one (see crossScale.ts), and the part of one to copy to it.
 */

import type { TmjMap, TmjObject } from '../types/tmj';
import { linePoints, nearestOnLine, readLines, readWidths, shownLines } from './lines';
import type { Pt } from './lines';
import { drawingOrder, placeGhost, showsAt } from './crossScale';
import type { Ghost, ObjectKind, Rect, RelatedMap, ShownGhost } from './crossScale';

/** A line from another map, placed in the open map's pixels. */
export interface GhostLine extends Ghost { object: TmjObject }

const _drawn = (map: TmjMap): TmjObject[] => readLines(map, true).map((l) => l.object);

export const LINES: ObjectKind = {
  refiners: _drawn,
  shown: (map) => shownLines(map).map((l) => ({ id: l.id, points: linePoints(l.object) })),
};

/**
 * The lines of every related map that reach the open map, whatever their layer's visibility
 * (lines hidden by themselves are skipped), in drawing order. `turn`: one turn of the world.
 */
export function ghostLines(related: RelatedMap[], openRect: Rect, turn = 0): GhostLine[] {
  return drawingOrder(related).flatMap((source) => _drawn(source.map).flatMap((object) => {
    const ghost = placeGhost(source, object.id, [linePoints(object)], openRect, turn);
    return ghost ? [{ ...ghost, object }] : [];
  }));
}

/** Whether a shown line passes within `radius` of `p`. */
export const ghostLineNear = (shown: ShownGhost<GhostLine>, p: Pt, radius: number): boolean =>
  showsAt(shown, p) && shown.ghost.copies.some((c) => nearestOnLine(c.paths[0], p.x, p.y).d <= radius);

// ---------------------------------------------------------------------------
// Copy to this map
// ---------------------------------------------------------------------------

/** Liang–Barsky: the part of segment a-b inside `r`, as parameters [t0, t1], or null. */
function _clipSegment(a: Pt, b: Pt, r: Rect): [number, number] | null {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - r.x0], [dx, r.x1 - a.x], [-dy, a.y - r.y0], [dy, r.y1 - a.y]] as const) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return [t0, t1];
}

/**
 * The parts of a polyline inside `r` (each with 2+ points), keeping the widths of the
 * points that are kept; points added at the edge get a blank width (the class width).
 */
export function clipPolyline(points: Pt[], widths: (number | null)[], r: Rect): { points: Pt[]; widths: (number | null)[] }[] {
  const pieces: { points: Pt[]; widths: (number | null)[] }[] = [];
  let cur: { points: Pt[]; widths: (number | null)[] } | null = null;
  const at = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1];
    const c = _clipSegment(a, b, r);
    if (!c) { if (cur) { pieces.push(cur); cur = null; } continue; }
    const [t0, t1] = c;
    if (!cur) cur = t0 === 0 ? { points: [a], widths: [widths[i] ?? null] } : { points: [at(a, b, t0)], widths: [null] };
    if (t1 === 1) {
      cur.points.push(b);
      cur.widths.push(widths[i + 1] ?? null);
    } else {
      cur.points.push(at(a, b, t1));
      cur.widths.push(null);
      pieces.push(cur);
      cur = null;
    }
  }
  if (cur) pieces.push(cur);
  return pieces.filter((p) => p.points.length >= 2);
}

/** The pieces of a ghost line inside the open map, ready to add as lines. */
export function adoptPieces(ghost: GhostLine, openRect: Rect): { points: Pt[]; widths: (number | null)[] }[] {
  return ghost.copies.flatMap((c) => clipPolyline(c.paths[0], readWidths(ghost.object), openRect));
}
