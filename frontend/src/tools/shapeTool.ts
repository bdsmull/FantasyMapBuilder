/**
 * The Shapes tool (#63): draw and edit free shapes, polygon objects such as buildings,
 * fields, yards and squares (see utils/shapes.ts). Three modes:
 *
 * - **Select:** click inside a shape to select it (the smallest there, so a house inside
 *   a field picks the house). Drag inside the selected shape to move it, a corner to move
 *   the corner, a side's midpoint to add a corner, and the round handle above it to turn
 *   it about its centre. Delete removes the selected corner (or the shape, if it would get
 *   too small, or no corner is selected); Esc deselects.
 * - **Polygon:** click to add corners, as for regions (see shapeEditor.ts).
 * - **Rectangle:** drag from one corner to the other.
 * - **Floor plan** (#86): click to place a copy of the panel's floor plan, turned and mirrored
 *   like the selected copy. The copy just placed is selected, and can be moved and turned here too.
 *
 * A copy of a floor plan moves and turns like a shape, but its corners are its plan's, so
 * they can't be edited; its turn is stored as `rotation` (see utils/planCopies.ts).
 *
 * Faded shapes from the maps above and below (#82) can be selected in Select, read-only: those
 * above to copy to this map (`copyGhostShape`), any to open their map.
 *
 * A shape of type "ceiling" (#45) sets the headroom inside it: a low passage, a tall hall. New
 * ones go on the Ceilings layer, like "ceiling (open)" ones, which take the roof away; they're edited like any other shape.
 *
 * Other new shapes go on the active object layer with the panel's type, and are selected. Each
 * change is one undo step; a turn is stored in the corners, so the object needs no
 * `rotation`.
 */

import type { MapPoint, Tool } from './baseTool';
import type { MapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { cornerRemovable, midpointAt, pixelsPerMeter, pointAt } from '../utils/lines';
import type { Pt } from '../utils/lines';
import { inShape, outlinesOf, polygonPoints, readToolShapes, shapeAt, movePoints, rotatePoints } from '../utils/shapes';
import type { FreeShape } from '../utils/shapes';
import { CEILING_TYPE, OPEN_SKY, isCeilingType, shapeType } from '../utils/ceilings';
import { hasOutline, otherProperties, planCopy, planOf, readCopy, turnedCopy, copyCentre, withPieces } from '../utils/planCopies';
import type { CopyFields } from '../utils/planCopies';
import { parseLevelMapName } from '../utils/floorPlans';
import type { FloorPlan } from '../types/floorPlan';
import type { TmjObject } from '../types/tmj';
import { resolveMetersPerUnit } from '../data/mapScales';
import { useWorldSetStore } from '../store/worldSetStore';
import { ghostShapesNow, shapesAcrossNow } from '../store/acrossMaps';
import { copyPieces, ghostShapeAt } from '../utils/crossScaleShapes';
import type { GhostShape } from '../utils/crossScaleShapes';
import { REFINES_PROPERTY, apply, isVersionOf, objectKey } from '../utils/crossScale';
import { shapeArea } from '../utils/regions';
import { MIN_SHAPE_CORNERS, SHAPE_PICK_RADIUS_PX, shapeEditor } from './shapeEditor';

/** Screen pixels from the top of the selected shape to its turn handle. */
export const SHAPE_TURN_HANDLE_PX = 22;
/** Screen pixels a press must move before it moves a shape (so a click only selects). */
const _MOVE_SLOP_PX = 3;

const _view = () => useViewStore.getState();

/** The axis-aligned bounds of some points. */
export function boundsOf(points: Pt[]): { minX: number; minY: number; maxX: number; maxY: number } {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** The centre a shape turns about: the middle of its bounds. */
export function turnCentre(points: Pt[]): Pt {
  const b = boundsOf(points);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

/** Where the turn handle of a shape is drawn (map pixels), at `zoom`: above all its pieces. */
export function turnHandle(shape: Pick<FreeShape, 'points' | 'pieces'>, zoom: number): Pt {
  const b = boundsOf(outlinesOf(shape).flat());
  return { x: (b.minX + b.maxX) / 2, y: b.minY - SHAPE_TURN_HANDLE_PX / zoom };
}

/** The corners of the rectangle with opposite corners `a` and `b`, clockwise from the top left. */
export function rectangleCorners(a: Pt, b: Pt): Pt[] {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
}

const _closed = (points: Pt[]) => [...points, points[0]];

/** The library's floor plans, when the open map is in the active world set, and the map's pixels per meter. */
function _library(store: MapStore): { plans: FloorPlan[]; ppm: number | null } {
  const { activeWorldSetName, activeWorldSet, floorPlans } = useWorldSetStore.getState();
  if (!store.mapData || store.mapWorldSet !== activeWorldSetName) return { plans: [], ppm: null };
  return { plans: floorPlans, ppm: pixelsPerMeter(store.mapData, resolveMetersPerUnit(store.mapData, activeWorldSet?.units)) };
}

/** The map's shown shapes, copies of floor plans with all their pieces. */
function _shapes(store: MapStore): FreeShape[] {
  const { plans, ppm } = _library(store);
  return store.mapData ? withPieces(readToolShapes(store.mapData), plans, ppm) : [];
}

const _selected = (store: MapStore): FreeShape | undefined => {
  const id = _view().selectedShapeId;
  return id !== null ? _shapes(store).find((s) => s.id === id) : undefined;
};

/** Adds a shape of the panel's type (a ceiling with the panel's headroom) and selects it. */
const _add = (store: MapStore, points: Pt[]): number | null => {
  const { newShapeType: type, newCeilingHeadroomCm } = _view();
  const id = isCeilingType(shapeType(type)) ? store.addCeiling(points, shapeType(type) === CEILING_TYPE ? newCeilingHeadroomCm : OPEN_SKY)
    : store.addShape(points, { name: '', type });
  if (id !== null) _view().selectShape(id);
  return id;
};

// Polygon mode: the shared editor, for drawing only (it never has a shape of its own selected)
const _drawer = shapeEditor({
  read: () => [],
  selectedId: () => null,
  select: (id) => { if (id !== null) _view().selectShape(id); },
  add: _add,
  update: () => {},
  remove: () => {},
});

type Drag =
  | { kind: 'move'; id: number; from: Pt; start: Pt[]; moved: boolean; copy?: TmjObject }
  | { kind: 'corner'; id: number; index: number; points: Pt[]; moved: boolean; inserted: boolean }
  | { kind: 'turn'; id: number; centre: Pt; from: number; start: Pt[]; moved: boolean; copy?: TmjObject }
  | { kind: 'rectangle'; from: Pt; to: Pt };

let _drag: Drag | null = null;

/** The object of a shape that's a copy of a floor plan. */
const _copyOf = (s: FreeShape): TmjObject | undefined => (planOf(s.object) !== null ? s.object : undefined);

/** The plan a click places: the one picked in the panel, else the first that can be placed. */
export function planToPlace(plans: FloorPlan[], picked: string): FloorPlan | null {
  return plans.find((p) => p.name === picked) ?? plans.find(hasOutline) ?? plans[0] ?? null;
}

/**
 * The copy a click at `pos` places (Floor plan mode), or null when none can be: no plan with
 * an outline, a map without a scale, or a floor plan's own level. It's turned and mirrored
 * like the selected copy, so a row of houses is set up once.
 */
export function copyToPlace(store: MapStore, pos: Pt): CopyFields | null {
  if (parseLevelMapName(store.mapName)) return null;
  const { plans, ppm } = _library(store);
  const plan = planToPlace(plans, _view().placingPlan);
  const sel = _selected(store);
  return plan && ppm ? planCopy(plan, ppm, pos, sel && readCopy(sel.object)) : null;
}

/**
 * The shape from another map a click at `pos` means, given the open map's own shape there (if
 * any): only one much smaller than that, such as a parent's house on a field of this map's, and
 * not a version of that shape. Where both maps have a building, the open map's is meant.
 */
function _ghostAt(store: MapStore, pos: Pt, own: FreeShape | null): GhostShape | null {
  const hit = ghostShapeAt(shapesAcrossNow().ghosts, pos);
  if (!hit || !own) return hit?.ghost ?? null;
  return hit.area * 2 < shapeArea(own.points) && !isVersionOf(hit.ghost.key, objectKey(store.mapName, own.id), ghostShapesNow()) ? hit.ghost : null;
}

/** Whether a shape from another map can be copied to the open one: null, or why not. */
export function whyNotCopied(store: MapStore, ghost: GhostShape): string | null {
  const plan = planOf(ghost.object);
  if (plan === null) return null;
  const { plans, ppm } = _library(store);
  const found = plans.find((p) => p.name === plan);
  return !found ? `The floor plan "${plan}" isn't in the library` : !hasOutline(found) || !ppm ? `The floor plan "${plan}" has no outline to place` : null;
}

/**
 * Copies a shape of a map above to the open map, linked to the original (`refines`): from then on
 * this map's version shows in this map's area. A plain shape is copied where it's on the map
 * (`copyPieces`); a copy of a floor plan stays whole, on both sides of a world that wraps if it
 * shows there. Selects the first piece; one undo step.
 */
export function copyGhostShape(store: MapStore, ghost: GhostShape): number | null {
  if (whyNotCopied(store, ghost) !== null) return null;
  const { object, copies } = ghost;
  const properties = [
    ...otherProperties(object).filter((p) => p.name !== REFINES_PROPERTY),
    { name: REFINES_PROPERTY, type: 'string' as const, value: ghost.key },
  ];
  const copy = readCopy(object);
  const step = `copy ${ghost.key}`;
  let ids: (number | null)[];
  if (copy) {
    const { plans, ppm } = _library(store);
    const at = apply(ghost.source.toOpen, copyCentre(object));
    ids = copies.map(({ dx }) => {
      const fields = planCopy(plans.find((p) => p.name === copy.plan)!, ppm!, { x: at.x + dx, y: at.y }, copy, properties);
      return fields && store.addPlanCopy({ ...fields, name: object.name }, step);
    });
  } else {
    ids = copyPieces(ghost, store.mapData!).map((points) => store.addShape(points, { name: object.name ?? '', type: object.type ?? '', properties }, step));
  }
  const id = ids.find((i) => i !== null) ?? null;
  if (id !== null) _view().selectShape(id);
  return id;
}

/** The handle of the selected shape at `pos`, if any. */
function _handleAt(store: MapStore, sel: FreeShape, pos: MapPoint): Drag | null {
  const r = SHAPE_PICK_RADIUS_PX / store.zoom;
  const t = turnHandle(sel, store.zoom);
  if (Math.hypot(pos.x - t.x, pos.y - t.y) <= r) {
    const copy = _copyOf(sel);
    const centre = copy ? copyCentre(copy) : turnCentre(sel.points);
    return { kind: 'turn', id: sel.id, centre, from: Math.atan2(pos.y - centre.y, pos.x - centre.x), start: sel.points, moved: false, copy };
  }
  if (planOf(sel.object) !== null) return null; // its corners are its plan's
  const i = pointAt(sel.points, pos.x, pos.y, r);
  if (i >= 0) return { kind: 'corner', id: sel.id, index: i, points: sel.points, moved: false, inserted: false };
  const path = _closed(sel.points);
  const m = midpointAt(path, pos.x, pos.y, r);
  if (m >= 0) {
    const mid = { x: (path[m].x + path[m + 1].x) / 2, y: (path[m].y + path[m + 1].y) / 2 };
    const points = [...sel.points.slice(0, m + 1), mid, ...sel.points.slice(m + 1)];
    return { kind: 'corner', id: sel.id, index: m + 1, points, moved: false, inserted: true };
  }
  return null;
}

/** Removes the selected shape's selected corner, if it has more than three; returns whether it did. */
export function removeShapeCorner(store: MapStore): boolean {
  const s = _selected(store), i = _view().selectedPoint;
  if (!s || !cornerRemovable(s.points, i, MIN_SHAPE_CORNERS)) return false;
  store.updateShape(s.id, { points: s.points.filter((_, k) => k !== i) });
  _view().selectShape(s.id, null);
  return true;
}

export const shapeTool: Tool = {
  name: 'shapes',
  cursor: 'crosshair',

  picks(store, pos) {
    const mode = _view().shapeMode;
    if (!store.mapData || (mode !== 'select' && mode !== 'floorplan')) return false;
    const sel = _selected(store);
    if (sel && (mode === 'select' || _copyOf(sel)) && (_handleAt(store, sel, pos) || inShape(sel, pos.x, pos.y))) return true;
    if (mode === 'floorplan') return false;
    return shapeAt(_shapes(store), pos.x, pos.y) !== null || _ghostAt(store, pos, null) !== null;
  },

  onPress(_col, _row, store, pos) {
    if (!pos || !store.mapData) return;
    const mode = _view().shapeMode;
    if (mode === 'polygon') { _drawer.press(store, pos); return; }
    if (mode === 'rectangle') { _drag = { kind: 'rectangle', from: pos, to: pos }; return; }

    const sel = _selected(store);
    if (sel && (mode === 'select' || _copyOf(sel))) {
      const h = _handleAt(store, sel, pos);
      if (h) {
        if (h.kind === 'corner') {
          _view().selectShape(sel.id, h.index);
          if (h.inserted) _view().setShapeDrag({ id: sel.id, points: h.points });
        }
        _drag = h;
        return;
      }
      if (inShape(sel, pos.x, pos.y)) {
        _drag = { kind: 'move', id: sel.id, from: pos, start: sel.points, moved: false, copy: _copyOf(sel) };
        return;
      }
    }
    if (mode === 'floorplan') {
      const copy = copyToPlace(store, pos);
      const id = copy && store.addPlanCopy(copy);
      if (id !== null) _view().selectShape(id);
      return;
    }
    const hit = shapeAt(_shapes(store), pos.x, pos.y);
    const ghost = _ghostAt(store, pos, hit);
    if (ghost) {
      _view().selectShape(null);
      _view().setSelectedGhost(ghost.key);
      return;
    }
    if (hit) {
      _view().selectShape(hit.id);
      _drag = { kind: 'move', id: hit.id, from: pos, start: hit.points, moved: false, copy: _copyOf(hit) };
      return;
    }
    _view().selectShape(null);
  },

  onDrag(_col, _row, store, pos) {
    if (!pos || !_drag) return;
    const d = _drag;
    switch (d.kind) {
      case 'rectangle':
        d.to = pos;
        _view().setShapeDrag({ id: -1, points: rectangleCorners(d.from, d.to) });
        return;
      case 'move': {
        const dx = pos.x - d.from.x, dy = pos.y - d.from.y;
        if (!d.moved && Math.hypot(dx, dy) * store.zoom < _MOVE_SLOP_PX) return;
        d.moved = true;
        _view().setShapeDrag({ id: d.id, points: movePoints(d.start, dx, dy), copy: d.copy && { x: d.copy.x + dx, y: d.copy.y + dy } });
        return;
      }
      case 'corner':
        d.moved = true;
        d.points = d.points.map((p, k) => (k === d.index ? { x: pos.x, y: pos.y } : p));
        _view().setShapeDrag({ id: d.id, points: d.points });
        return;
      case 'turn': {
        d.moved = true;
        const angle = Math.atan2(pos.y - d.centre.y, pos.x - d.centre.x) - d.from;
        if (d.copy) {
          // To the whole degree, like a location's facing
          const copy = turnedCopy(d.copy, Math.round((d.copy.rotation ?? 0) + (angle * 180) / Math.PI));
          _view().setShapeDrag({ id: d.id, points: polygonPoints({ ...d.copy, ...copy }), copy });
          return;
        }
        _view().setShapeDrag({ id: d.id, points: rotatePoints(d.start, d.centre, angle) });
        return;
      }
    }
  },

  onCancel() {
    _drag = null;
    _view().setShapeDrag(null);
    _drawer.cancel();
  },

  onRelease(store) {
    const d = _drag;
    const now = _view().shapeDrag;
    _drag = null;
    _view().setShapeDrag(null);
    if (!d) return;
    if (d.kind === 'rectangle') {
      // A click without a drag makes nothing
      const r = SHAPE_PICK_RADIUS_PX / store.zoom;
      if (Math.abs(d.to.x - d.from.x) >= r && Math.abs(d.to.y - d.from.y) >= r) _add(store, rectangleCorners(d.from, d.to));
      return;
    }
    if (d.kind === 'corner') {
      if (d.moved || d.inserted) store.updateShape(d.id, { points: d.points });
      return;
    }
    if (d.moved && now && now.id === d.id) store.updateShape(d.id, now.copy ? { copy: now.copy } : { points: now.points });
  },
};

/**
 * Keyboard for the Shapes tool; returns true when the key was used. Drawing a polygon:
 * Enter closes it, Backspace removes the last corner, Esc cancels it. Otherwise Esc
 * deselects (or, with nothing selected, goes back to Select), and Delete / Backspace
 * removes the selected corner or shape.
 */
export function shapeKey(key: string, store: MapStore): boolean {
  const view = _view();
  if (view.shapeMode === 'polygon' && view.draftLine) return _drawer.key(key, store);
  if (key === 'Escape') {
    if (view.selectedShapeId !== null || view.selectedGhost !== null) { view.selectShape(null); return true; }
    if (view.shapeMode !== 'select') { view.setShapeMode('select'); return true; }
    return false;
  }
  if (key !== 'Delete' && key !== 'Backspace') return false;
  const s = _selected(store);
  if (!s) return false;
  if (!removeShapeCorner(store)) {
    store.deleteShape(s.id);
    view.selectShape(null);
  }
  return true;
}
