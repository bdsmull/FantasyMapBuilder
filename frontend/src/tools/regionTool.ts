/**
 * The Regions tool (#10): draw and edit named regions, closed shapes such as a kingdom,
 * a forest or "the Bowl". A new region gets the next free name ("Region 1", …) and is
 * selected, so it can be renamed in the tool panel. Drawing and editing work as for any
 * closed shape (see shapeEditor.ts); a region can be drawn inside another.
 */

import type { Tool } from './baseTool';
import { useViewStore } from '../store/viewStore';
import { readRegions, newRegionName } from '../utils/regions';
import { shapeEditor } from './shapeEditor';

const _editor = shapeEditor({
  read: (store) => (store.mapData ? readRegions(store.mapData) : []),
  selectedId: () => useViewStore.getState().selectedRegionId,
  select: (id, point) => useViewStore.getState().selectRegion(id, point),
  add: (store, points) => (store.mapData ? store.addRegion(points, newRegionName(store.mapData)) : null),
  update: (store, id, points) => store.updateRegion(id, { points }),
  remove: (store, id) => store.deleteRegion(id),
});

export const regionTool: Tool = {
  name: 'regions',
  cursor: 'crosshair',
  picks: (store, pos) => _editor.picks(store, pos),
  onPress(_col, _row, store, pos) { if (pos) _editor.press(store, pos); },
  onDrag(_col, _row, _store, pos) { if (pos) _editor.drag(pos); },
  onCancel() { _editor.cancel(); },
  onRelease(store) { _editor.release(store); },
};

/** Keyboard for the Regions tool; returns true when the key was used (see ShapeEditor.key). */
export const regionKey = _editor.key;

/** The panel's Delete corner: removes the selected region's selected corner, if it has more than three. */
export const removeRegionCorner = _editor.removeCorner;
