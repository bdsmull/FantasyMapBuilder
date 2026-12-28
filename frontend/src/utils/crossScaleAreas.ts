/** Closed shapes across map scales (#82): what regions and free shapes share beyond crossScale.ts. */
import { insideShape } from './ceilings';
import { boundsOf, inRect, placeGhost } from './crossScale';
import type { Ghost, GhostCopy, Rect, RelatedMap } from './crossScale';
import type { Pt } from './lines';
import { labelPoint, shapeArea } from './regions';

export interface AreaCopy extends GhostCopy {
  /** The middle of the part that shows: where the name goes. */
  label: Pt;
  /** The area that part takes up. */
  shows: Rect;
}

/** A closed shape from another map, placed in the open map's pixels. */
export interface GhostArea extends Ghost {
  name: string;
  copies: AreaCopy[];
  /** An ancestor's that holds the whole open map: it has no outline there, so it's listed but not drawn. */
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

const _within = (a: Rect, b: Rect) => a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1;

/**
 * Closed shape `id` of a related map placed on the open one, or null when no part of it shows
 * there. `rings`: its outline, or its pieces and courtyards (a copy of a floor plan).
 */
export function placeArea(source: RelatedMap, id: number, name: string, rings: Pt[][], openRect: Rect, turn = 0): GhostArea | null {
  const ghost = placeGhost(source, id, rings, openRect, turn);
  if (!ghost) return null;
  const { clipTo } = ghost, whole = (clipTo.x1 - clipTo.x0) * (clipTo.y1 - clipTo.y0);
  let covers = false;
  const copies = ghost.copies.flatMap((c): AreaCopy[] => {
    let largest: Pt[] = [], size = -1;
    const parts = _within(c.bounds, clipTo) ? c.paths : c.paths.flatMap((ring) => {
      const part = clipShape(ring, clipTo);
      return shapeArea(part) > shapeArea(ring) * 1e-6 ? [part] : []; // else beside the map
    });
    for (const part of parts) {
      const area = shapeArea(part);
      if (area > size) { size = area; largest = part; }
    }
    if (!parts.length) return [];
    if (source.depth < 0 && c.paths.length === 1 && size > whole * (1 - 1e-6)) covers = true;
    return [{ ...c, label: labelPoint(largest), shows: boundsOf(parts) }];
  });
  return copies.length ? { ...ghost, name, copies, covers } : null;
}

/** The copy of a shape that holds `p`, if any: it's in an odd number of outlines, so not in a courtyard. */
export function areaCopyAt(ghost: GhostArea, p: Pt): AreaCopy | null {
  return ghost.copies.find((c) => inRect(p, c.bounds) && c.paths.filter((r) => insideShape(r, p.x, p.y)).length % 2 === 1) ?? null;
}
