/**
 * Floor plan copies in the world (#86): where a spot of a plan is for each copy of it, which
 * copy a spot is in, and each copy's seed. Specified in docs/world-coordinates.md; this is the
 * reference for the client libraries (clients/python, clients/godot), which mirror it.
 *
 * A plan's own coordinates are meters from the centre of level 0, x east and y north. A copy puts
 * them in the world unstretched: mirrored, turned, then moved to where its origin is. (On a hex map,
 * whose pixels don't cover the same distance across and down, the drawn outline is an approximation.)
 */
import { isObjectLayer } from '../types/tmj';
import type { FloorPlan, PlanPoint } from '../types/floorPlan';
import { insideShape } from './ceilings';
import { pixelsPerMeter } from './lines';
import type { Pt } from './lines';
import { normalFacing } from './locations';
import { hasOutline, otherProperties, readCopy } from './planCopies';
import type { PlanCopy } from './planCopies';
import { shapeArea } from './regions';
import { pixelToWorld, wrapDelta } from './worldCoords';
import type { MapFrame, WorldMapSource } from './worldCoords';
import { cellToPixel, pixelToCell } from './worldSurface';

export interface PlacedCopy extends PlanCopy {
  id: number;
  map: string;
  layer: string;
  /** The building's own name; '' when it goes by its plan's. */
  name: string;
  /** The plan's origin, in map pixels. */
  x: number;
  y: number;
  /** The same in world meters; null when the map isn't placed. */
  world: PlanPoint | null;
  /** The copy's own seed, the same however many others there are: `<map>#<id>`. */
  seed: string;
  properties: Record<string, unknown>;
  /** The object's own corners, in plan meters: its outline when the plan is missing. */
  corners: PlanPoint[];
}

/** A map's copies, in layer order then object order; every object layer counts, shown or hidden. */
export function placedCopies(name: string, { map, mpu }: WorldMapSource, frame: MapFrame | null): PlacedCopy[] {
  const ppm = pixelsPerMeter(map, mpu)!;
  return map.layers.flatMap((layer) => (isObjectLayer(layer) ? layer.objects : []).flatMap((o): PlacedCopy[] => {
    const copy = readCopy(o);
    if (!copy) return [];
    const w = frame && pixelToWorld(frame, map, o.x, o.y);
    return [{
      ...copy, rotation: normalFacing(copy.rotation), id: o.id, map: name, layer: layer.name, name: o.name, x: o.x, y: o.y,
      world: w && [w.x, w.y], seed: `${name}#${o.id}`,
      properties: Object.fromEntries(otherProperties(o).map((p) => [p.name, p.value])),
      corners: o.polygon!.map((p) => [(copy.mirror ? -p.x : p.x) / ppm, -p.y / ppm]),
    }];
  }));
}

/** Plan meters -> world meters, for one copy; null when its map isn't placed. */
export function planToWorld(copy: PlacedCopy, east: number, north: number): PlanPoint | null {
  if (!copy.world) return null;
  const a = (copy.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), e = copy.mirror ? -east : east;
  return [copy.world[0] + e * c + north * s, copy.world[1] + north * c - e * s];
}

/** World meters -> plan meters, for one copy. On a world that wraps (`circumference`) any x does. */
export function worldToPlan(copy: PlacedCopy, x: number, y: number, circumference: number | null): PlanPoint | null {
  if (!copy.world) return null;
  const a = (copy.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const dx = wrapDelta(copy.world[0], x, circumference), dy = y - copy.world[1];
  const e = dx * c - dy * s;
  return [copy.mirror ? -e : e, dx * s + dy * c];
}

/**
 * Where the ground a copy stands on is read: the middle of its outline's largest piece (of its own
 * corners when the plan is missing), in world meters. The levels are stacked from there (planCeilings.ts).
 */
export function copyGroundPoint(copy: PlacedCopy, plan: FloorPlan | undefined): PlanPoint | null {
  const ring = plan && hasOutline(plan) ? plan.outline![0].outer : copy.corners;
  const middle = (i: 0 | 1) => (Math.min(...ring.map((p) => p[i])) + Math.max(...ring.map((p) => p[i]))) / 2;
  return planToWorld(copy, middle(0), middle(1));
}

/** A direction on the plan (degrees clockwise from north), as it is in the world. */
export const facingInWorld = (copy: PlacedCopy, facing: number): number => normalFacing((copy.mirror ? -facing : facing) + copy.rotation);

/**
 * Plan meters per unit of a level's cell space, across and down. Hexes are closer together one way
 * than the other: one scale both ways (the mean, as pixelsPerMeter) lets them keep their shape, so
 * a hex building looks as drawn and fits the hexes of a map at the same scale.
 */
export function planUnit({ map, mpu }: WorldMapSource): { across: number; down: number } {
  if (map.orientation !== 'hexagonal') return { across: mpu, down: mpu };
  const ppm = pixelsPerMeter(map, mpu)!, a = cellToPixel(map, 0, 0), b = cellToPixel(map, 1, 1);
  return { across: Math.abs(b.x - a.x) / ppm, down: Math.abs(b.y - a.y) / ppm };
}

/** A level's pixel -> plan meters: every level is centred on the plan's origin. */
export function levelToPlan(level: WorldMapSource, x: number, y: number): PlanPoint {
  const { map } = level, { across, down } = planUnit(level), { u, v } = pixelToCell(map, x, y);
  return [(u - map.width / 2) * across, (map.height / 2 - v) * down];
}

/** Plan meters -> a level's pixel (which may lie off it). */
export function planToLevel(level: WorldMapSource, east: number, north: number): { x: number; y: number } {
  const { map } = level, { across, down } = planUnit(level);
  return cellToPixel(map, east / across + map.width / 2, map.height / 2 - north / down);
}

const _points = (ring: PlanPoint[]): Pt[] => ring.map(([x, y]) => ({ x, y }));
const _total = (rings: Pt[][]) => rings.reduce((sum, ring) => sum + shapeArea(ring), 0);

/**
 * The copies whose outline holds a world point, and where it is on the plan: the smallest outline
 * first, equal ones in drawing order. A courtyard isn't in the building; an outbuilding is.
 */
export function copiesAt(
  copies: PlacedCopy[], plans: FloorPlan[], x: number, y: number, circumference: number | null,
): { copy: PlacedCopy; plan: PlanPoint }[] {
  const byName = new Map(plans.map((p) => [p.name, p]));
  const found = copies.flatMap((copy) => {
    const plan = worldToPlan(copy, x, y, circumference);
    if (!plan) return [];
    const known = byName.get(copy.plan);
    const pieces = known && hasOutline(known) ? known.outline! : [{ outer: copy.corners, holes: [] }];
    const outer = pieces.map((p) => _points(p.outer)), holes = pieces.flatMap((p) => p.holes.map(_points));
    if ([...outer, ...holes].filter((ring) => insideShape(ring, plan[0], plan[1])).length % 2 === 0) return [];
    return [{ copy, plan, area: _total(outer) - _total(holes) }];
  });
  return found.sort((a, b) => a.area - b.area).map(({ copy, plan }) => ({ copy, plan }));
}
