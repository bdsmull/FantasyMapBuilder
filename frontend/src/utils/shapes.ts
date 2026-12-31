/**
 * Free shapes (#63): polygon objects drawn as areas (buildings, fields, yards, squares…),
 * as opposed to the polygons the editor gives a meaning of its own (regions, contours,
 * ceiling shapes). The Shapes tool edits ceiling shapes too, through `readToolShapes`; nothing else
 * takes them for shapes (they aren't filled, or shown on other maps). Read with their rotation applied, so tools work in map pixels.
 */

import type { TmjMap, TmjObject } from '../types/tmj';
import { isObjectLayer } from '../types/tmj';
import type { Pt } from './lines';
import { CONTOUR_TYPE, polygonPoints } from './lines';
import { insideShape, isCeilingShape, isCeilingType } from './ceilings';
import { isRegion, regionShape, shapeArea } from './regions';
import { WORLD_ORIGIN_TYPE } from './worldCoords';

export { polygonPoints };

/** A free shape: a polygon object, its corners in map pixels. */
export interface FreeShape {
  id: number;
  layerIndex: number;
  name: string;
  type: string;
  points: Pt[];
  /** Further outlines that are part of it: the separate pieces of a copy of a floor plan (withPieces). */
  pieces?: Pt[][];
  object: TmjObject;
}

/** Every outline of a shape: its corners, then its separate pieces. */
export const outlinesOf = (s: Pick<FreeShape, 'points' | 'pieces'>): Pt[][] => [s.points, ...(s.pieces ?? [])];

/** Whether (x, y) is in a shape, in any of its pieces. */
export const inShape = (s: Pick<FreeShape, 'points' | 'pieces'>, x: number, y: number): boolean =>
  outlinesOf(s).some((ring) => insideShape(ring, x, y));

/** The layer new shapes go on when no other layer suits them. */
export const SHAPE_LAYER = 'Shapes';

/** Whether an object is a free shape: a polygon the editor gives no meaning of its own. */
export function isFreeShape(o: TmjObject): boolean {
  return !!o.polygon && o.polygon.length >= 3
    && o.type !== CONTOUR_TYPE && !isCeilingType(o.type) && o.type !== WORLD_ORIGIN_TYPE && !isRegion(o);
}

/**
 * The map's free shapes, in drawing order (bottom layer first). By default only those that
 * show: visible, on visible layers.
 */
export function readShapes(map: TmjMap, shownOnly = true): FreeShape[] {
  return _read(map, shownOnly, isFreeShape);
}

/** Whether the Shapes tool edits an object: a free shape, or a ceiling (#45). */
export const isToolShape = (o: TmjObject): boolean => isFreeShape(o) || isCeilingShape(o);

/** The shapes the Shapes tool selects and edits: as readShapes, with the ceilings. */
export function readToolShapes(map: TmjMap, shownOnly = true): FreeShape[] {
  return _read(map, shownOnly, isToolShape);
}

function _read(map: TmjMap, shownOnly: boolean, wanted: (o: TmjObject) => boolean): FreeShape[] {
  const out: FreeShape[] = [];
  map.layers.forEach((layer, layerIndex) => {
    if (!isObjectLayer(layer) || (shownOnly && !layer.visible)) return;
    for (const o of layer.objects) {
      if (!wanted(o) || (shownOnly && o.visible === false)) continue;
      out.push({ id: o.id, layerIndex, name: o.name ?? '', type: o.type ?? '', points: polygonPoints(o), object: o });
    }
  });
  return out;
}

/**
 * The shape a click at (x, y) means: of those it's inside, the smallest (a house inside a
 * field, not the field); the topmost of equal ones. Null when it's in none.
 */
export function shapeAt(shapes: FreeShape[], x: number, y: number): FreeShape | null {
  let best: FreeShape | null = null, bestArea = Infinity;
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    if (!inShape(s, x, y)) continue;
    const a = outlinesOf(s).reduce((sum, ring) => sum + Math.abs(shapeArea(ring)), 0);
    if (a < bestArea) { best = s; bestArea = a; }
  }
  return best;
}

/** The points moved by (dx, dy). */
export function movePoints(points: Pt[], dx: number, dy: number): Pt[] {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

/** The points turned by `angle` radians (clockwise on screen) about `centre`. */
export function rotatePoints(points: Pt[], centre: Pt, angle: number): Pt[] {
  const c = Math.cos(angle), s = Math.sin(angle);
  return points.map((p) => {
    const dx = p.x - centre.x, dy = p.y - centre.y;
    return { x: centre.x + dx * c - dy * s, y: centre.y + dx * s + dy * c };
  });
}

/** An object's polygon fields for corners in map pixels (any rotation is then in the points). */
export function shapeFields(points: Pt[]): Pick<TmjObject, 'x' | 'y' | 'polygon'> {
  return regionShape(points);
}

/** The map with one shape's corners replaced (e.g. while it's being dragged); unchanged if not found. */
export function withShapePoints(map: TmjMap, id: number, points: Pt[]): TmjMap {
  let found = false;
  const layers = map.layers.map((layer) => {
    if (!isObjectLayer(layer) || !layer.objects.some((o) => o.id === id)) return layer;
    found = true;
    return { ...layer, objects: layer.objects.map((o) => (o.id === id ? { ...o, ...shapeFields(points), rotation: undefined } : o)) };
  });
  return found ? { ...map, layers } : map;
}

/**
 * The object layer holding the most shapes of a type (ignoring case), the topmost of equal
 * ones; -1 when no layer has any.
 */
export function layerForShapeType(map: TmjMap, type: string): number {
  const t = type.trim().toLowerCase();
  if (!t) return -1;
  const counts = new Map<number, number>();
  for (const s of readShapes(map, false)) if (s.type.toLowerCase() === t) counts.set(s.layerIndex, (counts.get(s.layerIndex) ?? 0) + 1);
  let best = -1, most = 0;
  for (const [i, n] of counts) if (n > most || (n === most && i > best)) { best = i; most = n; }
  return best;
}
