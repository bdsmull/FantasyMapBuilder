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

/**
 * The parts of a closed shape on the side of a straight line where `side` isn't negative.
 * `along`: position along that line.
 */
function _clipSide(points: Pt[], side: (p: Pt) => number, along: (p: Pt) => number): Pt[][] {
  const n = points.length, d = points.map(side);
  if (d.every((v) => v >= 0)) return [points];
  const first = d.findIndex((v, i) => v >= 0 && d[(i + n - 1) % n] < 0);
  if (first < 0) return [];
  // The stretches of outline on that side, each from where it comes in to where it goes out
  const runs: Pt[][] = [];
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n, h = (i + n - 1) % n, a = points[h], b = points[i], t = d[h] / (d[h] - d[i]);
    if ((d[h] >= 0) !== (d[i] >= 0)) {
      const cross = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (d[i] >= 0) runs.push([cross]); else runs[runs.length - 1].push(cross);
    }
    if (d[i] >= 0) runs[runs.length - 1].push(b);
  }
  // Along the line, the shape lies between the 1st and 2nd crossing, the 3rd and 4th…: the cut joins those
  const ends = runs
    .flatMap((run, i) => [{ run: i, out: false, at: along(run[0]) }, { run: i, out: true, at: along(run[run.length - 1]) }])
    .sort((p, q) => p.at - q.at);
  const next = new Map<number, number>();
  for (let i = 0; i < ends.length; i += 2) {
    const [p, q] = [ends[i], ends[i + 1]];
    if (p.out === q.out) return [runs.flat()]; // an outline that crosses itself: keep it in one piece
    next.set(p.out ? p.run : q.run, p.out ? q.run : p.run);
  }
  const parts: Pt[][] = [], used = new Set<number>();
  runs.forEach((_, start) => {
    const part: Pt[] = [];
    for (let i = start; !used.has(i); i = next.get(i)!) { used.add(i); part.push(...runs[i]); }
    if (part.length) parts.push(part);
  });
  return parts;
}

/** The parts of a closed shape inside `r`: more than one where it leaves and comes back. */
export function clipShape(points: Pt[], r: Rect): Pt[][] {
  const x = (p: Pt) => p.x, y = (p: Pt) => p.y;
  return [points]
    .flatMap((part) => _clipSide(part, (p) => p.x - r.x0, y))
    .flatMap((part) => _clipSide(part, (p) => r.x1 - p.x, y))
    .flatMap((part) => _clipSide(part, (p) => p.y - r.y0, x))
    .flatMap((part) => _clipSide(part, (p) => r.y1 - p.y, x))
    .map((part) => part.filter((p, i) => { const q = part[(i + part.length - 1) % part.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6; }))
    .filter((part) => part.length >= 3);
}

/** The parts of a closed shape inside `r`, leaving out specks where it only touches it; the shape itself when it's all inside. */
export function partsIn(points: Pt[], r: Rect): Pt[][] {
  const b = boundsOf([points]);
  if (b.x0 >= r.x0 && b.x1 <= r.x1 && b.y0 >= r.y0 && b.y1 <= r.y1) return [points];
  const speck = shapeArea(points) * 1e-6;
  return clipShape(points, r).filter((part) => shapeArea(part) > speck);
}

/**
 * Closed shape `id` of a related map placed on the open one, or null when no part of it shows
 * there. `rings`: its outline, or its pieces and courtyards (a copy of a floor plan).
 */
export function placeArea(source: RelatedMap, id: number, name: string, rings: Pt[][], openRect: Rect, turn = 0, area = source.rect): GhostArea | null {
  const ghost = placeGhost(source, id, rings, openRect, turn, area);
  if (!ghost) return null;
  const { clipTo } = ghost, whole = (clipTo.x1 - clipTo.x0) * (clipTo.y1 - clipTo.y0);
  let covers = false;
  const copies = ghost.copies.flatMap((c): AreaCopy[] => {
    let largest: Pt[] = [], size = -1;
    const parts = c.paths.flatMap((ring) => partsIn(ring, clipTo));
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
