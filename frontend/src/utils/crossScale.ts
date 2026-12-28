/**
 * What maps at different scales have in common: how the maps above and below the open one sit in
 * its pixels, and how the things drawn on them show there. Roads and rivers (crossScaleLines.ts),
 * regions (crossScaleRegions.ts) and shapes (crossScaleShapes.ts) are all built on this.
 *
 * Each object is stored once, on the map where it was drawn. The open map also shows those of its
 * ancestors and descendants as faded, read-only "ghosts", placed with the same parent/child
 * placement as elevation (worldSurface.placeChild):
 *   - an ancestor's shows inside the open map's area;
 *   - a descendant's shows inside its own map's area.
 *
 * "Copy to this map" makes the open map's own, more detailed version of an ancestor's object,
 * tagged `refines = <map>#<object id>`. The most detailed version wins inside its own map's area:
 * wherever a map holds one that refines L, L is hidden inside that map's area (on every map that
 * shows L), and the refining one is shown there instead.
 *
 * All the transforms involved are affine (pixels <-> cell space <-> placement), so a
 * related map's pixels map to the open map's pixels with one scale and offset per axis.
 *
 * Where the root map wraps (#36), an ancestor's object may reach the open map a turn (or more)
 * to either side of where it's placed, and maps that refine one hide it there as well.
 */

import type { TmjMap, TmjObject } from '../types/tmj';
import type { WorldSetNode } from '../types/worldSet';
import { pixelToCell, placeChild } from './worldSurface';
import { hexLayout, hexMapPixelSize } from '../canvas/hexGeometry';
import type { Pt } from './lines';
import { shiftsOnto, turnPx, xSpan } from './worldWrap';

export const REFINES_PROPERTY = 'refines';

// ---------------------------------------------------------------------------
// Affine transforms (x' = x * sx + ox, y' = y * sy + oy)
// ---------------------------------------------------------------------------

export interface Affine { sx: number; sy: number; ox: number; oy: number }

export const IDENTITY: Affine = { sx: 1, sy: 1, ox: 0, oy: 0 };

export const apply = (a: Affine, p: Pt): Pt => ({ x: p.x * a.sx + a.ox, y: p.y * a.sy + a.oy });

/** First `a`, then `b`. */
export const compose = (a: Affine, b: Affine): Affine => ({ sx: a.sx * b.sx, sy: a.sy * b.sy, ox: a.ox * b.sx + b.ox, oy: a.oy * b.sy + b.oy });

export const invert = (a: Affine): Affine => ({ sx: 1 / a.sx, sy: 1 / a.sy, ox: -a.ox / a.sx, oy: -a.oy / a.sy });

/** Map pixels -> cell space, as an affine. */
function _pixelToCell(map: TmjMap): Affine {
  const o = pixelToCell(map, 0, 0), x = pixelToCell(map, 1, 0), y = pixelToCell(map, 0, 1);
  return { sx: x.u - o.u, sy: y.v - o.v, ox: o.u, oy: o.v };
}

/** A child's pixels -> its parent's pixels, given where the child sits. */
export function childToParent(
  child: TmjMap, childMPU: number, parent: TmjMap, parentMPU: number,
  anchor: { col: number; row: number }, offset?: { x: number; y: number } | null,
): Affine {
  const place = placeChild(child.width, child.height, childMPU, parentMPU, anchor, offset);
  const cellToParentCell: Affine = { sx: 1 / place.scale, sy: 1 / place.scale, ox: place.left, oy: place.top };
  return compose(compose(_pixelToCell(child), cellToParentCell), invert(_pixelToCell(parent)));
}

/** A map's area in its own pixels. */
export function mapExtent(map: TmjMap): Rect {
  if (map.orientation === 'hexagonal') {
    const s = hexMapPixelSize(hexLayout(map), map.width, map.height);
    return { x0: 0, y0: 0, x1: s.width, y1: s.height };
  }
  return { x0: 0, y0: 0, x1: map.width * map.tilewidth, y1: map.height * map.tileheight };
}

export interface Rect { x0: number; y0: number; x1: number; y1: number }

/**
 * A map's area in its own pixels and one cell more on each side: how far a copied shape goes
 * (`copyPieces`). Past that line the original goes on, so the two versions meet there.
 */
export function extentPastEdge(map: TmjMap): Rect {
  const r = mapExtent(map);
  return { x0: r.x0 - map.tilewidth, y0: r.y0 - map.tileheight, x1: r.x1 + map.tilewidth, y1: r.y1 + map.tileheight };
}

export const inRect = (p: Pt, r: Rect): boolean => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;

/** The parts of `a` that aren't in `b`. */
function _outside(a: Rect, b: Rect): Rect[] {
  const y0 = Math.max(a.y0, b.y0), y1 = Math.min(a.y1, b.y1);
  if (Math.max(a.x0, b.x0) >= Math.min(a.x1, b.x1) || y0 >= y1) return [a];
  return [{ ...a, y1: y0 }, { ...a, y0: y1 }, { x0: a.x0, y0, x1: b.x0, y1 }, { x0: b.x1, y0, x1: a.x1, y1 }]
    .filter((r) => r.x0 < r.x1 && r.y0 < r.y1);
}

const _overlap = (a: Rect, b: Rect): boolean => a.x1 >= b.x0 && a.x0 <= b.x1 && a.y1 >= b.y0 && a.y0 <= b.y1;

/** The area some outlines or lines take up. */
export function boundsOf(paths: Pt[][]): Rect {
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const path of paths) for (const p of path) {
    r.x0 = Math.min(r.x0, p.x); r.x1 = Math.max(r.x1, p.x); r.y0 = Math.min(r.y0, p.y); r.y1 = Math.max(r.y1, p.y);
  }
  return r;
}

export const applyRect = (a: Affine, r: Rect): Rect => {
  const p = apply(a, { x: r.x0, y: r.y0 }), q = apply(a, { x: r.x1, y: r.y1 });
  return { x0: Math.min(p.x, q.x), y0: Math.min(p.y, q.y), x1: Math.max(p.x, q.x), y1: Math.max(p.y, q.y) };
};

// ---------------------------------------------------------------------------
// Related maps
// ---------------------------------------------------------------------------

/** A map on the open map's line of descent, with how its pixels map onto the open map's. */
export interface RelatedMap {
  name: string;
  map: TmjMap;
  /** < 0 for ancestors (−1 = parent), > 0 for descendants (1 = child). */
  depth: number;
  /** This map's pixels -> the open map's pixels. */
  toOpen: Affine;
  /** This map's area, in the open map's pixels. */
  rect: Rect;
}

export interface MapSource { map: TmjMap; mpu: number }

/**
 * The open map's ancestors (through Z = 0 links, up to the root) and Z = 0 descendants,
 * each placed in the open map's pixels. `include` can skip a descendant (e.g. too small).
 */
export function relatedMaps(
  open: string, nodes: WorldSetNode[], lookup: (name: string) => MapSource | undefined,
  include: (src: MapSource, rect: Rect) => boolean = () => true,
): RelatedMap[] {
  const out: RelatedMap[] = [];
  const self = lookup(open);
  if (!self) return out;
  const seen = new Set([open]);

  // Ancestors: a parent's pixels -> the open map's are the inverse of child -> parent, chained
  let child = open, childSrc = self, toOpen = IDENTITY, depth = 0;
  for (;;) {
    const node = nodes.find((n) => n.mapName === child);
    if (!node?.parentMapName || !node.parentAnchor || node.z !== 0 || seen.has(node.parentMapName)) break;
    const parentSrc = lookup(node.parentMapName);
    if (!parentSrc) break;
    const parentToChild = invert(childToParent(childSrc.map, childSrc.mpu, parentSrc.map, parentSrc.mpu, node.parentAnchor, node.parentOffset));
    toOpen = compose(parentToChild, toOpen);
    depth -= 1;
    seen.add(node.parentMapName);
    out.push({ name: node.parentMapName, map: parentSrc.map, depth, toOpen, rect: applyRect(toOpen, mapExtent(parentSrc.map)) });
    child = node.parentMapName;
    childSrc = parentSrc;
  }

  // Descendants, breadth first
  const walk = (name: string, src: MapSource, toOpenFromHere: Affine, d: number) => {
    for (const n of nodes) {
      if (n.parentMapName !== name || !n.parentAnchor || n.z !== 0 || seen.has(n.mapName)) continue;
      const kid = lookup(n.mapName);
      if (!kid) continue;
      const kidToOpen = compose(childToParent(kid.map, kid.mpu, src.map, src.mpu, n.parentAnchor, n.parentOffset), toOpenFromHere);
      const rect = applyRect(kidToOpen, mapExtent(kid.map));
      if (!include(kid, rect)) continue;
      seen.add(n.mapName);
      out.push({ name: n.mapName, map: kid.map, depth: d + 1, toOpen: kidToOpen, rect });
      walk(n.mapName, kid, kidToOpen, d + 1);
    }
  };
  walk(open, self, IDENTITY, 0);
  return out;
}

/** One turn of the world in the open map's pixels; 0 unless its top map wraps. */
export function worldTurn(openMap: TmjMap, related: RelatedMap[]): number {
  let top: RelatedMap | null = null;
  for (const m of related) if (m.depth < 0 && (!top || m.depth < top.depth)) top = m;
  return top ? turnPx(top.map) * top.toOpen.sx : turnPx(openMap);
}

/** Points moved east by `dx` pixels. */
export const shifted = (points: Pt[], dx: number): Pt[] => (dx ? points.map((p) => ({ x: p.x + dx, y: p.y })) : points);

// ---------------------------------------------------------------------------
// Refinement links
// ---------------------------------------------------------------------------

export const objectKey = (mapName: string, id: number) => `${mapName}#${id}`;

/** The `refines` link of an object, if any: the source map and object ID. */
export function refinesOf(o: TmjObject): { map: string; id: number } | null {
  const v = o.properties?.find((p) => p.name === REFINES_PROPERTY)?.value;
  if (typeof v !== 'string') return null;
  const i = v.lastIndexOf('#');
  const id = Number(v.slice(i + 1));
  return i > 0 && Number.isInteger(id) ? { map: v.slice(0, i), id } : null;
}

/**
 * Which maps refine each object: "<map>#<id>" -> names of the maps holding one that refines it.
 * `refiners` gives a map's objects of the kind asked about; the open map's are its live ones.
 */
export function refinedByIndex(
  openName: string, openMap: TmjMap, related: RelatedMap[], refiners: (map: TmjMap) => TmjObject[],
): Map<string, string[]> {
  const index = new Map<string, string[]>();
  const add = (mapName: string, map: TmjMap) => {
    for (const object of refiners(map)) {
      const r = refinesOf(object);
      if (!r) continue;
      const key = objectKey(r.map, r.id);
      const list = index.get(key) ?? [];
      if (!list.includes(mapName)) list.push(mapName);
      index.set(key, list);
    }
  };
  add(openName, openMap);
  for (const m of related) add(m.name, m.map);
  return index;
}

/**
 * Areas (open-map pixels) where object `key` is hidden because a more detailed map
 * refines it there. The open map's own refinement hides it across the whole open map.
 * For the open map's own object in a world that wraps (`turn`, see worldTurn), on every turn
 * its `points` reach. (Other maps' objects come with the areas in step.) `areaOf`: see ObjectKind.
 */
export function hiddenAreas(
  key: string, index: Map<string, string[]>, openName: string, openRect: Rect, related: RelatedMap[], turn = 0, points: Pt[] = [],
  areaOf: (m: RelatedMap) => Rect = (m) => m.rect,
): Rect[] {
  const areas = (index.get(key) ?? []).flatMap((name) => {
    if (name === openName) return [openRect];
    const m = related.find((r) => r.name === name);
    return m ? [areaOf(m)] : [];
  });
  if (!turn || !areas.length) return areas;
  const { x0, x1 } = xSpan(points);
  return areas.flatMap((r) => shiftsOnto(turn, r.x0, r.x1, x0, x1).map((s) => ({ ...r, x0: r.x0 + s, x1: r.x1 + s })));
}

/** Whose objects of a kind the Show panel shows (#82): this map's, and those of the maps above and below. */
export interface MapsShown {
  here: boolean;
  above: boolean;
  below: boolean;
}

/** Whether an object from another map is shown: an ancestor's with the maps above, a descendant's with the maps below. */
export function ghostShown(ghost: { source: { depth: number } }, shown: MapsShown): boolean {
  return ghost.source.depth < 0 ? shown.above : shown.below;
}

/**
 * The refinement index (`refinedByIndex`) limited to maps whose objects are shown. One is
 * hidden where a more detailed map refines it, so that the refined copy shows instead; with
 * that map's hidden, the original shows there itself rather than leaving a gap.
 */
export function shownRefinements(
  index: Map<string, string[]>, openName: string, related: RelatedMap[], shown: MapsShown,
): Map<string, string[]> {
  const depth = new Map(related.map((m) => [m.name, m.depth]));
  const isShown = (name: string) => (name === openName ? shown.here : (depth.get(name) ?? 1) < 0 ? shown.above : shown.below);
  const out = new Map<string, string[]>();
  for (const [key, names] of index) {
    const kept = names.filter(isShown);
    if (kept.length) out.set(key, kept);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ghosts
// ---------------------------------------------------------------------------

/** A ghost on one turn of the world. */
export interface GhostCopy {
  /** Its line, or its outlines, in the open map's pixels. */
  paths: Pt[][];
  bounds: Rect;
  /** Pixels east of where its map's place in the world puts it. */
  dx: number;
}

/** Something drawn on another map, placed on the open one. */
export interface Ghost {
  /** "<source map>#<id>". */
  key: string;
  id: number;
  source: RelatedMap;
  /** Where it may show: inside the open map for an ancestor's, inside its own map (or a cell past it, for shapes) for a descendant's. */
  clipTo: Rect;
  /** More than one where the world wraps and an ancestor's reaches the open map on several turns. */
  copies: GhostCopy[];
}

/** Object `id` of a related map placed on the open map; null when it doesn't reach it. `turn`: one turn of the world (worldTurn). `area`: where a descendant's shows. */
export function placeGhost(source: RelatedMap, id: number, paths: Pt[][], openRect: Rect, turn = 0, area = source.rect): Ghost | null {
  const placed = paths.map((path) => path.map((p) => apply(source.toOpen, p)));
  const b = boundsOf(placed);
  const above = source.depth < 0;
  const on = above ? openRect : source.rect;
  const copies = (above ? shiftsOnto(turn, b.x0, b.x1, openRect.x0, openRect.x1) : [0])
    .map((dx): GhostCopy => ({ paths: placed.map((path) => shifted(path, dx)), bounds: { ...b, x0: b.x0 + dx, x1: b.x1 + dx }, dx }))
    .filter((c) => _overlap(c.bounds, on));
  return copies.length ? { key: objectKey(source.name, id), id, source, clipTo: above ? openRect : area, copies } : null;
}

/** Related maps in drawing order: the furthest above first, the furthest below (the most detailed) last. */
export const drawingOrder = (related: RelatedMap[]): RelatedMap[] => [...related].sort((a, b) => a.depth - b.depth);

/** The open map among the maps around it. */
export interface OpenMap {
  name: string;
  map: TmjMap;
  /** Its area in its own pixels. */
  rect: Rect;
  related: RelatedMap[];
  /** One turn of the world in its pixels (worldTurn). */
  turn: number;
}

/** A ghost to draw, and the areas where a more detailed map's version shows instead. */
export interface ShownGhost<G extends Ghost> { ghost: G; exclude: Rect[] }

/** What shows of one kind of object across maps. */
export interface AcrossMaps<G extends Ghost> {
  /** In drawing order. */
  ghosts: ShownGhost<G>[];
  /** The open map's own that are hidden somewhere, by ID, and where. */
  hidden: ReadonlyMap<number, Rect[]>;
}

/** How a kind of object is found on a map. */
export interface ObjectKind {
  /** Those that can refine another map's: all but the ones hidden by themselves, which replace nothing. */
  refiners: (map: TmjMap) => TmjObject[];
  /** Those a map shows. */
  shown: (map: TmjMap) => { id: number; points: Pt[] }[];
  /** Where a map's versions show in place of the originals, in the open map's pixels; its own area unless given. */
  area?: (m: RelatedMap) => Rect;
}

/**
 * What to show of one kind of object on the open map and the maps around it: each is hidden
 * inside a map that refines it, when that map's are shown.
 */
export function acrossMaps<G extends Ghost & { object: TmjObject }>(
  open: OpenMap, kind: ObjectKind, ghosts: G[], shown: MapsShown,
): AcrossMaps<G> {
  const { name, map, rect, related, turn } = open;
  const index = shownRefinements(refinedByIndex(name, map, related, kind.refiners), name, related, shown);
  // Past its map's edge, a version gives way to that of the map next to it
  const neighbours = ({ object, source }: G): Rect[] => {
    const to = source.depth > 0 ? refinesOf(object) : null;
    const others = to ? index.get(objectKey(to.map, to.id)) ?? [] : [];
    return related.filter((m) => m !== source && m.depth === source.depth && others.includes(m.name)).flatMap((m) => _outside(m.rect, source.rect));
  };
  const hidden = new Map<number, Rect[]>();
  for (const o of kind.shown(map)) {
    const key = objectKey(name, o.id);
    const areas = index.has(key) ? hiddenAreas(key, index, name, rect, related, turn, o.points, kind.area) : [];
    if (areas.length) hidden.set(o.id, areas);
  }
  return {
    ghosts: ghosts
      .filter((g) => ghostShown(g, shown) && !index.get(g.key)?.includes(name))
      .map((ghost) => ({
        ghost,
        exclude: [...(index.has(ghost.key) ? hiddenAreas(ghost.key, index, name, rect, related, 0, [], kind.area) : []), ...(kind.area ? neighbours(ghost) : [])],
      })),
    hidden,
  };
}

/** Whether ghost `key` is a more detailed version of object `original` ("<map>#<id>"), or a version of a version… */
export function isVersionOf(key: string, original: string, ghosts: (Ghost & { object: TmjObject })[]): boolean {
  const seen = new Set<string>();
  for (let at = key; !seen.has(at);) {
    seen.add(at);
    const ghost = ghosts.find((g) => g.key === at), next = ghost && refinesOf(ghost.object);
    if (!next) return false;
    at = objectKey(next.map, next.id);
    if (at === original) return true;
  }
  return false;
}

/** Whether a shown ghost may show at `p`: in its area, and not where a more detailed version replaces it. */
export const showsAt = ({ ghost, exclude }: ShownGhost<Ghost>, p: Pt): boolean => inRect(p, ghost.clipTo) && !exclude.some((r) => inRect(p, r));
