/**
 * Ceiling mode of the Height tool (#45): draw and edit ceiling objects, closed shapes
 * with their own headroom (a low passage, a tall hall, an overhang). New shapes get the
 * headroom set in the panel. Drawing and editing work as for any closed shape (see
 * shapeEditor.ts).
 */

import type { MapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { readCeilings, DEFAULT_CEILING_HEADROOM_CM } from '../utils/ceilings';
import { shapeEditor, SHAPE_PICK_RADIUS_PX } from './shapeEditor';

/** Screen pixels around an outline, corner or handle that count as clicking it. */
export const CEILING_PICK_RADIUS_PX = SHAPE_PICK_RADIUS_PX;

/** Headroom for new ceiling objects. */
export const newCeilingHeadroomCm = (store: MapStore) => store.heightBrush.ceilingHeadroomCm ?? DEFAULT_CEILING_HEADROOM_CM;

const _editor = shapeEditor({
  read: (store) => (store.mapData ? readCeilings(store.mapData) : []),
  selectedId: () => useViewStore.getState().selectedCeilingId,
  select: (id, point) => useViewStore.getState().selectCeiling(id, point),
  add: (store, points) => store.addCeiling(points, newCeilingHeadroomCm(store)),
  update: (store, id, points) => store.updateCeiling(id, { points }),
  remove: (store, id) => store.deleteCeiling(id),
});

/** Whether a ceiling shape's outline, or a handle of the selected one, is at `pos`. */
export const ceilingPicks = _editor.picks;
export const ceilingPress = _editor.press;
/** The panel's Delete corner: removes the selected ceiling shape's selected corner, if it has more than three. */
export const removeCeilingCorner = _editor.removeCorner;
export const ceilingDrag = _editor.drag;
export const ceilingCancel = _editor.cancel;
/** Ends a drag; returns whether one was in progress. */
export const ceilingRelease = _editor.release;
/** Keyboard for Ceiling mode; returns true when the key was used (see ShapeEditor.key). */
export const ceilingKey = _editor.key;
