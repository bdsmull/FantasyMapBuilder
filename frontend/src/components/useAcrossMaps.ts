import { ghostLinesNow, ghostRegionsNow, ghostShapesNow, linesAcrossNow, relatedNow, shapesAcrossNow } from '../store/acrossMaps';
import { useCrossScaleStore } from '../store/crossScaleStore';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';

/** Redraws a component when anything store/acrossMaps.ts reads changes, and gives what `read` returns. */
function _across<T>(read: () => T): () => T {
  return () => {
    useCrossScaleStore();
    useViewStore();
    useMapStore((s) => s.mapData);
    useMapStore((s) => s.mapName);
    useMapStore((s) => s.mapWorldSet);
    useMapStore((s) => s.selectedTool);
    useWorldSetStore((s) => s.floorPlans);
    useWorldSetStore((s) => s.activeWorldSet?.units);
    return read();
  };
}

/** The hooks for store/acrossMaps.ts; see there. */
export const useRelatedMaps = _across(relatedNow);
export const useGhostLines = _across(ghostLinesNow);
export const useGhostRegions = _across(ghostRegionsNow);
export const useGhostShapes = _across(ghostShapesNow);
export const useLinesAcross = _across(linesAcrossNow);
export const useShapesAcross = _across(shapesAcrossNow);
