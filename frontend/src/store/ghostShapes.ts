/**
 * The shapes of the maps above and below the open one (#82), for the canvas, the Shapes tool and
 * the panels alike: placed once, and again only when the maps or the floor plans change.
 */
import type { GhostShape, ShapesAcross } from '../utils/crossScaleShapes';
import { ghostShapes, shapesAcross } from '../utils/crossScaleShapes';
import { worldTurn } from '../utils/crossScaleLines';
import type { FloorPlan } from '../types/floorPlan';
import type { RelatedMap } from '../utils/crossScaleLines';
import { useCrossScaleStore } from './crossScaleStore';
import { useMapStore } from './mapStore';
import { shownOverlays, useViewStore } from './viewStore';
import { useWorldSetStore } from './worldSetStore';
import { surfaceKey } from './worldSurfaceStore';

const _NONE: GhostShape[] = [];
const _NOTHING: ShapesAcross = { ghosts: [], hidden: new Map() };
const _NO_MAPS: RelatedMap[] = [];
let _last: { related: RelatedMap[]; plans: FloorPlan[]; units: string | undefined; ghosts: GhostShape[] } | null = null;

/** The maps around the open one; none until they've loaded. */
export function relatedNow(): RelatedMap[] {
  const { mapWorldSet, mapName } = useMapStore.getState();
  const cross = useCrossScaleStore.getState();
  return cross.key === surfaceKey(mapWorldSet, mapName) ? cross.related : _NO_MAPS;
}

/** Every shape from the maps above and below, shown or not. The same array until something changes. */
export function ghostShapesNow(): GhostShape[] {
  const { mapData } = useMapStore.getState();
  const { openRect } = useCrossScaleStore.getState();
  const { floorPlans: plans, activeWorldSet } = useWorldSetStore.getState();
  const related = relatedNow(), units = activeWorldSet?.units;
  if (!mapData || !openRect || !related.length) return _NONE;
  if (!_last || _last.related !== related || _last.plans !== plans || _last.units !== units) {
    _last = { related, plans, units, ghosts: ghostShapes(related, openRect, worldTurn(mapData, related), plans, units) };
  }
  return _last.ghosts;
}

/** What shows of the shapes across maps, with the Show panel as it is. `editing`: the Shapes tool is in use. */
export function shapesAcrossNow(editing: boolean): ShapesAcross {
  const { mapData, mapName } = useMapStore.getState();
  const { openRect } = useCrossScaleStore.getState();
  const related = relatedNow();
  if (!mapData || !openRect || !related.length) return _NOTHING;
  return shapesAcross(mapName, mapData, related, openRect, worldTurn(mapData, related), ghostShapesNow(), shownOverlays(useViewStore.getState()).shapes, editing);
}
