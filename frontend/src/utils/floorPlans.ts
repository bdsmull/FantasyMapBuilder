/**
 * Floor plans (#86): naming levels, and making a new level's map.
 *
 * The editor and the API name a level `<plan>@<z>` (`House A@0`, `House A@-1`) wherever they
 * name a map, so every tool, save and height edit works on a level as on any map. `@` is
 * never in a map name.
 */
import type { TmjMap } from '../types/tmj';
import type { FloorPlan, FloorPlanLevel } from '../types/floorPlan';

/** Separates a plan's name from a level's z in a level's map name. */
export const LEVEL_SEP = '@';
const _LEVEL_RE = /^(.+)@(-?\d{1,3})$/;

/** A level's map name. */
export function levelMapName(plan: string, z: number): string {
  return `${plan}${LEVEL_SEP}${z}`;
}

/** `{ plan, z }` for a level's map name; null for a map. */
export function parseLevelMapName(name: string | null | undefined): { plan: string; z: number } | null {
  const m = name ? _LEVEL_RE.exec(name) : null;
  return m ? { plan: m[1], z: Number(m[2]) } : null;
}

/** "Level 0 (Ground)", "Level −1": how a level is named in the editor. */
export function levelTitle(level: FloorPlanLevel): string {
  const z = level.z < 0 ? `−${-level.z}` : String(level.z);
  return level.label ? `Level ${z} (${level.label})` : `Level ${z}`;
}

/** How the editor shows a map's name: a level as "House A · Level 0 (Ground)". */
export function describeMapName(name: string, plans: FloorPlan[] = []): string {
  const level = parseLevelMapName(name);
  if (!level) return name;
  const found = plans.find((p) => p.name === level.plan)?.levels.find((l) => l.z === level.z);
  return `${level.plan} · ${levelTitle(found ?? { z: level.z })}`;
}

/** The z for a new level above (or below) a plan's levels. */
export function nextLevelZ(plan: FloorPlan, direction: 'above' | 'below'): number {
  const zs = plan.levels.map((l) => l.z);
  if (zs.length === 0) return 0;
  return direction === 'above' ? Math.max(...zs) + 1 : Math.min(...zs) - 1;
}

/**
 * A new level's map from another level of the plan: the same size, scale, units and tilesets,
 * and the same layers, empty. Heights are not copied.
 */
export function blankLevelFrom(map: TmjMap): TmjMap {
  return {
    ...map,
    properties: (map.properties ?? []).filter((p) => p.name !== 'heights'),
    nextobjectid: 1,
    layers: map.layers.map((layer) => (layer.type === 'tilelayer'
      ? { ...layer, data: new Array(layer.data.length).fill(0) }
      : layer.type === 'objectgroup' ? { ...layer, objects: [] } : layer)),
  };
}
