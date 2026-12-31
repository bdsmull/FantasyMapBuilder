/**
 * Heights and headroom of floor plans (#86, phase 5).
 *
 * Level 0's floor is on the ground the building stands on, and the others are stacked from it: each
 * level's **height** is from its floor to the next one's, the plan's **story height** unless it has
 * its own (a low cellar, a tall lobby). A level's elevation, if it has any, is relative to its floor, so a step up to a stage is +0.5 m on any level, and adding a level
 * in between moves those above without changing them.
 *
 * The ceiling over a spot is the floor of the next level up that has something there, less that
 * level's floor thickness; where none does (the top floor, a wing with fewer floors), the roof, the
 * level's height up less a floor; over a cellar, the ground less a floor. Ceiling shapes and a level's own
 * headroom work as on any map.
 *
 * On the map a building stands on, the headroom inside it is its level 0's.
 */
import type { FloorPlan } from '../types/floorPlan';
import type { TmjMap } from '../types/tmj';
import { isObjectLayer } from '../types/tmj';
import type { HeightPatch } from './heightGrid';
import { NO_CEILING_CONTEXT, ceilingAtPixel, cellFilled, floorAt, headroomUnder, readCeilings, usualSlabCm } from './ceilings';
import type { Building, CeilingContext } from './ceilings';
import { levelTitle } from './floorPlans';
import { copyCentre, readCopy } from './planCopies';
import type { ChildPlacement } from './worldSurface';
import { cellToPixel } from './worldSurface';
import { reachShifts } from './worldWrap';

/** A story when the plan doesn't set one. */
export const DEFAULT_STORY_CM = 300;

/** A height in meters as cm; null when it isn't one. */
const _cm = (m: unknown): number | null => (typeof m === 'number' && Number.isFinite(m) && m > 0 ? Math.round(m * 100) : null);

/** From one level's floor to the next, cm, for the plan's levels without a height of their own. */
export function storyCm(plan: Pick<FloorPlan, 'storyM'> | undefined): number {
  return _cm(plan?.storyM) ?? DEFAULT_STORY_CM;
}

/** What stacks a plan's levels. */
export type LevelHeights = Pick<FloorPlan, 'storyM' | 'levels'>;

/** From level z's floor to the next one's, cm: its own height, or the plan's story height. */
export function levelHeightCm(plan: LevelHeights, z: number): number {
  return _cm(plan.levels.find((l) => l.z === z)?.heightM) ?? storyCm(plan);
}

/** Level z's floor, cm above the ground the building stands on: the heights of the levels between it and the ground. */
export function levelFloorCm(plan: LevelHeights, z: number): number {
  let cm = 0;
  for (let i = 0; i < z; i++) cm += levelHeightCm(plan, i);
  for (let i = -1; i >= z; i--) cm -= levelHeightCm(plan, i);
  return cm;
}

/** The thickness of level z's floor, cm: its own, else the usual. */
export function levelSlabCm(plan: LevelHeights, z: number, worldSetSlabM?: number): number {
  return usualSlabCm(plan.levels.find((l) => l.z === z)?.slabM ?? worldSetSlabM);
}

/** A level's map, read to work out ceilings. */
export interface PlanLevel {
  z: number;
  label?: string;
  map: TmjMap;
  mpu: number;
  /** Its heights, or null when it's flat. */
  patch: HeightPatch | null;
}

/** Where a level sits, in plan meters (one "parent cell" is a meter): centred on the plan's origin. */
function _place({ map, mpu }: Pick<PlanLevel, 'map' | 'mpu'>): ChildPlacement {
  const width = map.width * mpu, height = map.height * mpu;
  return { left: -width / 2, top: -height / 2, width, height, scale: 1 / mpu, band: 0 };
}

/** What the ceilings of a level of `plan` depend on: its place in the stack and the levels above. */
export function levelCeilings(own: Pick<PlanLevel, 'z' | 'map' | 'mpu'>, levels: PlanLevel[], plan: LevelHeights, worldSetSlabM?: number): CeilingContext {
  const next = plan.levels.find((l) => l.z === own.z + 1);
  const floorAbove = { cm: levelSlabCm(plan, own.z + 1, worldSetSlabM), name: next ? levelTitle(next) : '' };
  return {
    ...NO_CEILING_CONTEXT,
    z: own.z,
    place: _place(own),
    above: levels.filter((l) => l.z > own.z).sort((a, b) => a.z - b.z).map((l) => ({
      name: levelTitle(l), z: l.z, map: l.map, patch: l.patch, baseCm: levelFloorCm(plan, l.z), slabCm: levelSlabCm(plan, l.z, worldSetSlabM), place: _place(l),
    })),
    level: { baseCm: levelFloorCm(plan, own.z), roofCm: headroomUnder(levelHeightCm(plan, own.z), floorAbove.cm) },
    floorAbove,
  };
}

/** The buildings on a map: its copies of the plans in `plans` (by name, with their levels). `ppm`: its pixels per meter. */
export function buildingsOn(map: TmjMap, ppm: number, plans: Map<string, { plan: FloorPlan; levels: PlanLevel[] }>, worldSetSlabM?: number): Building[] {
  const shifts = reachShifts(map);
  const ground = new Map([...plans].flatMap(([name, { plan, levels }]) => {
    const level = levels.find((l) => l.z === 0);
    if (!level) return [];
    const ctx = levelCeilings(level, levels, plan, worldSetSlabM);
    return [[name, { level, ctx, areas: readCeilings(level.map) }] as const];
  }));
  return map.layers.flatMap((layer) => (isObjectLayer(layer) ? layer.objects : []).flatMap((o): Building[] => {
    const copy = readCopy(o), at = copy && ground.get(copy.plan);
    if (!copy || !at) return [];
    const { level, ctx, areas } = at;
    const a = (copy.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const reach = (Math.hypot(level.map.width, level.map.height) / 2) * level.mpu * ppm;
    return [{
      name: o.name || copy.plan,
      centre: copyCentre(o),
      ceilingAt: (x, y) => {
        for (const shift of shifts) {
          const dx = x + shift - o.x, dy = y - o.y;
          if (Math.hypot(dx, dy) > reach) continue;
          const across = (dx * c + dy * s) / ppm, down = (dy * c - dx * s) / ppm; // turned back, in meters
          const u = (copy.mirror ? -across : across) / level.mpu + level.map.width / 2, v = down / level.mpu + level.map.height / 2;
          if (!cellFilled(level.map, u, v)) continue;
          const p = cellToPixel(level.map, u, v);
          return { floorCm: floorAt(level.map, level.patch, ctx, p.x, p.y)!, ceiling: ceilingAtPixel(level.map, level.patch, ctx, areas, p.x, p.y) };
        }
        return undefined;
      },
    }];
  }));
}
