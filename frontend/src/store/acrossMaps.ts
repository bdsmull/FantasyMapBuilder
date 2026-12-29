/**
 * What the maps above and below the open one draw on it (#6, #82), for the canvas, the tools and
 * the panels alike. Each is worked out once, and again only when something it depends on changes,
 * so callers may ask as often as they like and get the same object back.
 */
import type { TmjMap } from '../types/tmj';
import { acrossMaps, worldTurn } from '../utils/crossScale';
import type { AcrossMaps, OpenMap, RelatedMap } from '../utils/crossScale';
import { LINES, ghostLines } from '../utils/crossScaleLines';
import type { GhostLine } from '../utils/crossScaleLines';
import { ghostRegions } from '../utils/crossScaleRegions';
import type { GhostRegion } from '../utils/crossScaleRegions';
import { SHAPES, ghostShapes } from '../utils/crossScaleShapes';
import type { GhostShape } from '../utils/crossScaleShapes';
import { useCrossScaleStore } from './crossScaleStore';
import { useMapStore } from './mapStore';
import { shownOverlays, useViewStore } from './viewStore';
import { useWorldSetStore } from './worldSetStore';
import { surfaceKey } from './worldSurfaceStore';

const _NO_MAPS: RelatedMap[] = [];
const _NONE: never[] = [];
const _NOTHING: AcrossMaps<never> = { ghosts: [], hidden: new Map() };

/** `make`'s last result, for as long as `deps` stay the same. */
function _kept<T>(): (deps: unknown[], make: () => T) => T {
  let last: { deps: unknown[]; value: T } | null = null;
  return (deps, make) => {
    if (!last || last.deps.some((d, i) => !Object.is(d, deps[i]))) last = { deps, value: make() };
    return last.value;
  };
}

/** The maps around the open one; none until they've loaded. */
export function relatedNow(): RelatedMap[] {
  const { mapWorldSet, mapName } = useMapStore.getState();
  const cross = useCrossScaleStore.getState();
  return cross.key === surfaceKey(mapWorldSet, mapName) ? cross.related : _NO_MAPS;
}

/** The open map among the maps around it; null while there are none. */
function _open(): OpenMap | null {
  const { mapData: map, mapName: name } = useMapStore.getState();
  const { openRect: rect } = useCrossScaleStore.getState();
  const related = relatedNow();
  return map && rect && related.length ? { name, map, rect, related, turn: worldTurn(map, related) } : null;
}

const _keptLines = _kept<GhostLine[]>(), _keptRegions = _kept<GhostRegion[]>(), _keptShapes = _kept<GhostShape[]>();

/** Every road and river of the maps above and below that reaches the open map, shown or not. */
export function ghostLinesNow(): GhostLine[] {
  const open = _open();
  return open ? _keptLines([open.related, open.rect, open.turn], () => ghostLines(open.related, open.rect, open.turn)) : _NONE;
}

/** Every region of theirs. */
export function ghostRegionsNow(): GhostRegion[] {
  const open = _open();
  return open ? _keptRegions([open.related, open.rect, open.turn], () => ghostRegions(open.related, open.rect, open.turn)) : _NONE;
}

/** Every shape of theirs. */
export function ghostShapesNow(): GhostShape[] {
  const open = _open();
  const { floorPlans, activeWorldSet } = useWorldSetStore.getState(), units = activeWorldSet?.units;
  return open ? _keptShapes([open.related, open.rect, open.turn, floorPlans, units], () => ghostShapes(open.related, open.rect, open.turn, floorPlans, units)) : _NONE;
}

const _keptLinesAcross = _kept<AcrossMaps<GhostLine>>(), _keptShapesAcross = _kept<AcrossMaps<GhostShape>>();
const _depsOf = ({ name, map, rect, turn }: OpenMap) => [name, map.layers as TmjMap['layers'], rect, turn];

/** What shows of the roads and rivers across maps, with the Show panel as it is. */
export function linesAcrossNow(): AcrossMaps<GhostLine> {
  const open = _open();
  if (!open) return _NOTHING;
  const ghosts = ghostLinesNow(), shown = shownOverlays(useViewStore.getState()).lines;
  return _keptLinesAcross([ghosts, ..._depsOf(open), shown.here, shown.above, shown.below], () => acrossMaps(open, LINES, ghosts, shown));
}

/**
 * What shows of the shapes across maps. With the Shapes tool in use, the open map's own show whole,
 * so they can be edited, along with the more detailed versions of them.
 */
export function shapesAcrossNow(): AcrossMaps<GhostShape> {
  const open = _open();
  if (!open) return _NOTHING;
  const editing = useMapStore.getState().selectedTool === 'shapes';
  const ghosts = ghostShapesNow(), { above, below } = shownOverlays(useViewStore.getState()).shapes;
  return _keptShapesAcross([ghosts, ..._depsOf(open), above, below, editing], () => {
    const across = acrossMaps(open, SHAPES, ghosts, { here: true, above, below });
    return editing ? { ...across, hidden: _NOTHING.hidden } : across;
  });
}
