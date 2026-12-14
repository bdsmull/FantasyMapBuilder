/**
 * Points tool — places, selects, moves, turns and removes points and prop locations (#85)
 * on object layers. A location is a point or rectangle with a kind (door, chest…), a
 * facing, an optional footprint, a chance and a group (utils/locations.ts).
 * Left-click/tap on a point's marker, or inside a location's footprint: select it (the
 * panel edits it; its Delete button, or Delete / Backspace, removes it). Drag it to move
 * it, or the round handle beyond its facing arrow to turn it (one undo step each).
 * Left-click elsewhere: add a point of the panel's kind on the active object layer, selected.
 * Right-click removes the nearest point (on maps outside a world set; inside one,
 * right-click opens the map menu). On a world set's root map, dragging the world origin
 * marker (#9) moves it.
 */

import type { Tool } from './baseTool';
import type { MapStore } from '../store/mapStore';
import { isObjectLayer } from '../types/tmj';
import type { TmjMap, TmjObject } from '../types/tmj';
import { cellCenter, isPointObject } from '../canvas/canvasUtils';
import { useViewStore } from '../store/viewStore';
import { SPOT_TYPE } from '../utils/spotHeights';
import { WATER_TYPE } from '../utils/water';
import { WORLD_ORIGIN_TYPE, defaultOriginPixel, findWorldOrigin } from '../utils/worldCoords';
import { useWorldSetStore } from '../store/worldSetStore';
import { wrapPixelX } from '../utils/worldWrap';
import { footprintCorners, normalFacing, readLocations, facingPoint, withLocation } from '../utils/locations';
import type { Location } from '../utils/locations';
import { insideShape } from '../utils/ceilings';
import { kindFor, resolveLocationKinds } from '../data/locationKinds';
import type { LocationKind } from '../data/locationKinds';
import { pixelsPerMeter } from '../utils/lines';
import { resolveMetersPerUnit } from '../data/mapScales';
import { LOCATION_ARROW_PX } from '../canvas/locationRenderer';

/** Screen pixels from a location's centre to its facing handle (just beyond the arrow). */
export const FACING_HANDLE_PX = LOCATION_ARROW_PX + 8;

/** The location kinds for the open map: its world set's, when it's in the active one; else the built-in set. */
export function locationKindsFor(store: Pick<MapStore, 'mapWorldSet'>): LocationKind[] {
  const ws = useWorldSetStore.getState();
  return resolveLocationKinds(store.mapWorldSet && store.mapWorldSet === ws.activeWorldSetName ? ws.activeWorldSet?.locationKinds : undefined);
}

/** Map pixels per meter on the open map, or null when it has no scale. */
export function mapPixelsPerMeter(map: TmjMap): number | null {
  return pixelsPerMeter(map, resolveMetersPerUnit(map, useWorldSetStore.getState().activeWorldSet?.units));
}

/** A kind's footprint in map pixels, or null (no footprint, or a map without a scale). */
export function kindFootprint(map: TmjMap, kind: LocationKind | null): { w: number; l: number } | null {
  const ppm = mapPixelsPerMeter(map);
  return kind?.footprintM && ppm ? { w: kind.footprintM.w * ppm, l: kind.footprintM.l * ppm } : null;
}

/**
 * The location a click at (x, y) takes hold of: the nearest whose marker is within
 * `radius`, else the smallest footprint holding the spot. Shown layers only.
 */
export function locationAt(map: TmjMap, x: number, y: number, radius: number): Location | null {
  const locs = readLocations(map);
  let best: Location | null = null, bestD = radius;
  for (const l of locs) {
    const d = Math.hypot(l.x - x, l.y - y);
    if (d <= bestD) { bestD = d; best = l; }
  }
  if (best) return best;
  let bestArea = Infinity;
  for (const l of locs) {
    const corners = footprintCorners(l);
    if (!corners || !insideShape(corners, x, y)) continue;
    const area = l.footprint!.w * l.footprint!.l;
    if (area < bestArea) { bestArea = area; best = l; }
  }
  return best;
}

/** Screen pixels around a point's marker that count as clicking it. */
export const POINT_PICK_RADIUS_PX = 10;

/** A plain point object: not a line, area, spot height, water body or the world origin (those have their own handling). */
export function isPlainPoint(o: TmjObject): boolean {
  return isPointObject(o) && o.type !== SPOT_TYPE && o.type !== WATER_TYPE && o.type !== WORLD_ORIGIN_TYPE;
}

/** Whether the open map is a root of its (active) world set: the one that holds the world origin. */
export function openMapIsRoot(store: Pick<MapStore, 'mapName' | 'mapWorldSet'>): boolean {
  const ws = useWorldSetStore.getState();
  return !!store.mapWorldSet && store.mapWorldSet === ws.activeWorldSetName
    && !!ws.activeWorldSet?.nodes.some((n) => n.mapName === store.mapName && n.parentMapName === null);
}

/** Where the world origin marker is on the open map (#9), or null when it shows none: roots, and maps with an origin object. */
export function worldOriginMarker(store: Pick<MapStore, 'mapData' | 'mapName' | 'mapWorldSet'>): { x: number; y: number; stored: boolean } | null {
  const map = store.mapData;
  if (!map) return null;
  const found = findWorldOrigin(map);
  if (found) return { x: found.object.x, y: found.object.y, stored: true };
  return openMapIsRoot(store) ? { ...defaultOriginPixel(map), stored: false } : null;
}

/** Dragging the world origin with the Points tool. */
let _draggingOrigin = false;

/** Screen pixels a press must move before it drags the point (so a click to select doesn't nudge it). */
const _DRAG_THRESHOLD_PX = 3;

/** The point being dragged: its ID and where it was pressed (map pixels). */
let _drag: { id: number; from: { x: number; y: number } } | null = null;

/** A map position as stored for a point: whole map pixels, on the world's one turn. */
function _snap(map: TmjMap, x: number, y: number): { x: number; y: number } {
  return { x: Math.round(wrapPixelX(map, x)), y: Math.round(y) };
}

/**
 * The map with one point object drawn elsewhere (a drag in progress): a location by its
 * centre (and facing, when given); the same map when there's no such point.
 */
export function withPointAt(map: TmjMap, id: number, x: number, y: number, facing?: number): TmjMap {
  const moved = withLocation(map, id, facing === undefined ? { x, y } : { x, y, facing });
  if (moved !== map) return moved;
  let found = false;
  const layers = map.layers.map((layer) => {
    if (!isObjectLayer(layer) || !layer.objects.some((o) => o.id === id)) return layer;
    found = true;
    return { ...layer, objects: layer.objects.map((o) => (o.id === id ? { ...o, x, y } : o)) };
  });
  return found ? { ...map, layers } : map;
}

/** The point or location a click at (x, y) takes hold of (see locationAt), or null. */
export function pointNear(map: TmjMap, x: number, y: number, radius: number): { layerIndex: number; object: TmjObject } | null {
  const l = locationAt(map, x, y, radius);
  return l ? { layerIndex: l.layerIndex, object: l.object } : null;
}

/** The selected location, if it shows. */
function _selected(map: TmjMap): Location | undefined {
  const id = _view().selectedObjectId;
  return id === null ? undefined : readLocations(map).find((l) => l.id === id);
}

/** Whether `pos` is on the selected location's facing handle. */
function _onFacingHandle(store: MapStore, map: TmjMap, pos: { x: number; y: number }): Location | null {
  const sel = _selected(map);
  if (!sel) return null;
  const h = facingPoint(sel, FACING_HANDLE_PX / store.zoom);
  return Math.hypot(h.x - pos.x, h.y - pos.y) <= 7 / store.zoom ? sel : null;
}

/** The facing (degrees clockwise from up) from `centre` towards `pos`, to the whole degree. */
export function facingTowards(centre: { x: number; y: number }, pos: { x: number; y: number }): number {
  return normalFacing(Math.round((Math.atan2(pos.x - centre.x, -(pos.y - centre.y)) * 180) / Math.PI));
}

/** Turning a location with its facing handle: its ID and centre. */
let _turning: { id: number; x: number; y: number } | null = null;

/** Remove a point by ID, wherever it is. Returns whether one was removed. */
export function deletePoint(store: MapStore, id: number): boolean {
  const layerIndex = store.mapData?.layers.findIndex((l) => isObjectLayer(l) && l.objects.some((o) => o.id === id)) ?? -1;
  if (layerIndex < 0) return false;
  store.removeObject(layerIndex, id);
  return true;
}

const _view = () => useViewStore.getState();

/**
 * Pick radius in map pixels: the marker's size on screen. Points go where you click, so
 * a click beside a point (outside its marker) places a new one.
 */
const _radius = (store: MapStore, _map: TmjMap) => POINT_PICK_RADIUS_PX / store.zoom;

export const pointTool: Tool = {
  name: 'point',
  cursor: 'pointer',

  picks(store, pos) {
    if (!store.mapData) return false;
    const r = _radius(store, store.mapData), origin = worldOriginMarker(store);
    return (!!origin && Math.hypot(origin.x - pos.x, origin.y - pos.y) <= r) || !!_onFacingHandle(store, store.mapData, pos)
      || pointNear(store.mapData, pos.x, pos.y, r) !== null;
  },

  onPress(col, row, store, pos) {
    const { mapData, activeLayerIndex } = store;
    if (!mapData) return;
    const at = pos ?? cellCenter(mapData, col, row);
    _drag = null;
    _turning = null;
    const turn = _onFacingHandle(store, mapData, at);
    if (turn) {
      _turning = { id: turn.id, x: turn.x, y: turn.y };
      _view().setPointDrag({ id: turn.id, x: turn.x, y: turn.y, facing: turn.facing });
      return;
    }
    const origin = worldOriginMarker(store);
    if (origin && Math.hypot(origin.x - at.x, origin.y - at.y) <= _radius(store, mapData)) {
      _draggingOrigin = true;
      _view().setSelectedObjectId(null);
      _view().setOriginDrag({ x: origin.x, y: origin.y });
      return;
    }
    const hit = pointNear(mapData, at.x, at.y, _radius(store, mapData));
    if (hit) {
      _view().setSelectedObjectId(hit.object.id);
      _drag = { id: hit.object.id, from: { x: at.x, y: at.y } };
      return;
    }

    const layer = mapData.layers[activeLayerIndex];
    if (!layer || !isObjectLayer(layer)) { _view().setSelectedObjectId(null); return; }
    const { x, y } = _snap(mapData, at.x, at.y);
    const kind = kindFor(_view().newLocationKind, locationKindsFor(store));
    const id = store.addLocation(activeLayerIndex, {
      x, y, type: kind?.id ?? '', name: kind ? '' : `Point ${mapData.nextobjectid}`,
      footprint: kindFootprint(mapData, kind), properties: kind?.properties,
    });
    _view().setSelectedObjectId(id);
  },

  onDrag(_col, _row, store, pos) {
    if (_turning && pos) {
      _view().setPointDrag({ id: _turning.id, x: _turning.x, y: _turning.y, facing: facingTowards(_turning, pos) });
      return;
    }
    if (_draggingOrigin && pos) _view().setOriginDrag({ x: Math.round(pos.x), y: Math.round(pos.y) });
    if (_drag && pos) {
      const moving = _view().pointDrag !== null
        || Math.hypot(pos.x - _drag.from.x, pos.y - _drag.from.y) * store.zoom > _DRAG_THRESHOLD_PX;
      if (moving) _view().setPointDrag({ id: _drag.id, x: Math.round(pos.x), y: Math.round(pos.y) });
    }
  },
  onRelease(store) {
    if (_turning) {
      const drag = _view().pointDrag;
      _turning = null;
      _view().setPointDrag(null);
      if (drag?.facing !== undefined) store.updateLocation(drag.id, { facing: drag.facing });
      return;
    }
    if (_drag) {
      const drag = _view().pointDrag;
      _drag = null;
      _view().setPointDrag(null);
      if (drag && store.mapData) store.updateLocation(drag.id, _snap(store.mapData, drag.x, drag.y));
    }
    if (!_draggingOrigin) return;
    _draggingOrigin = false;
    const drag = _view().originDrag;
    const to = drag && store.mapData ? { x: wrapPixelX(store.mapData, drag.x), y: drag.y } : drag;
    _view().setOriginDrag(null);
    const from = worldOriginMarker(store);
    if (to && (!from?.stored || from.x !== to.x || from.y !== to.y)) store.setWorldOrigin(to.x, to.y);
  },
  onCancel() {
    _turning = null;
    _draggingOrigin = false;
    _view().setOriginDrag(null);
    _drag = null;
    _view().setPointDrag(null);
  },

  onRightPress(col, row, store, pos) {
    const { mapData } = store;
    if (!mapData) return;
    const at = pos ?? cellCenter(mapData, col, row);
    const hit = pointNear(mapData, at.x, at.y, Math.max(mapData.tilewidth, mapData.tileheight));
    if (!hit) return;
    store.removeObject(hit.layerIndex, hit.object.id);
    if (_view().selectedObjectId === hit.object.id) _view().setSelectedObjectId(null);
  },
};

/** Keyboard for the Points tool: Esc deselects, Delete / Backspace removes the selected point. Returns true when used. */
export function pointKey(key: string, store: MapStore): boolean {
  const view = _view();
  if (view.selectedObjectId === null) return false;
  if (key === 'Escape') { view.setSelectedObjectId(null); return true; }
  if (key !== 'Delete' && key !== 'Backspace') return false;
  deletePoint(store, view.selectedObjectId);
  view.setSelectedObjectId(null);
  return true;
}
