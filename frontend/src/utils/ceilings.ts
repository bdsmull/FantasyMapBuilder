/**
 * Ceilings for Z levels (#45): how much headroom there is over a spot.
 *
 * Each map's heights are its floor. The ceiling over a spot is the lower of:
 * - outside the map: the **level above** (the floor of the next level up covering the
 *   spot: a sibling, sharing the parent, at a higher Z), less that level's floor
 *   thickness ("slab"); or, for maps below ground (Z < 0) with no level above, the
 *   **ground** (the parent's heights);
 * - the map's own: inside **ceiling objects** (closed shapes of type "ceiling" with a
 *   `headroom` property, meters above the floor) the lowest of theirs, elsewhere the
 *   map's **headroom** setting (a `headroom` map property, meters above the floor).
 * Inside an **open ceiling** (a closed shape of type "ceiling (open)": a patio, a porch, a
 * courtyard) only levels above and ceiling objects count: no roof, ground or map's headroom.
 * With none of these there is no ceiling (open sky).
 *
 * A floor plan's levels (#86) work the same way, stacked by their heights, and a
 * building on a map has its level 0's ceilings inside it: see planCeilings.ts.
 *
 * Slab thickness: the upper map's `slab` property (meters), else the world set's
 * `floorSlabM`, else DEFAULT_SLAB_CM. Lengths are stored as float meters, like other
 * heights in the map file; everything here works in whole centimeters.
 */

import type { TmjMap, TmjObject, TmjProperty } from '../types/tmj';
import { isObjectLayer, isTileLayer } from '../types/tmj';
import type { HeightPatch } from './heightGrid';
import { heightAt } from './heightGrid';
import type { Pt } from './lines';
import { polygonPoints } from './lines';
import type { ChildPlacement } from './worldSurface';
import { reachShifts } from './worldWrap';
import { pixelToCell, cellToPixel } from './worldSurface';
import { hexLayout, hexCenter } from '../canvas/hexGeometry';

export const CEILING_TYPE = 'ceiling';
/** A ceiling that isn't there: open to the sky, up to any level above. */
export const OPEN_CEILING_TYPE = 'ceiling (open)';
export const CEILING_LAYER = 'Ceilings';
/** Ceiling objects: headroom above the floor (float, meters). Maps had one too, before they had a level height. */
export const HEADROOM_PROPERTY = 'headroom';
/** Maps: from this map's floor to the top of the floor above (float, meters). A floor plan's levels have theirs in the plan. */
export const LEVEL_HEIGHT_PROPERTY = 'levelHeight';
/** Maps: thickness of the floor slab under this map's floor (float, meters). */
export const SLAB_PROPERTY = 'slab';
/** Floor thickness when neither the map nor the world set sets one. */
export const DEFAULT_SLAB_CM = 30;
/** Headroom given to new ceiling objects until another is chosen. */
export const DEFAULT_CEILING_HEADROOM_CM = 200;
/** Headrooms closer than this to the map's own count as the same (rounding). */
export const HEADROOM_TOLERANCE_CM = 1;

function _num(props: TmjProperty[] | undefined, name: string): number | null {
  const v = props?.find((p) => p.name === name)?.value;
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------
// Map settings
// ---------------------------------------------------------------------------

/** A map's length property (cm), or null when it's missing or not more than 0. */
function _lengthCm(map: TmjMap, name: string): number | null {
  const m = _num(map.properties, name);
  return m !== null && m > 0 ? Math.round(m * 100) : null;
}

/** Headroom in a level this high, under a floor this thick, cm. */
export const headroomUnder = (heightCm: number, floorAboveCm: number): number => Math.max(1, heightCm - floorAboveCm);

/** The thickness of the floor over the open map, cm. */
export const floorAboveCm = (ctx: CeilingContext): number => ctx.floorAbove?.cm ?? DEFAULT_SLAB_CM;

/** The map's own level height (cm), or null when it sets none. A map with a headroom from before gets the height that gives it. */
export function mapLevelHeightCm(map: TmjMap, ctx: CeilingContext): number | null {
  const headroom = _lengthCm(map, HEADROOM_PROPERTY);
  return _lengthCm(map, LEVEL_HEIGHT_PROPERTY) ?? (headroom === null ? null : headroom + floorAboveCm(ctx));
}

/** The headroom the map's own level height gives (cm above the floor), or null when it sets none. A floor plan's level has its plan's instead. */
export function mapHeadroomCm(map: TmjMap, ctx: CeilingContext): number | null {
  const height = ctx.level ? null : mapLevelHeightCm(map, ctx);
  return height === null ? null : headroomUnder(height, floorAboveCm(ctx));
}

/** The map's own floor thickness (cm), or null to use the world set's. */
export function mapSlabCm(map: TmjMap): number | null {
  const m = _num(map.properties, SLAB_PROPERTY);
  return m !== null && m >= 0 ? Math.round(m * 100) : null;
}

/** Floor thickness where a map or level doesn't set its own: the world set's, else the default. */
export function usualSlabCm(worldSetSlabM?: number): number {
  return worldSetSlabM !== undefined && Number.isFinite(worldSetSlabM) && worldSetSlabM >= 0
    ? Math.round(worldSetSlabM * 100) : DEFAULT_SLAB_CM;
}

/** Floor thickness under a map's floor: its own, else the usual. */
export const slabCm = (map: TmjMap, worldSetSlabM?: number): number => mapSlabCm(map) ?? usualSlabCm(worldSetSlabM);

/** Map properties with a length property set (cm) or removed (null), keeping the others. */
export function withLengthProperty(props: TmjProperty[] | undefined, name: string, cm: number | null): TmjProperty[] {
  const rest = (props ?? []).filter((p) => p.name !== name);
  return cm === null ? rest : [...rest, { name, type: 'float', value: cm / 100 }];
}

// ---------------------------------------------------------------------------
// Ceiling objects
// ---------------------------------------------------------------------------

export interface CeilingArea {
  id: number;
  layerIndex: number;
  name: string;
  /** Corners in map pixels (a closed shape). */
  points: Pt[];
  /** Headroom above the floor, cm; OPEN_SKY for an open ceiling. */
  headroomCm: number;
}

/** Whether an object type is a ceiling's, open or not. */
export const isCeilingType = (type: string | undefined): boolean => type === CEILING_TYPE || type === OPEN_CEILING_TYPE;

/** Whether an object is a ceiling as drawn: a polygon of a ceiling's type, with a headroom or not yet. */
export function isCeilingShape(o: TmjObject): boolean {
  return isCeilingType(o.type) && (o.polygon?.length ?? 0) >= 3;
}

/** A ceiling object's headroom, cm (OPEN_SKY for an open one); null when it has none (it then has no effect). */
export function ceilingHeadroomCm(o: TmjObject): number | null {
  if (o.type === OPEN_CEILING_TYPE) return OPEN_SKY;
  const m = _num(o.properties, HEADROOM_PROPERTY);
  return m !== null && m > 0 ? Math.round(m * 100) : null;
}

/** A shape's type as stored: trimmed, and a ceiling's however it's capitalized, since those have a meaning. */
export function shapeType(type: string): string {
  const t = type.trim(), lower = t.toLowerCase();
  return isCeilingType(lower) ? lower : t;
}

/** All ceiling objects on the map, from every object layer. */
export function readCeilings(map: TmjMap): CeilingArea[] {
  const out: CeilingArea[] = [];
  map.layers.forEach((layer, layerIndex) => {
    if (!isObjectLayer(layer)) return;
    for (const o of layer.objects) {
      const headroomCm = isCeilingShape(o) ? ceilingHeadroomCm(o) : null;
      if (headroomCm === null) continue;
      out.push({
        id: o.id, layerIndex, name: o.name,
        points: polygonPoints(o),
        headroomCm,
      });
    }
  });
  return out;
}

/** A ceiling object's properties for a headroom (cm), keeping any others. */
export function ceilingProperties(existing: TmjProperty[] | undefined, headroomCm: number): TmjProperty[] {
  return withLengthProperty(existing, HEADROOM_PROPERTY, headroomCm);
}

/** Object geometry for a closed shape (anchored at its first point). */
export function ceilingShape(points: Pt[]): Pick<TmjObject, 'x' | 'y' | 'polygon'> {
  const o = points[0] ?? { x: 0, y: 0 };
  return { x: o.x, y: o.y, polygon: points.map((p) => ({ x: p.x - o.x, y: p.y - o.y })) };
}

/** Whether (x, y) is inside the closed shape. */
export function insideShape(points: Pt[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The outline as drawn (back to the first point). */
export function ceilingPath(area: Pick<CeilingArea, 'points'>): Pt[] {
  return area.points.length > 2 ? [...area.points, area.points[0]] : area.points;
}

// ---------------------------------------------------------------------------
// Levels above, and the ceiling at a point
// ---------------------------------------------------------------------------

/** The floor over a map placed at `place`: the next level up that lies over any of it (the thickest, of several), or undefined. */
export function nextFloorUp(place: ChildPlacement, levels: Pick<LevelAbove, 'name' | 'z' | 'place' | 'slabCm'>[]): { cm: number; name: string } | undefined {
  const over = levels.filter(({ place: p }) => p.left < place.left + place.width && place.left < p.left + p.width
    && p.top < place.top + place.height && place.top < p.top + p.height);
  const next = over.sort((a, b) => a.z - b.z || b.slabCm - a.slabCm)[0];
  return next && { cm: next.slabCm, name: next.name };
}

/** Another map whose floor can be this map's ceiling, placed on the shared parent. */
export interface LevelAbove {
  name: string;
  z: number;
  map: TmjMap;
  /** Its heights; null (a floor plan level without elevation) for a flat floor. */
  patch: HeightPatch | null;
  /** A floor plan level: the height of its floor (cm above the plan's ground), which `patch` adds to. It only covers its filled cells. */
  baseCm?: number;
  /** Where it sits on the parent (parent cell space). */
  place: ChildPlacement;
  /** Its floor thickness, cm. */
  slabCm: number;
}

/** What the open map's ceilings depend on besides its own data. */
export interface CeilingContext {
  /** The open map's level. */
  z: number;
  /** Where the open map sits on its parent; null when it isn't placed. */
  place: ChildPlacement | null;
  /** Sibling levels above, lowest Z first. */
  above: LevelAbove[];
  /** For maps below ground: the parent, whose heights are the ground above. */
  ground: { name: string; map: TmjMap; patch: HeightPatch } | null;
  /** The floor over the open map, which its level height includes: the next level up's (`name`), or a usual one ('') with none. Absent: the default. */
  floorAbove?: { cm: number; name: string };
  /** The open map is a level of a floor plan: how its plan stacks it. */
  level?: {
    /** The height of its floor, cm above the plan's ground; the map's own heights add to it. */
    baseCm: number;
    /** Headroom under the roof, where no other level is above and nothing else sets one: the level's height less the floor above. */
    roofCm: number;
  };
  /** The buildings (copies of floor plans) on the open map that a point can be in. */
  buildings?: Building[];
}

/** What a building does to the headroom inside it (planCeilings.ts). */
export interface Building {
  /** Its ground floor at open-map pixel (x, y) and the ceiling over it, in cm above the ground it stands on; undefined outside it. */
  ceilingAt: (x: number, y: number) => { floorCm: number; ceiling: Ceiling | null } | undefined;
  /** The building's name, else its plan's. */
  name: string;
  /** Where the ground it stands on is read, map pixels: the middle of its outline. */
  centre: Pt;
}

/** 'open': no ceiling, inside an open ceiling (both heights are OPEN_SKY). */
export type CeilingSource = 'level' | 'ground' | 'map' | 'object' | 'roof' | 'open';

export interface Ceiling {
  /** Ceiling height, cm (absolute). */
  cm: number;
  /** Ceiling above the floor, cm. */
  headroomCm: number;
  source: CeilingSource;
  /** The level, parent or ceiling object it comes from ('' for the map's own headroom or an unnamed object). */
  name: string;
  /** The building it's in, on the map the building stands on. */
  building?: string;
}

/** A context with nothing outside the map (a map not in a world set, or a root). */
export const NO_CEILING_CONTEXT: CeilingContext = { z: 0, place: null, above: [], ground: null };

/** Parent cell-space point under open-map pixel (x, y). */
function _onParent(map: TmjMap, place: ChildPlacement, x: number, y: number): { u: number; v: number } {
  const { u, v } = pixelToCell(map, x, y);
  return { u: place.left + u / place.scale, v: place.top + v / place.scale };
}

const _filled = new WeakMap<TmjMap['layers'], Uint8Array>();

/** Whether a cell of a floor plan's level has a tile on any layer, shown or not (as its outline is traced). */
export function cellFilled(map: TmjMap, u: number, v: number): boolean {
  const col = Math.floor(u), row = Math.floor(v);
  if (col < 0 || row < 0 || col >= map.width || row >= map.height) return false;
  let cells = _filled.get(map.layers);
  if (!cells) {
    cells = new Uint8Array(map.width * map.height);
    for (const layer of map.layers) if (isTileLayer(layer)) layer.data.forEach((gid, i) => { if (gid) cells![i] = 1; });
    _filled.set(map.layers, cells);
  }
  return cells[row * map.width + col] === 1;
}

/** The floor at a map pixel, cm: the map's heights, on the level's own floor for a floor plan's; null when it has neither. */
export function floorAt(map: TmjMap, patch: HeightPatch | null, ctx: CeilingContext, x: number, y: number): number | null {
  if (!patch) return ctx.level ? ctx.level.baseCm : null;
  return heightAt(map, patch, x, y) + (ctx.level?.baseCm ?? 0);
}

/** The level-above or ground ceiling at open-map pixel (x, y), or null. `open`: there's no ground over it. */
function _outsideCeiling(map: TmjMap, ctx: CeilingContext, x: number, y: number, open: boolean): Omit<Ceiling, 'headroomCm'> | null {
  if (!ctx.place) return null;
  const p = _onParent(map, ctx.place, x, y);
  // Over a cellar with no ground floor above it is the ground, whatever overhangs that
  const underground = !!ctx.level && ctx.z < 0 && !open;
  let z: number | null = null;
  let best: Omit<Ceiling, 'headroomCm'> | null = null;
  for (const lvl of ctx.above) {
    if (z !== null && lvl.z !== z) break; // only the next level up that covers the spot
    if (underground && lvl.z > 0) break;
    const lu = (p.u - lvl.place.left) * lvl.place.scale, lv = (p.v - lvl.place.top) * lvl.place.scale;
    if (lu < 0 || lv < 0 || lu > lvl.map.width || lv > lvl.map.height) continue;
    if (lvl.baseCm !== undefined && !cellFilled(lvl.map, lu, lv)) continue;
    const at = cellToPixel(lvl.map, lu, lv);
    const cm = (lvl.patch ? heightAt(lvl.map, lvl.patch, at.x, at.y) : 0) + (lvl.baseCm ?? 0) - lvl.slabCm;
    z = lvl.z;
    if (!best || cm < best.cm) best = { cm, source: 'level', name: lvl.name };
  }
  if (best) return best;
  if (ctx.ground && ctx.z < 0 && !open) {
    const at = cellToPixel(ctx.ground.map, p.u, p.v);
    return { cm: heightAt(ctx.ground.map, ctx.ground.patch, at.x, at.y), source: 'ground', name: ctx.ground.name };
  }
  if (underground) return { cm: -floorAboveCm(ctx), source: 'ground', name: '' };
  return null;
}

/**
 * The ceiling over open-map pixel (x, y) with floor `floorCm`, or null for open sky (and for a
 * floor plan level's empty cells, which aren't in the building). Inside an open ceiling with
 * nothing over it, one of source 'open'.
 * `headroomCm` is the map's own headroom (mapHeadroomCm).
 */
export function ceilingAt(
  map: TmjMap, floorCm: number, ctx: CeilingContext, areas: CeilingArea[], headroomCm: number | null, x: number, y: number,
): Ceiling | null {
  if (ctx.level) {
    const { u, v } = pixelToCell(map, x, y);
    if (!cellFilled(map, u, v)) return null; // not in the building
  }
  const shifts = areas.length ? reachShifts(map) : [];
  // Inside ceiling objects the lowest of theirs replaces the map's own headroom; an open one is higher than any
  let own: { cm: number; source: CeilingSource; name: string } | null = null, open = false;
  for (const a of areas) {
    if (!shifts.some((s) => insideShape(a.points, x + s, y))) continue;
    const isOpen = a.headroomCm === OPEN_SKY;
    open ||= isOpen;
    if (!own || floorCm + a.headroomCm < own.cm) own = { cm: floorCm + a.headroomCm, source: isOpen ? 'open' : 'object', name: a.name };
  }
  if (!own && headroomCm !== null) own = { cm: floorCm + headroomCm, source: 'map', name: '' };
  let best = _outsideCeiling(map, ctx, x, y, open);
  if (own && (!best || own.cm < best.cm)) best = own;
  if (!best && ctx.level) best = { cm: floorCm + ctx.level.roofCm, source: 'roof', name: '' };
  if (!best) return null;
  const b: Omit<Ceiling, 'headroomCm'> = best;
  return { ...b, cm: Math.round(b.cm), headroomCm: Math.round(b.cm - floorCm) };
}

/** What sets a ceiling, for readouts: "floor of 'Inn upper'", "ceiling shape 'Low passage'", "roof of 'House A'"… */
export function describeCeiling(c: Pick<Ceiling, 'source' | 'name' | 'building'>): string {
  if (c.building !== undefined) return c.source === 'roof' ? `roof of '${c.building}'` : `in '${c.building}', ${describeCeiling({ source: c.source, name: c.name })}`;
  switch (c.source) {
    case 'level': return `floor of '${c.name}'`;
    case 'ground': return c.name ? `ground of '${c.name}'` : 'the ground';
    case 'roof': return 'roof';
    case 'map': return "this map's level height";
    case 'open': return c.name ? `open ceiling '${c.name}'` : 'open ceiling';
    default: return c.name ? `ceiling shape '${c.name}'` : 'ceiling shape';
  }
}

/** The building a map pixel is in (the topmost), or null. */
export function buildingAt(ctx: CeilingContext, x: number, y: number): { building: Building; floorCm: number; ceiling: Ceiling | null } | null {
  for (let i = (ctx.buildings?.length ?? 0) - 1; i >= 0; i--) {
    const building = ctx.buildings![i], found = building.ceilingAt(x, y);
    if (found) return { building, floorCm: found.floorCm, ceiling: found.ceiling && { ...found.ceiling, building: building.name } };
  }
  return null;
}

/**
 * The ceiling at a map pixel, with the floor from the map's heights (`patch`). Inside a building
 * the floor is its ground floor's, and the ceiling is the building's own or the map's over it,
 * whichever is lower: a patio with no roof in a cave is under the cave's. It's in absolute cm when the
 * ground the building stands on is known (the map has heights), else above that ground. Null for open sky,
 * or when there's no telling (a map without heights, outside buildings).
 */
export function ceilingAtPixel(
  map: TmjMap, patch: HeightPatch | null, ctx: CeilingContext, areas: CeilingArea[], x: number, y: number, own = mapHeadroomCm(map, ctx),
): Ceiling | null {
  const floor = floorAt(map, patch, ctx, x, y);
  // Without heights, how the floor lies to other maps isn't known: only this map's own ceilings count
  const over = floor === null ? ceilingAt(map, 0, NO_CEILING_CONTEXT, areas, own, x, y) : ceilingAt(map, floor, ctx, areas, own, x, y);
  const inside = buildingAt(ctx, x, y);
  if (!inside) return over;
  const { centre } = inside.building, ground = patch ? heightAt(map, patch, centre.x, centre.y) : 0;
  const within = inside.ceiling && { ...inside.ceiling, cm: inside.ceiling.cm + ground };
  if (!over || over.source === 'open' || (within && within.cm <= over.cm)) return within;
  return { ...over, headroomCm: Math.round(over.cm - ground - inside.floorCm) };
}

/** Whether a map has any headroom to show: heights (levels above, the ground), a floor plan's levels, buildings, or ceilings of its own. */
export function hasHeadroom(map: TmjMap, patch: HeightPatch | null, ctx: CeilingContext): boolean {
  return patch !== null || !!ctx.level || !!ctx.buildings || mapHeadroomCm(map, ctx) !== null || readCeilings(map).length > 0;
}

/**
 * Whether a spot without a ceiling is worth calling "open sky": on a level off the ground whose
 * floor is known. Without heights there's no telling what's over it, and the empty cells of a
 * floor plan's level aren't in the building.
 */
export function openSkyShown(ctx: CeilingContext, patch: HeightPatch | null): boolean {
  return ctx.z !== 0 && !ctx.level && patch !== null;
}

/** Centre of cell (col, row) in map pixels. */
export function cellCentre(map: TmjMap, col: number, row: number): Pt {
  if (map.orientation === 'hexagonal') return hexCenter(hexLayout(map), col, row);
  return { x: (col + 0.5) * map.tilewidth, y: (row + 0.5) * map.tileheight };
}

/** The headroom the overlay compares with: the map's own, or on a floor plan level what its height gives; null: open sky. */
export function usualHeadroomCm(map: TmjMap, ctx: CeilingContext): number | null {
  return mapHeadroomCm(map, ctx) ?? ctx.level?.roofCm ?? null;
}

/** Headroom value for a cell with no ceiling. */
export const OPEN_SKY = Number.POSITIVE_INFINITY;

/**
 * Headroom (cm) at each cell's centre (row-major, width x height), OPEN_SKY where there
 * is no ceiling: what the headroom overlay shades. A floor plan level's empty cells get the
 * usual headroom, so they aren't shaded.
 */
export function headroomGrid(map: TmjMap, patch: HeightPatch | null, ctx: CeilingContext, areas: CeilingArea[]): Float64Array {
  const out = new Float64Array(map.width * map.height);
  const own = mapHeadroomCm(map, ctx), none = ctx.level ? usualHeadroomCm(map, ctx)! : OPEN_SKY;
  for (let row = 0; row < map.height; row++) {
    for (let col = 0; col < map.width; col++) {
      const c = cellCentre(map, col, row);
      const ceiling = ceilingAtPixel(map, patch, ctx, areas, c.x, c.y, own);
      out[row * map.width + col] = ceiling ? ceiling.headroomCm : none;
    }
  }
  return out;
}

/**
 * How a cell's headroom compares with the map's own: 0 the same, -1 lower, +1 higher
 * (or open sky where the map has a headroom). Maps without one compare with open sky.
 */
export function headroomDifference(headroom: number, own: number | null): -1 | 0 | 1 {
  const base = own ?? OPEN_SKY;
  if (headroom === base) return 0;
  if (headroom === OPEN_SKY) return 1;
  if (base === OPEN_SKY) return -1;
  if (Math.abs(headroom - base) <= HEADROOM_TOLERANCE_CM) return 0;
  return headroom < base ? -1 : 1;
}
