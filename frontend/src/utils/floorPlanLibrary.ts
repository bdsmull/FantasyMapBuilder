/**
 * Changing the floor plan library (#86): creating plans and levels, renaming and deleting.
 * Each change reloads the library in the world set store, and keeps the open map's name
 * right when it's a level. (The server keeps each plan's levels and outline as levels are
 * saved: server/floorplans.py.)
 */
import { useMapStore } from '../store/mapStore';
import { useWorldSetStore } from '../store/worldSetStore';
import {
  addFloorPlanLevel, deleteFloorPlan as apiDeleteFloorPlan, deleteMap, renameFloorPlan as apiRenameFloorPlan,
  saveFloorPlan, saveMap,
} from '../api/client';
import type { TmjMap } from '../types/tmj';
import type { FloorPlan } from '../types/floorPlan';
import { levelMapName, parseLevelMapName } from './floorPlans';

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
 * changes, it's saved first, as it may move. Returns the new level's map name.
 */
export async function addLevel(planName: string, nextTo: number, side: 'above' | 'below'): Promise<string> {
  const ws = activeWorldSet();
  if (openIs(planName) && useMapStore.getState().isDirty) await useMapStore.getState().saveMapToServer();
  const z = await addFloorPlanLevel(ws, planName, nextTo, side);
  await reload();
  return levelMapName(planName, z);
}

/** Change a plan's name, type and level labels. A new name renames its folder. */
export async function editFloorPlan(planName: string, changes: { name: string; type: string; labels: Record<number, string> }): Promise<void> {
  const ws = activeWorldSet();
  let plan = planNamed(planName);
  const newName = changes.name.trim();
  if (newName && newName !== plan.name) {
    plan = await apiRenameFloorPlan(ws, plan.name, newName);
    const open = useMapStore.getState();
    const level = parseLevelMapName(open.mapName);
    if (open.mapWorldSet === ws && level?.plan === planName) useMapStore.setState({ mapName: levelMapName(newName, level.z) });
  }
  await saveFloorPlan(ws, {
    ...plan,
    type: changes.type.trim() || undefined,
    levels: plan.levels.map((l) => ({ z: l.z, label: changes.labels[l.z]?.trim() || undefined })),
  });
  await reload();
}

/** Whether the open map is one of the plan's levels (or the given level). */
function openIs(planName: string, z?: number): boolean {
  const open = useMapStore.getState();
  const level = parseLevelMapName(open.mapName);
  return open.mapWorldSet === useWorldSetStore.getState().activeWorldSetName
    && level?.plan === planName && (z === undefined || level.z === z);
}

/** Delete a plan and its levels; closes the open map if it's one of them. */
export async function deleteFloorPlan(planName: string): Promise<void> {
  const ws = activeWorldSet();
  if (openIs(planName)) useMapStore.getState().closeMap();
  await apiDeleteFloorPlan(ws, planName);
  await reload();
}

/** Delete one level (not level 0, which gives the outline); closes it if it's open. */
export async function deleteLevel(planName: string, z: number): Promise<void> {
  if (z === 0) throw new Error("Level 0 can't be deleted: it gives the floor plan's outline");
  const ws = activeWorldSet();
  if (openIs(planName, z)) useMapStore.getState().closeMap();
  await deleteMap(ws, levelMapName(planName, z));
  await reload();
}
