/**
 * Changing the floor plan library (#86): creating plans and levels, renaming and deleting.
 * Each change reloads the library in the world set store, and keeps the open map's name
 * right when it's a level. (The server keeps each plan's levels and outline as levels are
 * saved: server/floorplans.py.)
 */
import { useMapStore } from '../store/mapStore';
import { useWorldSetStore } from '../store/worldSetStore';
import {
  addFloorPlanLevel, copyFloorPlan, deleteFloorPlan as apiDeleteFloorPlan, deleteFloorPlanLevel, renameFloorPlan as apiRenameFloorPlan,
  saveFloorPlan, saveMap,
} from '../api/client';
import type { LevelMoves } from '../api/client';
import { HEIGHTS_PROPERTY, heightsPropertyValue } from './heightGrid';
import type { TmjMap } from '../types/tmj';
import type { FloorPlan, FloorPlanLevel } from '../types/floorPlan';
import { isObjectLayer } from '../types/tmj';
import { levelMapName, parseLevelMapName } from './floorPlans';
import { copyProperties, planOf, readCopy } from './planCopies';
import { renameMaps } from './mapHistory';

function activeWorldSet(): string {
  const name = useWorldSetStore.getState().activeWorldSetName;
  if (!name) throw new Error('No active world set');
  return name;
}

function planNamed(name: string): FloorPlan {
  const plan = useWorldSetStore.getState().floorPlans.find((p) => p.name === name);
  if (!plan) throw new Error(`No floor plan named "${name}"`);
  return plan;
}

const reload = () => useWorldSetStore.getState().loadFloorPlans();

/** Create a plan with its level 0 (`level0`, already built). Returns level 0's map name. */
export async function createFloorPlan(name: string, type: string, level0: TmjMap): Promise<string> {
  const ws = activeWorldSet();
  if (useWorldSetStore.getState().floorPlans.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`A floor plan named "${name}" already exists`);
  }
  await saveFloorPlan(ws, { name, type: type || undefined, levels: [] });
  await saveMap(ws, levelMapName(name, 0), level0);
  await reload();
  return levelMapName(name, 0);
}

/**
 * Add a level above or below level `nextTo` (levels beyond it move a step away from level 0),
 * starting with its neighbour's terrain. When one of the plan's levels is open with unsaved
 * changes, it's saved first, as the new level opens in its place. Returns the new level's map name.
 */
export async function addLevel(planName: string, nextTo: number, side: 'above' | 'below'): Promise<string> {
  const ws = activeWorldSet();
  if (openIs(planName) && useMapStore.getState().isDirty) await useMapStore.getState().saveMapToServer();
  const { z, moved } = await addFloorPlanLevel(ws, planName, nextTo, side);
  followMoves(ws, planName, moved);
  await reload();
  return levelMapName(planName, z);
}

/** Change a plan's name, type, story height (meters; undefined: the default), and its levels' labels, own heights and floor thicknesses (meters). A new name renames its folder. */
export async function editFloorPlan(planName: string, changes: { name: string; type: string; storyM?: number; labels: Record<number, string>; heights?: Record<number, number | undefined>; slabs?: Record<number, number | undefined> }): Promise<void> {
  const ws = activeWorldSet();
  let plan = planNamed(planName);
  const newName = changes.name.trim();
  if (newName && newName !== plan.name) {
    plan = await apiRenameFloorPlan(ws, plan.name, newName);
    renameMaps(ws, (m) => (parseLevelMapName(m)?.plan === planName ? levelMapName(newName, parseLevelMapName(m)!.z) : undefined));
    const level = parseLevelMapName(useMapStore.getState().mapName);
    if (level && openIs(planName)) renameOpenLevel(levelMapName(newName, level.z));
    if (useMapStore.getState().mapWorldSet === ws) useMapStore.getState().renamePlanCopies(planName, newName);
  }
  await saveFloorPlan(ws, {
    ...plan,
    type: changes.type.trim() || undefined,
    storyM: changes.storyM,
    levels: plan.levels.map((l) => ({
      z: l.z, label: changes.labels[l.z]?.trim() || undefined, heightM: changes.heights ? changes.heights[l.z] : l.heightM,
      slabM: changes.slabs ? changes.slabs[l.z] : l.slabM,
    })),
  });
  await reload();
}

let _lastMeasure: Promise<void> = Promise.resolve();

/**
 * Change one level's own height or floor thickness (meters; undefined: the usual), as the Height
 * tool does. One at a time: a plan is saved whole, so each starts from what the last one saved.
 */
export async function setLevelMeasure(planName: string, z: number, change: Pick<FloorPlanLevel, 'heightM'> | Pick<FloorPlanLevel, 'slabM'>): Promise<void> {
  const ws = activeWorldSet();
  const done = _lastMeasure.catch(() => undefined).then(async () => {
    if (activeWorldSet() !== ws) throw new Error('Another world set was opened first');
    const plan = planNamed(planName);
    await saveFloorPlan(ws, { ...plan, levels: plan.levels.map((l) => (l.z === z ? { ...l, ...change } : l)) });
    await reload();
  });
  _lastMeasure = done;
  return done;
}

/**
 * Make a copy on the open map unique: its plan is copied under `newName`, and it becomes a
 * copy of that one (an undo step; the new plan stays in the library).
 */
export async function makeUnique(objectId: number, newName: string): Promise<void> {
  const ws = activeWorldSet();
  const name = newName.trim();
  const find = () => useMapStore.getState().mapData?.layers.flatMap((l) => (isObjectLayer(l) ? l.objects : [])).find((o) => o.id === objectId);
  const plan = find() && planOf(find()!);
  if (!plan) throw new Error('No copy selected');
  if (!name) throw new Error('A new name is required');
  if (useWorldSetStore.getState().floorPlans.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`A floor plan named "${name}" already exists`);
  }
  await copyFloorPlan(ws, plan, name);
  await reload();
  const object = find();
  if (object) useMapStore.getState().updateShape(objectId, { copy: { properties: copyProperties(name, readCopy(object)!.mirror, object.properties) } });
}

/** Whether the open map is one of the plan's levels (or the given level). */
function openIs(planName: string, z?: number): boolean {
  const open = useMapStore.getState();
  const level = parseLevelMapName(open.mapName);
  return open.mapWorldSet === useWorldSetStore.getState().activeWorldSetName
    && level?.plan === planName && (z === undefined || level.z === z);
}

/** Give the open level its new name, keeping its unsaved changes and undo steps. Its heights file is named after it. */
function renameOpenLevel(name: string): void {
  useMapStore.setState((state) => ({
    mapName: name,
    mapData: state.mapData && {
      ...state.mapData,
      ...(state.mapData.properties ? {
        properties: state.mapData.properties.map((p) => (p.name === HEIGHTS_PROPERTY ? { ...p, value: heightsPropertyValue(name) } : p)),
      } : {}),
    },
  }));
}

/**
 * After a plan's levels were renumbered: the open level, if it's one of them, stays open under
 * its new number, and the map history follows them. `gone`: a level deleted.
 */
function followMoves(ws: string, planName: string, moved: LevelMoves, gone?: number): void {
  renameMaps(ws, (m) => {
    const l = parseLevelMapName(m);
    if (l?.plan !== planName) return undefined;
    return l.z === gone ? null : moved[l.z] !== undefined ? levelMapName(planName, moved[l.z]) : undefined;
  });
  const level = parseLevelMapName(useMapStore.getState().mapName);
  if (level && openIs(planName) && moved[level.z] !== undefined) renameOpenLevel(levelMapName(planName, moved[level.z]));
}

/** Delete a plan and its levels; closes the open map if it's one of them. */
export async function deleteFloorPlan(planName: string): Promise<void> {
  const ws = activeWorldSet();
  if (openIs(planName)) useMapStore.getState().closeMap();
  await apiDeleteFloorPlan(ws, planName);
  renameMaps(ws, (m) => (parseLevelMapName(m)?.plan === planName ? null : undefined));
  await reload();
}

/**
 * Delete one level (not level 0, which gives the outline); closes it if it's open. The levels
 * beyond it move a step towards level 0.
 */
export async function deleteLevel(planName: string, z: number): Promise<void> {
  if (z === 0) throw new Error("Level 0 can't be deleted: it gives the floor plan's outline");
  const ws = activeWorldSet();
  if (openIs(planName, z)) useMapStore.getState().closeMap();
  followMoves(ws, planName, await deleteFloorPlanLevel(ws, levelMapName(planName, z)), z);
  await reload();
}
