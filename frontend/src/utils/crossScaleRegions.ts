/**
 * Named regions across map scales (#82): the regions drawn on the maps above and below the open
 * one, placed in its pixels like roads and rivers (crossScaleLines.ts), read-only.
 *
 * A region of a map above is shown inside the open map's area. One that covers all of it has no
 * outline there to draw, so it isn't drawn (`covers`); the Regions panel and Inspect name it.
 * Shapes with the same name are one region (regions.ts), so where the open map or a nearer one
 * draws a name, a map further away doesn't draw it again (`shownGhostRegions`).
 */
import { isObjectLayer } from '../types/tmj';
import type { TmjMap } from '../types/tmj';
import type { Pt } from './lines';
import { apply, lineKey, shifted } from './crossScaleLines';
import type { LinesShown, Rect, RelatedMap } from './crossScaleLines';
import { labelPoint, readRegions, regionKey, shapeArea } from './regions';
import { shiftsOnto, xSpan } from './worldWrap';

/** A region from another map, placed in the open map's pixels. */
export interface GhostRegion {
  /** "<source map>#<id>". */
  key: string;
  source: RelatedMap;
  name: string;
  /**
   * Its corners; and of the part that shows (inside `clipTo`), the size and where the name goes:
   * its middle. More than one where the world wraps and an ancestor's region reaches the open
   * map on several turns.
   */
  copies: { points: Pt[]; label: Pt; width: number; height: number }[];
  /** Where it may show: inside the open map for an ancestor's, inside its own map for a descendant's. */
  clipTo: Rect;
  /** The whole open map is in it. */
  covers: boolean;
}

/** The part of a closed shape inside `r` (Sutherland–Hodgman; parts of a hollow shape stay joined along the edge). */
export function clipShape(points: Pt[], r: Rect): Pt[] {
  const sides: [(p: Pt) => boolean, (a: Pt, b: Pt) => number][] = [
    [(p) => p.x >= r.x0, (a, b) => (r.x0 - a.x) / (b.x - a.x)],
    [(p) => p.x <= r.x1, (a, b) => (r.x1 - a.x) / (b.x - a.x)],
    [(p) => p.y >= r.y0, (a, b) => (r.y0 - a.y) / (b.y - a.y)],
    [(p) => p.y <= r.y1, (a, b) => (r.y1 - a.y) / (b.y - a.y)],
  ];
  let out = points;
  for (const [inside, cross] of sides) {
    const from = out;
    out = [];
    from.forEach((b, i) => {
      const a = from[(i + from.length - 1) % from.length];
      if (inside(a) !== inside(b)) {
        const t = cross(a, b);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
      if (inside(b)) out.push(b);
    });
  }
  return out;
}

/** Whether a closed shape holds all of `r`. */
export function coversRect(points: Pt[], r: Rect): boolean {
  return shapeArea(clipShape(points, r)) > (r.x1 - r.x0) * (r.y1 - r.y0) * (1 - 1e-6);
}

/** The regions of a map except those hidden by themselves (in Tiled); a hidden layer's count, as its lines do. */
function _regions(map: TmjMap) {
  const hidden = new Set(map.layers.flatMap((l) => (isObjectLayer(l) ? l.objects.filter((o) => o.visible === false).map((o) => o.id) : [])));
  return readRegions(map).filter((r) => !hidden.has(r.id));
}

/** The regions of every related map that reach the open map. `turn`: one turn of the world (worldTurn). */
export function ghostRegions(related: RelatedMap[], openRect: Rect, turn = 0): GhostRegion[] {
  const out: GhostRegion[] = [];
  for (const source of related) {
    const above = source.depth < 0;
    const clipTo = above ? openRect : source.rect;
    const whole = (clipTo.x1 - clipTo.x0) * (clipTo.y1 - clipTo.y0);
    for (const r of _regions(source.map)) {
      const placed = r.points.map((p) => apply(source.toOpen, p));
      const { x0, x1 } = xSpan(placed);
      let covers = false;
      const copies = (above ? shiftsOnto(turn, x0, x1, openRect.x0, openRect.x1) : [0]).flatMap((s) => {
        const points = shifted(placed, s);
        const part = clipShape(points, clipTo);
        if (shapeArea(part) < whole * 1e-6) return []; // beside the map
        if (above && coversRect(points, openRect)) covers = true;
        const xs = part.map((p) => p.x), ys = part.map((p) => p.y);
        return [{ points, label: labelPoint(part), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }];
      });
      if (copies.length) out.push({ key: lineKey(source.name, r.id), source, name: r.name.trim(), copies, clipTo, covers });
    }
  }
  return out;
}

/**
 * The regions from other maps to draw, the furthest map's first: those of the groups shown, less
 * those whose name is drawn on the open map (`ownNames`, those that show there) or a nearer map
 * the same way (above or below), and those that cover the open map.
 */
export function shownGhostRegions(ghosts: GhostRegion[], ownNames: string[], shown: Pick<LinesShown, 'above' | 'below'>): GhostRegion[] {
  const own = new Set(ownNames.map(regionKey));
  const on = ghosts.filter((g) => (g.source.depth < 0 ? shown.above : shown.below));
  const nearer = (g: GhostRegion) => on.some((o) => Math.sign(o.source.depth) === Math.sign(g.source.depth)
    && Math.abs(o.source.depth) < Math.abs(g.source.depth) && regionKey(o.name) === regionKey(g.name));
  return on
    .filter((g) => !g.covers && (!g.name || (!own.has(regionKey(g.name)) && !nearer(g))))
    .sort((a, b) => Math.abs(b.source.depth) - Math.abs(a.source.depth));
}
