import { useMemo } from 'react';
import { useCrossScaleStore } from '../store/crossScaleStore';
import { useMapStore } from '../store/mapStore';
import { surfaceKey } from '../store/worldSurfaceStore';
import { worldTurn } from '../utils/crossScaleLines';
import { ghostRegions } from '../utils/crossScaleRegions';
import type { GhostRegion } from '../utils/crossScaleRegions';

const _NONE: GhostRegion[] = [];

/** The regions of the maps above and below that reach the open map (#82), shown or not. */
export function useGhostRegions(): GhostRegion[] {
  const { key, related, openRect } = useCrossScaleStore();
  const here = useMapStore((s) => s.mapData && surfaceKey(s.mapWorldSet, s.mapName));
  return useMemo(() => {
    const map = useMapStore.getState().mapData;
    return map && openRect && key === here && related.length ? ghostRegions(related, openRect, worldTurn(map, related)) : _NONE;
  }, [key, here, related, openRect]);
}
