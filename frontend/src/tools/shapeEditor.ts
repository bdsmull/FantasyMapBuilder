/**
 * Drawing and editing closed shapes (ceiling objects #45, regions #10): one editor,
 * given how to read and change its kind of shape.
 *
 * Drawing: click to add corners; click the first corner, double-click or Enter closes
 * the shape (three corners or more). Esc cancels; Backspace removes the last corner.
 * Editing: click a shape's outline to select it; drag its corners, or drag a side's
 * midpoint handle to insert one. Delete removes the selected corner (or the shape, if it
 * would get too small, or no corner is selected). Each change is one undo step.
 * Only outlines pick, so a new shape can be started inside another.
 */

import type { MapPoint } from './baseTool';
import type { MapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import type { Pt } from '../utils/lines';
import { pointAt, midpointAt, nearestOnLine } from '../utils/lines';

/** The fewest corners a closed shape can have. */
export const MIN_SHAPE_CORNERS = 3;

/** Whether the selected corner can be removed: one is selected and the shape keeps enough corners. */
export function cornerRemovable(points: readonly unknown[], selectedPoint: number | null): boolean {
  return selectedPoint !== null && selectedPoint >= 0 && selectedPoint < points.length && points.length > MIN_SHAPE_CORNERS;
}

/** Screen pixels around an outline, corner or handle that count as clicking it. */
export const SHAPE_PICK_RADIUS_PX = 8;
const _DOUBLE_CLICK_MS = 400;

export interface Shape { id: number; points: Pt[] }

/** One kind of closed shape: how to read, select and change them. */
export interface ShapeKind {
  read: (store: MapStore) => Shape[];
  selectedId: () => number | null;
  select: (id: number | null, point?: number | null) => void;
  /** Add a shape; returns its ID, or null when none was added. */
  add: (store: MapStore, points: Pt[]) => number | null;
  update: (store: MapStore, id: number, points: Pt[]) => void;
  remove: (store: MapStore, id: number) => void;
}

export interface ShapeEditor {
  /** Whether a shape's outline, or a handle of the selected one, is at `pos`. */
  picks: (store: MapStore, pos: MapPoint) => boolean;
  press: (store: MapStore, pos: MapPoint) => void;
  drag: (pos: MapPoint) => void;
  cancel: () => void;
  /** Ends a drag; returns whether one was in progress. */
  release: (store: MapStore) => boolean;
  /** Removes the selected shape's selected corner (see cornerRemovable); returns whether it did. */
  removeCorner: (store: MapStore) => boolean;
  /**
   * Keyboard; returns true when the key was used. Enter closes the shape, Esc cancels
   * (or deselects), Backspace removes the last drawn corner, Delete/Backspace removes the
   * selected corner or shape.
   */
  key: (key: string, store: MapStore) => boolean;
}

/** The outline as drawn (back to the first point). */
const _path = (points: Pt[]) => (points.length > 2 ? [...points, points[0]] : points);

const _view = () => useViewStore.getState();

export function shapeEditor(kind: ShapeKind): ShapeEditor {
  let drag: { id: number; index: number; points: MapPoint[]; inserted: boolean; moved: boolean } | null = null;
  let lastPress = { time: 0, x: 0, y: 0 };

  const selected = (store: MapStore) => {
    const id = kind.selectedId();
    return id !== null && store.mapData ? kind.read(store).find((s) => s.id === id) : undefined;
  };
  /** The topmost shape whose outline is within `r` of `pos`. */
  const outlineAt = (store: MapStore, pos: MapPoint, r: number) => {
    const shapes = kind.read(store);
    for (let i = shapes.length - 1; i >= 0; i--) if (nearestOnLine(_path(shapes[i].points), pos.x, pos.y).d <= r) return shapes[i];
    return null;
  };
  const removeCorner = (store: MapStore) => {
    const s = selected(store), i = _view().selectedPoint;
    if (!s || !cornerRemovable(s.points, i)) return false;
    kind.update(store, s.id, s.points.filter((_, k) => k !== i));
    kind.select(s.id, null);
    return true;
  };
  const finish = (store: MapStore) => {
    const draft = _view().draftLine;
    _view().setDraftLine(null);
    if (!draft || draft.length < 3) return;
    const id = kind.add(store, draft);
    if (id !== null) kind.select(id);
  };

  return {
    picks(store, pos) {
      if (!store.mapData) return false;
      const r = SHAPE_PICK_RADIUS_PX / store.zoom, sel = selected(store);
      return (!!sel && (pointAt(sel.points, pos.x, pos.y, r) >= 0 || midpointAt(_path(sel.points), pos.x, pos.y, r) >= 0))
        || outlineAt(store, pos, r) !== null;
    },

    press(store, pos) {
      if (!store.mapData) return;
      const r = SHAPE_PICK_RADIUS_PX / store.zoom;
      const now = Date.now();
      const isDouble = now - lastPress.time < _DOUBLE_CLICK_MS && Math.hypot(pos.x - lastPress.x, pos.y - lastPress.y) <= r;
      lastPress = { time: now, x: pos.x, y: pos.y };

      const draft = _view().draftLine;
      if (draft) {
        if (draft.length >= 3 && (isDouble || Math.hypot(pos.x - draft[0].x, pos.y - draft[0].y) <= r)) { finish(store); return; }
        if (isDouble) return; // the second click of a double-click on a draft too small to close
        _view().setDraftLine([...draft, pos]);
        return;
      }

      const sel = selected(store);
      if (sel) {
        const i = pointAt(sel.points, pos.x, pos.y, r);
        if (i >= 0) {
          kind.select(sel.id, i);
          drag = { id: sel.id, index: i, points: sel.points, inserted: false, moved: false };
          return;
        }
        const path = _path(sel.points);
        const m = midpointAt(path, pos.x, pos.y, r);
        if (m >= 0) {
          const mid = { x: (path[m].x + path[m + 1].x) / 2, y: (path[m].y + path[m + 1].y) / 2 };
          const points = [...sel.points.slice(0, m + 1), mid, ...sel.points.slice(m + 1)];
          kind.select(sel.id, m + 1);
          _view().setDragPoints(points);
          drag = { id: sel.id, index: m + 1, points, inserted: true, moved: false };
          return;
        }
      }

      const hit = outlineAt(store, pos, r);
      if (hit) { kind.select(hit.id); return; }
      // A click off any shape deselects; the next click starts one
      if (sel) { kind.select(null); return; }
      _view().setDraftLine([pos]);
    },

    drag(pos) {
      if (!drag) return;
      const d = drag;
      d.moved = true;
      d.points = d.points.map((p, k) => (k === d.index ? { x: pos.x, y: pos.y } : p));
      _view().setDragPoints(d.points);
    },

    cancel() {
      drag = null;
      _view().setDragPoints(null);
    },

    release(store) {
      const d = drag;
      drag = null;
      _view().setDragPoints(null);
      if (d && (d.moved || d.inserted)) kind.update(store, d.id, d.points);
      return d !== null;
    },

    removeCorner,

    key(key, store) {
      const view = _view();
      if (view.draftLine) {
        if (key === 'Enter') { finish(store); return true; }
        if (key === 'Escape') { view.setDraftLine(null); return true; }
        if (key === 'Backspace') {
          const rest = view.draftLine.slice(0, -1);
          view.setDraftLine(rest.length ? rest : null);
          return true;
        }
        return false;
      }
      if (kind.selectedId() === null) return false;
      if (key === 'Escape') { kind.select(null); return true; }
      if (key !== 'Delete' && key !== 'Backspace') return false;
      const s = selected(store);
      if (!s) { kind.select(null); return true; }
      if (!removeCorner(store)) {
        kind.remove(store, s.id);
        kind.select(null);
      }
      return true;
    },
  };
}
