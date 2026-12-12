/**
 * Named regions (#10): areas such as a continent, a kingdom or "the Bowl", drawn as
 * closed shapes (Tiled polygon objects of type "region", the name as the object's name).
 *
 * A spot is in every region whose shape holds it: on its own map, innermost (smallest)
 * first, then those of its parent map at the same place in the world, and so on up the
 * hierarchy. Labels are looked up, not copied down: a child map placed inside "the Bowl"
 * reports it without storing anything. Names are compared without regard to case, so
 * "The Bowl" on a region map and "the bowl" on its parent are one region.
 */

import type { TmjMap, TmjObject } from '../types/tmj';
import type { WorldSetNode } from '../types/worldSet';
import { isObjectLayer } from '../types/tmj';
import type { Pt } from './lines';
import { nearestOnLine } from './lines';
import { insideShape } from './ceilings';
import { turnPx } from './worldWrap';
import type { MapFrame, WorldMapSource } from './worldCoords';
import { mapFrame, pixelToWorld, worldToPixel } from './worldCoords';

export const REGION_TYPE = 'region';
/** Object layer new regions go on. */
export const REGION_LAYER = 'Regions';

export interface RegionArea {
  id: number;
  layerIndex: number;
  name: string;
  /** Corners in map pixels (a closed shape). */
  points: Pt[];
}

/** Whether an object is a region: a polygon (three corners or more) of type "region" (in any case; Tiled 1.9 calls it `class`). */
export function isRegion(o: TmjObject): boolean {
  const type = o.type ?? (o as { class?: string }).class ?? '';
  return type.toLowerCase() === REGION_TYPE && (o.polygon?.length ?? 0) >= 3;
}

/** All regions on the map, from every object layer, in drawing order (bottom first). */
export function readRegions(map: TmjMap): RegionArea[] {
  const out: RegionArea[] = [];
  map.layers.forEach((layer, layerIndex) => {
    if (!isObjectLayer(layer)) return;
    for (const o of layer.objects) {
      if (!isRegion(o)) continue;
      out.push({ id: o.id, layerIndex, name: o.name, points: o.polygon!.map((p) => ({ x: o.x + p.x, y: o.y + p.y })) });
    }
  });
  return out;
}

/** Object geometry for a closed shape (anchored at its first point). */
export function regionShape(points: Pt[]): Pick<TmjObject, 'x' | 'y' | 'polygon'> {
  const o = points[0] ?? { x: 0, y: 0 };
  return { x: o.x, y: o.y, polygon: points.map((p) => ({ x: p.x - o.x, y: p.y - o.y })) };
}

/** The outline as drawn (back to the first point). */
export function regionPath(area: Pick<RegionArea, 'points'>): Pt[] {
  return area.points.length > 2 ? [...area.points, area.points[0]] : area.points;
}

/** The area inside a closed shape (square map pixels). */
export function shapeArea(points: Pt[]): number {
  let a = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) a += (points[j].x + points[i].x) * (points[j].y - points[i].y);
  return Math.abs(a) / 2;
}

/** Where to put a region's name: the centre of its area (of its corners, for a shape with no area). */
export function labelPoint(points: Pt[]): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const f = points[j].x * points[i].y - points[i].x * points[j].y;
    a += f;
    cx += (points[j].x + points[i].x) * f;
    cy += (points[j].y + points[i].y) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const n = points.length || 1;
    return { x: points.reduce((s, p) => s + p.x, 0) / n, y: points.reduce((s, p) => s + p.y, 0) / n };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

/** A name as compared: trimmed, without regard to case. */
export function regionKey(name: string): string {
  return name.trim().toLocaleLowerCase('en-US');
}

/** Whether a list of region names holds `name` (without regard to case). */
export function inRegion(names: string[], name: string): boolean {
  const key = regionKey(name);
  return names.some((n) => regionKey(n) === key);
}

/**
 * The topmost region whose outline is within `radius` of (x, y), or null. Only the
 * outline counts, so a region can be drawn inside another.
 */
export function regionOutlineAt(areas: RegionArea[], x: number, y: number, radius: number): RegionArea | null {
  for (let i = areas.length - 1; i >= 0; i--) {
    if (nearestOnLine(regionPath(areas[i]), x, y).d <= radius) return areas[i];
  }
  return null;
}

/**
 * Whether a closed shape holds (x, y). With a `period` (map pixels once round a world
 * that wraps east-west) the spot counts a whole number of turns either way, so a shape
 * reaching past one edge holds spots by the other.
 */
export function shapeHolds(points: Pt[], x: number, y: number, period = 0): boolean {
  if (!period) return insideShape(points, x, y);
  let x0 = Infinity, x1 = -Infinity;
  for (const p of points) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); }
  for (let k = Math.ceil((x0 - x) / period); x + k * period <= x1; k++) {
    if (insideShape(points, x + k * period, y)) return true;
  }
  return false;
}

/**
 * The named regions holding map pixel (x, y), innermost (smallest area) first; equal
 * areas in drawing order. On a map that wraps east-west a region by one edge holds spots
 * by the other, too.
 */
export function regionsHolding(map: TmjMap, areas: RegionArea[], x: number, y: number): RegionArea[] {
  const period = areas.length ? turnPx(map) : 0;
  return areas
    .map((a, i) => ({ a, i, size: shapeArea(a.points) }))
    .filter(({ a }) => a.name.trim() !== '' && shapeHolds(a.points, x, y, period))
    .sort((p, q) => p.size - q.size || p.i - q.i)
    .map((p) => p.a);
}

/** A map whose regions count: the open map or one of its ancestors. */
export interface RegionSource {
  name: string;
  map: TmjMap;
  /** Where it is in the world; null when it isn't placed (then only the open map's own regions count). */
  frame: MapFrame | null;
}

/** A region holding a spot. */
export interface RegionHit {
  name: string;
  /** The map it is drawn on. */
  mapName: string;
  id: number;
  /** True when it comes from an ancestor map rather than the map looked at. */
  inherited: boolean;
}

/**
 * The regions holding pixel (x, y) of `own`: its own innermost first, then each
 * ancestor's (nearest first) at the same world point. A name already found (in any case)
 * isn't repeated. Ancestors need frames on the same root as `own`. Without `withOwn`, only
 * the ancestors' regions.
 */
export function regionsAt(own: RegionSource, ancestors: RegionSource[], x: number, y: number, withOwn = true): RegionHit[] {
  const out: RegionHit[] = [];
  const seen = new Set<string>();
  const add = (src: RegionSource, areas: RegionArea[], inherited: boolean) => {
    for (const a of areas) {
      const key = regionKey(a.name);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name: a.name.trim(), mapName: src.name, id: a.id, inherited });
    }
  };
  if (withOwn) add(own, regionsHolding(own.map, readRegions(own.map), x, y), false);
  if (!own.frame) return out;
  const w = pixelToWorld(own.frame, own.map, x, y);
  for (const anc of ancestors) {
    if (!anc.frame || anc.frame.root !== own.frame.root) continue;
    const p = worldToPixel(anc.frame, anc.map, w.x, w.y);
    add(anc, regionsHolding(anc.map, readRegions(anc.map), p.x, p.y), true);
  }
  return out;
}

/** "Region 1", "Region 2", …: the first not used on the map (in any case). */
export function newRegionName(map: TmjMap): string {
  const used = new Set(readRegions(map).map((r) => regionKey(r.name)));
  for (let n = 1; ; n++) if (!used.has(regionKey(`Region ${n}`))) return `Region ${n}`;
}

/** A region's color: the same for the same name (in any case), on any map. */
export function regionHue(name: string): number {
  let h = 0;
  for (const c of regionKey(name)) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return h % 360;
}

/**
 * The regions holding world point (wx, wy), seen from map `name`: its own, then its
 * parent's and so on up to the root (as regionsAt). Null when the map isn't placed. What
 * the client libraries' `regions_at` answer (docs/world-coordinates.md).
 */
export function regionsAtWorld(
  name: string, wx: number, wy: number, nodes: WorldSetNode[], lookup: (name: string) => WorldMapSource | undefined,
): RegionHit[] | null {
  const self = lookup(name);
  const frame = self ? mapFrame(name, nodes, lookup) : null;
  if (!self || !frame) return null;
  const ancestors: RegionSource[] = [];
  let node = nodes.find((n) => n.mapName === name);
  while (node?.parentMapName) {
    const parent = node.parentMapName;
    const src = lookup(parent);
    ancestors.push({ name: parent, map: src!.map, frame: mapFrame(parent, nodes, lookup) });
    node = nodes.find((n) => n.mapName === parent);
  }
  const p = worldToPixel(frame, self.map, wx, wy);
  return regionsAt({ name, map: self.map, frame }, ancestors, p.x, p.y);
}
