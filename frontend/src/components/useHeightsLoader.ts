import { useEffect } from 'react';
import { useMapStore } from '../store/mapStore';
import { getHeights } from '../api/client';
import { hasHeightsProperty } from '../utils/heightGrid';

/**
 * Load the open map's height patch, if it has one and it isn't loaded yet. Returns a
 * function that drops the answer (for an effect's cleanup); an answer that comes after
 * the map was opened again, or after its heights were changed, is dropped too.
 */
export function loadOpenMapHeights(): () => void {
  const { mapName, mapWorldSet, mapData, heights, heightsDirty, mapLoads } = useMapStore.getState();
  if (!mapName || !mapWorldSet || !mapData || !hasHeightsProperty(mapData)) return () => {};
  if (heights || heightsDirty) return () => {}; // already loaded, or added/edited in this session
  let cancelled = false;
  getHeights(mapWorldSet, mapName)
    .then((patch) => {
      const state = useMapStore.getState();
      if (cancelled || state.mapLoads !== mapLoads || state.heightsDirty) return;
      state.setHeights(patch);
    })
    .catch((e) => console.error('Loading elevation failed:', e));
  return () => { cancelled = true; };
}

/**
 * Load the open map's height patch whenever a map is opened. Lives in one place
 * so every way of opening a map (Open Map, New Map, hierarchy navigation...)
 * gets its elevation without each caller fetching it. Opening the map that is
 * already open loads it again too: opening a map clears its heights.
 */
export function useHeightsLoader(): void {
  const mapLoads = useMapStore((s) => s.mapLoads);
  const linked = useMapStore((s) => s.mapData !== null && hasHeightsProperty(s.mapData));
  useEffect(() => loadOpenMapHeights(), [mapLoads, linked]);
}
