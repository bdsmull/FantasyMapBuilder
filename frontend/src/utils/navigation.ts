/**
 * Shared navigation utility — the single entry point for switching the
 * loaded map in response to user actions (hierarchy panel click, canvas
 * footprint click, status bar breadcrumb, etc.).
 *
 * This utility does NOT prompt the user. The caller is responsible for
 * showing any "Save / Discard / Cancel" dialog and passing the resulting
 * decision via the `saveFirst` option. If the current map is not dirty,
 * `saveFirst` is ignored and the utility jumps straight to load.
 *
 * Uses `useMapStore.getState()` / `useWorldSetStore.getState()` (not React
 * hooks) so it is safe to call from non-React code. This also keeps the two
 * stores free of imports of each other — see phase 3 design decision D-01.
 *
 * World set rule: the open map always belongs to the active world set.
 * Hierarchy navigation stays inside the active world set; switching world
 * sets goes through activateWorldSet(), which closes a map from another one.
 */

import { useMapStore } from '../store/mapStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { useViewStore } from '../store/viewStore';
import { getMap as apiGetMap } from '../api/client';
import type { TmjMap } from '../types/tmj';
import { parseLevelMapName } from './floorPlans';

/** A map to open, and whether it's a floor plan level opened from a mirrored copy (#108). */
export interface OpenTarget { name: string; mirrored?: boolean }

export interface NavigateOptions {
  /**
   * Caller's resolved decision for the dirty-map guard:
   *   true  → save current map to server before loading the new map
   *   false → discard unsaved changes, load directly
   *
   * Ignored when the current map is not dirty.
   */
  saveFirst: boolean;
  /** The map is a floor plan level, opened from a copy that's mirrored: show it mirrored (#108). */
  mirrored?: boolean;
}

/**
 * Put a map that's been read in the editor. A floor plan level is shown mirrored when it's
 * opened from a mirrored copy. Another level of the plan that's open, opened from the library,
 * is shown the way this one is; anything else is shown as drawn.
 */
function _show(data: TmjMap, name: string, worldSet: string, mirrored: boolean | undefined): void {
  const open = useMapStore.getState(), view = useViewStore.getState();
  const plan = parseLevelMapName(name)?.plan;
  const samePlan = plan !== undefined && open.mapWorldSet === worldSet && parseLevelMapName(open.mapName)?.plan === plan;
  const next = plan !== undefined && (mirrored ?? (samePlan && view.planMirrored));
  if (!samePlan || next !== view.planMirrored) view.setPlanMirrored(next); // else "as drawn" stays as it is
  open.loadMap(data, name, worldSet);
}

/**
 * Navigate to a different map in the active world set. Handles the dirty-map
 * guard by honoring the caller's `saveFirst` decision, then fetches the new
 * map and loads it into `mapStore`.
 *
 * @throws if `saveFirst: true` and `mapStore.saveMapToServer()` rejects —
 *         in that case the new map is NOT loaded (save is a precondition).
 * @throws if no world set is active, or the server `getMap` fetch fails.
 */
export async function navigateToMap(
  name: string,
  options: NavigateOptions,
): Promise<void> {
  // Read a snapshot of the map store. We deliberately do NOT cache this
  // across the awaits below — we only need isDirty right now.
  const { isDirty, saveMapToServer } = useMapStore.getState();

  // Step 1: dirty-map guard
  if (isDirty && options.saveFirst) {
    // Save is a precondition; let errors propagate so the caller knows
    // the navigation did not happen.
    await saveMapToServer();
  }
  // If isDirty is false, saveFirst is ignored.
  // If saveFirst is false (and isDirty is true), we discard by doing nothing here.

  // Step 2: fetch the new map's TMJ payload from the active world set
  const worldSet = useWorldSetStore.getState().activeWorldSetName;
  if (!worldSet) throw new Error('No active world set');
  const data = await apiGetMap(worldSet, name);

  // Step 3: load into the store
  _show(data, name, worldSet, options.mirrored);
}


/**
 * Open a map of any world set (going back to one, say), making its world set active when it
 * isn't. The map is read first, so nothing changes if it can't be; then the open map is saved,
 * or its changes discarded, as `saveFirst` says, and replaced (not closed first, as File → Open).
 * Don't use it to reopen the open map: the copy read would replace its unsaved changes.
 * Returns false, opening nothing, when `stillWanted` says no by then (another map was asked for
 * meanwhile), or when the open map was edited while the new one was being read.
 *
 * @throws if the map can't be read ("HTTP 404: …" when it doesn't exist), or saving fails.
 */
export async function openMapIn(worldSet: string, name: string, options: NavigateOptions & { stillWanted?: () => boolean }): Promise<boolean> {
  const wanted = () => !options.stillWanted || options.stillWanted();
  const wasDirty = useMapStore.getState().isDirty;
  const data = await apiGetMap(worldSet, name);
  if (!wanted()) return false;
  const { isDirty, saveMapToServer } = useMapStore.getState();
  // Edited while the map was being read: those changes weren't asked about
  if (isDirty && !wasDirty && !options.saveFirst) return false;
  if (isDirty && options.saveFirst) await saveMapToServer();
  if (!wanted()) return false;
  if (worldSet !== useWorldSetStore.getState().activeWorldSetName) await useWorldSetStore.getState().setActiveWorldSet(worldSet);
  if (!wanted()) return false;
  _show(data, name, worldSet, options.mirrored);
  return true;
}

/**
 * Open a world set: make it active and open its top map (its first map without a parent),
 * unless one of its maps is already open. A world set with no maps is just made active.
 *
 * @throws as activateWorldSet does (unsaved changes to a map of another world set), or
 *         if the top map can't be loaded.
 */
export async function openWorldSet(name: string): Promise<void> {
  await activateWorldSet(name);
  const { mapData, mapWorldSet } = useMapStore.getState();
  if (mapData && mapWorldSet === name) return; // already showing one of its maps
  const root = useWorldSetStore.getState().activeWorldSet?.nodes.find((n) => n.parentMapName === null);
  if (root) await navigateToMap(root.mapName, { saveFirst: false });
}

/**
 * Make `name` the active world set (or none, for null).
 *
 * Switching to another world set closes a clean map from a different one.
 * Deactivating (null) leaves the open map alone. A map with unsaved changes
 * blocks the switch instead of being discarded silently: the caller shows
 * the error and the user saves or closes the map first.
 *
 * @throws if the open map belongs to another world set and has unsaved changes,
 *         or if the world set can't be loaded (nothing changes in that case).
 */
export async function activateWorldSet(name: string | null): Promise<void> {
  const { mapData, mapName, mapWorldSet, isDirty, closeMap } = useMapStore.getState();
  const leavesOpenMap = mapData !== null && name !== null && mapWorldSet !== name;
  if (leavesOpenMap && isDirty) {
    throw new Error(`"${mapName}" has unsaved changes. Save or close it before switching world sets.`);
  }
  await useWorldSetStore.getState().setActiveWorldSet(name);
  if (leavesOpenMap) closeMap();
}

/**
 * Close the active world set and, with it, the open map: like closing a project.
 * A map with unsaved changes blocks it instead of being discarded silently: the
 * caller asks first, then saves the map or discards its changes and calls again.
 *
 * @throws if the open map has unsaved changes (nothing changes in that case).
 */
export async function closeWorldSet(): Promise<void> {
  const { mapData, mapName, isDirty, closeMap } = useMapStore.getState();
  if (mapData !== null && isDirty) {
    throw new Error(`"${mapName}" has unsaved changes. Save or discard them before closing the world set.`);
  }
  if (mapData !== null) closeMap();
  await useWorldSetStore.getState().setActiveWorldSet(null);
}
