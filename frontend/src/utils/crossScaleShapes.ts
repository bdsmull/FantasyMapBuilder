/**
 * Free shapes across map scales (#82): the shapes (buildings, fields, copies of floor plans…) of
 * the maps above and below the open one, placed on it (see crossScale.ts), read-only.
 *
 * A copy is the part of a shape on its map and up to one cell past the edge (`copyPieces`). Other
 * maps show it that far and the original from there on (`_area`): that's where the two meet.
 */
import { isObjectLayer } from '../types/tmj';
import type { TmjMap, TmjObject } from '../types/tmj';
import type { FloorPlan } from '../types/floorPlan';
import { resolveMetersPerUnit } from '../data/mapScales';
import { pixelsPerMeter } from './lines';
import type { Pt } from './lines';
import { applyRect, drawingOrder, extentPastEdge, mapExtent, refinesOf, showsAt } from './crossScale';
import type { ObjectKind, Rect, RelatedMap, ShownGhost } from './crossScale';
import { areaCopyAt, partsIn, placeArea } from './crossScaleAreas';
import type { GhostArea } from './crossScaleAreas';
import { copyRings, planOf } from './planCopies';
import { shapeArea } from './regions';
import { readShapes } from './shapes';

/** A shape from another map, placed in the open map's pixels. Its name is its own, or its floor plan's. */
export interface GhostShape extends GhostArea { object: TmjObject }

const _area = (m: RelatedMap): Rect => applyRect(m.toOpen, extentPastEdge(m.map));

export const SHAPES: ObjectKind = {
  refiners: (map) => map.layers.flatMap((l) => (isObjectLayer(l) ? l.objects.filter((o) => o.polygon && o.visible !== false && refinesOf(o)) : [])),
  shown: (map) => readShapes(map),
  area: _area,
};

/**
 * The shapes of every related map that reach the open map, whatever their layer's visibility
 * (those hidden by themselves are left out, as for lines), in drawing order. `turn`: one turn of the world.
 */
export function ghostShapes(
  related: RelatedMap[], openRect: Rect, turn = 0, plans: FloorPlan[] = [], units?: 'metric' | 'imperial',
): GhostShape[] {
  const byName = new Map(plans.map((p) => [p.name, p]));
  return drawingOrder(related).flatMap((source) => {
    const area = _area(source);
    const ppm = pixelsPerMeter(source.map, resolveMetersPerUnit(source.map, units));
    return readShapes(source.map, false).flatMap(({ object, name, points }) => {
      if (object.visible === false) return [];
      const plan = planOf(object);
      const rings = plan === null ? [points] : copyRings(object, byName.get(plan), ppm);
      const placed = placeArea(source, object.id, name.trim() || (plan ?? ''), rings, openRect, turn, area);
      return placed ? [{ ...placed, object }] : [];
    });
  });
}

/**
 * The outlines "Copy to this map" makes: the parts of the shape on the open map, each cut off one
 * cell past its edge, so that the cut isn't drawn on the map and a building across the edge mostly
 * stays whole. One for each time the shape comes onto the map, so for both sides of one that wraps.
 */
export function copyPieces(ghost: GhostShape, map: TmjMap): Pt[][] {
  const r = mapExtent(map), around = extentPastEdge(map);
  return ghost.copies.flatMap(({ paths: [outline] }) => partsIn(outline, around).filter((part) => partsIn(part, r).length));
}

/** Whether a shown shape is at `p` (also one that covers the map, which isn't drawn). */
export const ghostShapeHolds = (shown: ShownGhost<GhostShape>, p: Pt): boolean => showsAt(shown, p) && areaCopyAt(shown.ghost, p) !== null;

/** The ghost shape a click at `p` means, as drawn: the smallest it's in (the topmost of equal ones), with its area. */
export function ghostShapeAt(shown: ShownGhost<GhostShape>[], p: Pt): { ghost: GhostShape; area: number } | null {
  let best: { ghost: GhostShape; area: number } | null = null;
  for (const s of shown) {
    const copy = !s.ghost.covers && showsAt(s, p) ? areaCopyAt(s.ghost, p) : null;
    if (!copy) continue;
    const area = shapeArea(copy.paths[0]);
    if (!best || area <= best.area) best = { ghost: s.ghost, area };
  }
  return best;
}
