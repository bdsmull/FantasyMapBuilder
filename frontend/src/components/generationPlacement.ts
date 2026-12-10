import { useWorldSetStore } from '../store/worldSetStore';
import { getMap } from '../api/client';
import { resolveMetersPerUnit } from '../data/mapScales';
import {
  DEFAULT_FEATURE_SIZE_M, DEFAULT_ROUGHNESS, mapOriginMeters, randomSeed,
} from '../utils/heightGeneration';
import type { GenerationSettings, PlacedMapSource } from '../utils/heightGeneration';
import type { TmjMap } from '../types/tmj';
import { wrapsX } from '../utils/worldWrap';

/**
 * Where a map of the active world set sits in the world, for generated detail: its
 * top-left corner in world meters (fetching its ancestors for their cell sizes), and the
 * world's circumference when the root map wraps east-west.
 */
export async function generationPlacement(
  mapName: string, mapData: TmjMap, mpu: number,
): Promise<{ origin: { x: number; y: number }; circumferenceM?: number }> {
  const ws = useWorldSetStore.getState().activeWorldSet;
  if (!ws) return { origin: { x: 0, y: 0 } };
  const sources = new Map<string, PlacedMapSource>([[mapName, { map: mapData, mpu }]]);
  let node = ws.nodes.find((n) => n.mapName === mapName);
  while (node?.parentMapName && !sources.has(node.parentMapName)) {
    const parent = await getMap(ws.name, node.parentMapName);
    const parentMpu = resolveMetersPerUnit(parent, ws.units);
    if (!parentMpu) break;
    sources.set(node.parentMapName, { map: parent, mpu: parentMpu });
    const parentName: string = node.parentMapName;
    node = ws.nodes.find((n) => n.mapName === parentName);
  }
  const origin = mapOriginMeters(mapName, ws.nodes, (n) => sources.get(n));
  // On a wrapped world the detail repeats once per turn, on every map in it
  const root = node && !node.parentMapName ? sources.get(node.mapName) : undefined;
  return { origin, circumferenceM: root && wrapsX(root.map) ? root.map.width * root.mpu : undefined };
}

/**
 * The active world set's generation settings; a world set without any gets a new seed and
 * the defaults, saved with it (so later runs, and Generate…, use the same pattern).
 */
export async function worldGenerationSettings(): Promise<GenerationSettings> {
  const { activeWorldSet, setGeneration, saveWorldSet } = useWorldSetStore.getState();
  if (activeWorldSet?.generation) return activeWorldSet.generation;
  const settings = { seed: randomSeed(), featureSizeM: DEFAULT_FEATURE_SIZE_M, roughness: DEFAULT_ROUGHNESS };
  setGeneration(settings);
  await saveWorldSet();
  return settings;
}
