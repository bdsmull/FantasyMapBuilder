import { useEffect, useMemo } from 'react';
import { useMapStore } from '../store/mapStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { useCeilingStore } from '../store/ceilingStore';
import { surfaceKey } from '../store/worldSurfaceStore';
import { readMap, readHeights } from '../store/mapReads';
import { resolveMetersPerUnit } from '../data/mapScales';
import { hasHeightsProperty } from '../utils/heightGrid';
import { placeChild } from '../utils/worldSurface';
import { NO_CEILING_CONTEXT, nextFloorUp, slabCm, usualSlabCm } from '../utils/ceilings';
import type { CeilingContext, LevelAbove } from '../utils/ceilings';
import type { FloorPlanLevel } from '../types/floorPlan';
import { levelMapName, parseLevelMapName } from '../utils/floorPlans';
import { pixelsPerMeter } from '../utils/lines';
import { buildingsOn, levelCeilings } from '../utils/planCeilings';
import type { PlanLevel } from '../utils/planCeilings';
import { countCopies } from '../utils/planCopies';

/** The open map's ceiling context, from its world set (reading the store directly), with its buildings; or a floor plan level's. */
export function useCeilingContext(): CeilingContext {
  const mapName = useMapStore((s) => s.mapName);
  const mapWorldSet = useMapStore((s) => s.mapWorldSet);
  const mapData = useMapStore((s) => s.mapData);
  const units = useWorldSetStore((s) => s.activeWorldSet?.units);
  const slabM = useWorldSetStore((s) => s.activeWorldSet?.floorSlabM);
  const store = useCeilingStore();
  const context = store.key === surfaceKey(mapWorldSet, mapName) ? store.context : NO_CEILING_CONTEXT;
  const { plans } = store;
  return useMemo(() => {
    const placed = { ...context, floorAbove: context.floorAbove ?? { cm: usualSlabCm(slabM), name: '' } };
    const mpu = mapData ? resolveMetersPerUnit(mapData, units) : undefined;
    if (!mapData || !mpu || plans.size === 0) return placed;
    const level = parseLevelMapName(mapName);
    if (level) {
      const found = plans.get(level.plan);
      return found ? levelCeilings({ z: level.z, map: mapData, mpu }, found.levels, found.plan, slabM) : placed;
    }
    const buildings = buildingsOn(mapData, pixelsPerMeter(mapData, mpu)!, plans, slabM);
    return buildings.length ? { ...placed, buildings } : placed;
  }, [mapData, mapName, plans, context, units, slabM]);
}

/** Read the levels of the floor plans whose copies are on the open map, or of the open level's plan (#86). */
function usePlanLevels(): void {
  const mapName = useMapStore((s) => s.mapName);
  const mapWorldSet = useMapStore((s) => s.mapWorldSet);
  const mapLoads = useMapStore((s) => s.mapLoads);
  const activeWorldSetName = useWorldSetStore((s) => s.activeWorldSetName);
  const floorPlans = useWorldSetStore((s) => s.floorPlans);
  const units = useWorldSetStore((s) => s.activeWorldSet?.units);
  const setPlans = useCeilingStore((s) => s.setPlans);
  const mapData = useMapStore((s) => s.mapData);
  const level = parseLevelMapName(mapName);
  const used = useMemo(() => (mapData && !level ? Object.keys(countCopies(mapData)) : []), [mapData, !level]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = JSON.stringify(mapWorldSet !== activeWorldSetName ? [] : level ? [level.plan] : used.sort());

  useEffect(() => {
    const wanted = new Set(JSON.parse(names) as string[]);
    const plans = floorPlans.filter((p) => wanted.has(p.name));
    if (!mapWorldSet || plans.length === 0) {
      if (useCeilingStore.getState().plans.size) setPlans(new Map());
      return;
    }
    let cancelled = false;
    const readLevel = async (plan: string, { z, label }: FloorPlanLevel): Promise<PlanLevel | null> => {
      try {
        const name = levelMapName(plan, z), map = await readMap(mapWorldSet, name), mpu = resolveMetersPerUnit(map, units);
        return mpu ? { z, label, map, mpu, patch: hasHeightsProperty(map) ? await readHeights(mapWorldSet, name) : null } : null;
      } catch {
        return null; // as for the levels above a map
      }
    };
    void Promise.all(plans.map(async (plan) => {
      const levels = await Promise.all(plan.levels.map((l) => readLevel(plan.name, l)));
      return [plan.name, { plan, levels: levels.filter((l): l is PlanLevel => l !== null) }] as const;
    })).then((read) => { if (!cancelled) setPlans(new Map(read)); });
    return () => { cancelled = true; };
  }, [names, floorPlans, mapWorldSet, units, mapLoads, setPlans]);
}

/**
 * Keep the ceiling store in step with the open map (#45): fetch the sibling levels
 * above it (same parent, higher Z) that have heights and, for maps below ground, the
 * parent's heights. Refetches when the open map, its geometry or the world set changes
 * (so saved edits to another level show the next time this one is opened).
 */
export function useCeilings(): void {
  usePlanLevels();
  const mapName = useMapStore((s) => s.mapName);
  const mapWorldSet = useMapStore((s) => s.mapWorldSet);
  const mapData = useMapStore((s) => s.mapData);
  const activeWorldSetName = useWorldSetStore((s) => s.activeWorldSetName);
  const layout = useWorldSetStore((s) => s.activeWorldSet?.nodes);
  const defaultUnits = useWorldSetStore((s) => s.activeWorldSet?.units);
  const slabM = useWorldSetStore((s) => s.activeWorldSet?.floorSlabM);
  const mapLoads = useMapStore((s) => s.mapLoads); // opening a map reads the others again
  const setContext = useCeilingStore((s) => s.setContext);

  const inActive = !!mapName && mapWorldSet === activeWorldSetName;
  const mpu = inActive ? resolveMetersPerUnit(mapData ?? undefined, defaultUnits) : undefined;
  const geometry = mapData ? [mapData.orientation, mapData.width, mapData.height, mpu].join('|') : '';

  useEffect(() => {
    const key = surfaceKey(mapWorldSet, mapName);
    const map = useMapStore.getState().mapData;
    const nodes = layout ?? [];
    const node = nodes.find((n) => n.mapName === mapName);
    if (!inActive || !map || !mpu || !mapWorldSet || !node?.parentMapName || !node.parentAnchor) {
      setContext(key, { ...NO_CEILING_CONTEXT, z: node?.z ?? 0 });
      return;
    }
    const { parentMapName, parentAnchor, parentOffset, z } = node;
    const levels = nodes.filter((n) => n.parentMapName === parentMapName && n.parentAnchor && n.z > z && n.mapName !== mapName);
    if (levels.length === 0 && z >= 0) {
      setContext(key, { ...NO_CEILING_CONTEXT, z });
      return;
    }
    let cancelled = false;
    (async () => {
      const parentMap = await readMap(mapWorldSet, parentMapName);
      const parentMPU = resolveMetersPerUnit(parentMap, defaultUnits);
      if (!parentMPU) return { ...NO_CEILING_CONTEXT, z };
      const siblings = (await Promise.all(levels.map(async (n): Promise<LevelAbove | null> => {
        try {
          const lvl = await readMap(mapWorldSet, n.mapName);
          const lvlMPU = resolveMetersPerUnit(lvl, defaultUnits);
          if (!lvlMPU) return null;
          const patch = hasHeightsProperty(lvl) ? await readHeights(mapWorldSet, n.mapName) : null;
          return {
            name: n.mapName, z: n.z, map: lvl, patch, slabCm: slabCm(lvl, slabM),
            place: placeChild(lvl.width, lvl.height, lvlMPU, parentMPU, n.parentAnchor!, n.parentOffset),
          };
        } catch {
          return null; // a missing or unreadable level just doesn't count
        }
      }))).filter((l): l is LevelAbove => l !== null).sort((a, b) => a.z - b.z);
      const groundPatch = z < 0 && hasHeightsProperty(parentMap) ? await readHeights(mapWorldSet, parentMapName) : null;
      const place = placeChild(map.width, map.height, mpu, parentMPU, parentAnchor, parentOffset);
      return {
        z,
        place,
        above: siblings.filter((l) => l.patch), // without heights, how high its floor is isn't known
        floorAbove: nextFloorUp(place, siblings),
        ground: groundPatch ? { name: parentMapName, map: parentMap, patch: groundPatch } : null,
      } satisfies CeilingContext;
    })()
      .then((ctx) => { if (!cancelled) setContext(key, ctx); })
      .catch((e) => { if (!cancelled) { console.error('Loading levels above failed:', e); setContext(key, { ...NO_CEILING_CONTEXT, z }); } });
    return () => { cancelled = true; };
  }, [inActive, mapName, mapWorldSet, geometry, layout, defaultUnits, slabM, mapLoads]); // eslint-disable-line react-hooks/exhaustive-deps
}
