import { useMemo } from 'react';
import { ghostShapesNow, shapesAcrossNow } from '../store/ghostShapes';
import { useCrossScaleStore } from '../store/crossScaleStore';
import { useMapStore } from '../store/mapStore';
import { shownOverlays, useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { turnPx } from '../utils/worldWrap';
import type { GhostShape, ShapesAcross } from '../utils/crossScaleShapes';

/** Every shape of the maps above and below that reaches the open map (#82), shown or not. */
export function useGhostShapes(): GhostShape[] {
  useCrossScaleStore();
  useWorldSetStore((s) => s.floorPlans);
  useWorldSetStore((s) => s.activeWorldSet?.units);
  useMapStore((s) => s.mapName);
  useMapStore((s) => s.mapWorldSet);
  return ghostShapesNow();
}

/** What shows of the shapes across maps: see shapesAcross. */
export function useShapesAcross(): ShapesAcross {
  const ghosts = useGhostShapes();
  const layers = useMapStore((s) => s.mapData?.layers);
  const turn = useMapStore((s) => (s.mapData ? turnPx(s.mapData) : 0)); // World wraps switched on or off
  const editing = useMapStore((s) => s.selectedTool === 'shapes');
  const { above, below } = shownOverlays(useViewStore()).shapes;
  return useMemo(() => shapesAcrossNow(editing), [ghosts, layers, turn, editing, above, below]); // eslint-disable-line react-hooks/exhaustive-deps
}
