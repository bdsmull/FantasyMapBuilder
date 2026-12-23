/**
 * Free shapes across map scales (#82): the shapes (buildings, fields, copies of floor plans…) of
 * the maps above and below the open one, placed in its pixels, faded and read-only. They work as
 * roads and rivers do (crossScaleLines.ts), `refines` link included: a shape copied down from a
 * map above is that shape's more detailed version, and replaces it inside its own map's area.
 *
 * A copy keeps the whole outline, even past its map's edge, so that a building across the edge
 * stays whole: seen from another map, each version is drawn on its own side of the edge.
 */
import { isObjectLayer } from '../types/tmj';
import type { TmjMap, TmjObject } from '../types/tmj';
import type { FloorPlan } from '../types/floorPlan';
import { resolveMetersPerUnit } from '../data/mapScales';
import { insideShape } from './ceilings';
import { pixelsPerMeter } from './lines';
import type { Pt } from './lines';
import { apply, ghostShown, hiddenAreas, lineKey, refinedByIndex, refinesOf, shifted, shownRefinements } from './crossScaleLines';
import type { LinesShown, Rect, RelatedMap } from './crossScaleLines';
import { coversRect } from './crossScaleRegions';
import { copyRings, planOf } from './planCopies';
import { labelPoint, shapeArea } from './regions';
import { readShapes } from './shapes';
import { shiftsOnto } from './worldWrap';

/** A shape from another map, placed in the open map's pixels. */
export interface GhostShape {
  /** "<source map>#<id>". */
  key: string;
  source: RelatedMap;
  object: TmjObject;
  /** Its own name, or its floor plan's. */
  name: string;
  /**
   * Its outlines (a floor plan copy's pieces and courtyards too), `dx` pixels east of where the
   * map's place in the world puts it. More than one where the world wraps and an ancestor's
   * shape reaches the open map on several turns.
   */
  copies: { rings: Pt[][]; bounds: Rect; label: Pt; dx: number }[];
  /** Where it may show: inside the open map for an ancestor's, inside its own map for a descendant's. */
  clipTo: Rect;
}

/** A ghost shape to draw, and the areas where a more detailed map's version shows instead. */
export interface ShownGhostShape { ghost: GhostShape; exclude: Rect[] }

export interface ShapesAcross {
  /** In drawing order: the furthest map above first, the furthest below last. */
  ghosts: ShownGhostShape[];
  /** The open map's own shapes that are hidden somewhere, by ID, and where. */
  hidden: ReadonlyMap<number, Rect[]>;
}

export const inRect = (p: Pt, r: Rect): boolean => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;

function _bounds(rings: Pt[][]): Rect {
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const ring of rings) for (const p of ring) {
    r.x0 = Math.min(r.x0, p.x); r.x1 = Math.max(r.x1, p.x); r.y0 = Math.min(r.y0, p.y); r.y1 = Math.max(r.y1, p.y);
  }
  return r;
}

/**
 * The shapes of every related map that reach the open map, whatever their layer's visibility
 * (those hidden by themselves are left out, as for lines). One from above that covers the whole
 * open map is left out too: it would only tint it, and take every click. `turn`: one turn of the world.
 */
export function ghostShapes(
  related: RelatedMap[], openRect: Rect, turn = 0, plans: FloorPlan[] = [], units?: 'metric' | 'imperial',
): GhostShape[] {
  const byName = new Map(plans.map((p) => [p.name, p]));
  const out: GhostShape[] = [];
  for (const source of [...related].sort((a, b) => a.depth - b.depth)) {
    const above = source.depth < 0;
    const ppm = pixelsPerMeter(source.map, resolveMetersPerUnit(source.map, units));
    for (const { object, name, points } of readShapes(source.map, false)) {
      if (object.visible === false) continue;
      const plan = planOf(object);
      const rings = (plan === null ? [points] : copyRings(object, byName.get(plan), ppm)).map((r) => r.map((p) => apply(source.toOpen, p)));
      const b = _bounds(rings);
      if (above && (b.y1 < openRect.y0 || b.y0 > openRect.y1)) continue;
      const shifts = above ? shiftsOnto(turn, b.x0, b.x1, openRect.x0, openRect.x1) : [0];
      const copies = shifts
        .filter((dx) => !above || (b.x1 + dx >= openRect.x0 && b.x0 + dx <= openRect.x1))
        .map((dx) => {
          const placed = rings.map((r) => shifted(r, dx));
          return { rings: placed, bounds: { ...b, x0: b.x0 + dx, x1: b.x1 + dx }, label: labelPoint(placed[0]), dx };
        });
      if (above && copies.some((c) => c.rings.length === 1 && c.bounds.x0 <= openRect.x0 && c.bounds.x1 >= openRect.x1 && coversRect(c.rings[0], openRect))) continue;
      if (copies.length) out.push({ key: lineKey(source.name, object.id), source, object, name: name.trim() || (plan ?? ''), copies, clipTo: above ? openRect : source.rect });
    }
  }
  return out;
}

/** A map's shapes that refine another map's, except those hidden by themselves (they replace nothing). */
function _refiners(map: TmjMap): TmjObject[] {
  return map.layers.flatMap((l) => (isObjectLayer(l) ? l.objects.filter((o) => o.polygon && o.visible !== false && refinesOf(o)) : []));
}

/** Which maps refine each shape: "<map>#<id>" -> their names (see refinedByIndex). */
export function shapesRefinedBy(openName: string, openMap: TmjMap, related: RelatedMap[]): Map<string, string[]> {
  return refinedByIndex(openName, openMap, related, _refiners);
}

/**
 * What to show of the shapes on the open map and the maps around it. A shape is hidden inside a
 * map that refines it when that map's shapes are shown.
 *
 * `editing` (the Shapes tool): the open map's own shapes all show, so they can be edited, and the
 * versions of them from the maps below don't.
 */
export function shapesAcross(
  openName: string, openMap: TmjMap, related: RelatedMap[], openRect: Rect, turn: number,
  ghosts: GhostShape[], shown: Pick<LinesShown, 'above' | 'below'>, editing: boolean,
): ShapesAcross {
  const lines = { here: true, ...shown };
  const index = shownRefinements(shapesRefinedBy(openName, openMap, related), openName, related, lines);
  const own = new Map(related.length ? readShapes(openMap).map((s) => [lineKey(openName, s.id), s]) : []);

  // Whether a ghost is a version, at any remove, of a shape of the open map
  const links = new Map(ghosts.map((g) => [g.key, refinesOf(g.object)]));
  const refinesOwn = (key: string) => {
    let at = key;
    for (let i = 0; i <= related.length; i++) {
      const next = links.get(at);
      if (!next) return false;
      at = lineKey(next.map, next.id);
      if (own.has(at)) return true;
    }
    return false;
  };

  const hidden = new Map<number, Rect[]>();
  if (!editing) {
    for (const [key, s] of own) {
      const areas = index.has(key) ? hiddenAreas(key, index, openName, openRect, related, turn, s.points) : [];
      if (areas.length) hidden.set(s.id, areas);
    }
  }
  return {
    ghosts: ghosts
      .filter((g) => ghostShown(g, lines) && !index.get(g.key)?.includes(openName) && !(editing && refinesOwn(g.key)))
      .map((ghost) => ({ ghost, exclude: index.has(ghost.key) ? hiddenAreas(ghost.key, index, openName, openRect, related) : [] })),
    hidden,
  };
}

/** The ghost shape a click at `p` means, as drawn: the smallest it's in (the topmost of equal ones), with its area. */
export function ghostShapeAt(shown: ShownGhostShape[], p: Pt): { ghost: GhostShape; area: number } | null {
  let best: { ghost: GhostShape; area: number } | null = null;
  for (const { ghost, exclude } of shown) {
    if (!inRect(p, ghost.clipTo) || exclude.some((r) => inRect(p, r))) continue;
    for (const c of ghost.copies) {
      // In an odd number of outlines: not in a courtyard
      if (!inRect(p, c.bounds) || c.rings.filter((r) => insideShape(r, p.x, p.y)).length % 2 === 0) continue;
      const area = shapeArea(c.rings[0]);
      if (!best || area <= best.area) best = { ghost, area };
    }
  }
  return best;
}
