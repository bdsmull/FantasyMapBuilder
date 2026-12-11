import React from 'react';
import { useMapStore, type MapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { cornerRemovable } from '../utils/lines';

interface Props {
  /** The selected shape's points. */
  points: readonly unknown[];
  /** The fewest points the shape can have (3 for a closed shape, 2 for an open contour). */
  min: number;
  /** What a point is called: "corner" (regions, ceilings) or "point" (contours). */
  noun: 'corner' | 'point';
  /** What the shape is called, for the tooltip ("region", "shape", "contour"). */
  shape: string;
  /** Removes the selected point (the tool's own step, as the Delete key uses). */
  remove: (store: MapStore) => boolean;
}

/**
 * The panels' Delete corner / Delete point button: removes the selected shape's selected
 * point without a keyboard. Enabled only while a point is selected and the shape has more
 * than its fewest points.
 */
export const DeleteCornerButton: React.FC<Props> = ({ points, min, noun, shape, remove }) => {
  const selectedPoint = useViewStore((s) => s.selectedPoint);
  const title = points.length <= min
    ? `A ${shape} needs at least ${min} ${noun}s`
    : selectedPoint === null ? `Click a ${noun} on the map to select it first` : `Remove the selected ${noun} (Delete)`;
  return (
    <button
      style={{ fontSize: 11, marginRight: 6 }}
      disabled={!cornerRemovable(points, selectedPoint, min)}
      title={title}
      onClick={() => remove(useMapStore.getState())}
    >
      Delete {noun}
    </button>
  );
};
