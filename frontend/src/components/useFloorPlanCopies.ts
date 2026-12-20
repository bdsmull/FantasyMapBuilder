import { useEffect, useRef } from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { resolveMetersPerUnit } from '../data/mapScales';
import { pixelsPerMeter } from '../utils/lines';
import { parseLevelMapName } from '../utils/floorPlans';
import { refreshedCopies } from '../utils/planCopies';

/**
 * Keeps the open map's copies of floor plans (#86) as their plans are now, and the library
 * and its use counts current as maps are opened and saved. Refreshing isn't a change: it adds
 * no undo step and leaves the map saved. Also remembers the map a level was opened from.
 */
export function useFloorPlanCopies(): void {
  const { mapData, mapName, mapWorldSet, isDirty } = useMapStore();
  const { floorPlans, activeWorldSetName, loadFloorPlans } = useWorldSetStore();
  const units = useWorldSetStore((s) => s.activeWorldSet?.units);

  // Opened or saved: a saved level 0 has a new outline, a saved map new copies
  useEffect(() => { if (mapName && !isDirty) void loadFloorPlans(); }, [mapName, isDirty, loadFloorPlans]);

  useEffect(() => {
    if (!mapData || mapWorldSet !== activeWorldSetName) return;
    const next = refreshedCopies(mapData, floorPlans, pixelsPerMeter(mapData, resolveMetersPerUnit(mapData, units)));
    if (next !== mapData) useMapStore.setState({ mapData: next });
  }, [mapData, mapWorldSet, activeWorldSetName, floorPlans, units]);

  const last = useRef<string | null>(null);
  useEffect(() => {
    const { levelOpenedFrom, setLevelOpenedFrom } = useViewStore.getState();
    if (!parseLevelMapName(mapName)) {
      last.current = mapName || null;
      if (levelOpenedFrom) setLevelOpenedFrom(null);
    } else if (last.current) {
      setLevelOpenedFrom({ map: last.current, worldSet: mapWorldSet ?? '' });
      last.current = null;
    }
  }, [mapName, mapWorldSet]);
}

