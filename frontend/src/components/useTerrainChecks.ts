import { useEffect } from 'react';
import { useMapStore } from '../store/mapStore';
import { useCrossScaleStore } from '../store/crossScaleStore';
import { useTerrainCheckStore } from '../store/terrainCheckStore';
import { surfaceKey } from '../store/worldSurfaceStore';
import { checkTerrain } from '../utils/terrainMismatch';
import type { TerrainMismatch } from '../utils/terrainMismatch';
import { invert } from '../utils/crossScaleLines';

/**
 * Keep the terrain checks (#11) in step with the open map: its cells against its child
 * maps, and its parent's cells against it. Uses the maps the cross-scale store already
 * fetched; recomputed when an edit completes or is undone, not during strokes.
 */
export function useTerrainChecks(): void {
  const mapName = useMapStore((s) => s.mapName);
  const mapWorldSet = useMapStore((s) => s.mapWorldSet);
  const past = useMapStore((s) => s.past);
  const future = useMapStore((s) => s.future);
  const cross = useCrossScaleStore();
  const setChecks = useTerrainCheckStore((s) => s.set);

  useEffect(() => {
    const key = surfaceKey(mapWorldSet, mapName);
    const map = useMapStore.getState().mapData;
    if (!map || !key || cross.key !== key || cross.related.length === 0) {
      setChecks(key, [], {}, null);
      return;
    }
    const cells: TerrainMismatch[] = [];
    const children: Record<string, number> = {};
    let parent: { name: string; count: number } | null = null;
    for (const m of cross.related) {
      if (m.depth === 1) {
        const check = checkTerrain(map, m.map, m.name, invert(m.toOpen));
        if (check.checked === 0) continue;
        children[m.name] = check.mismatches.length;
        cells.push(...check.mismatches);
      } else if (m.depth === -1) {
        const check = checkTerrain(m.map, map, mapName, m.toOpen);
        if (check.checked > 0) parent = { name: m.name, count: check.mismatches.length };
      }
    }
    setChecks(key, cells, children, parent);
  }, [mapName, mapWorldSet, past, future, cross, setChecks]);
}
