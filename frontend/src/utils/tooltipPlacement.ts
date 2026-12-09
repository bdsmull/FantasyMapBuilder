/**
 * Where to put a tooltip that follows the cursor: below and to the right of it, flipped
 * to the left and/or above when that would run past the edge of the window, and kept
 * inside the window when it doesn't fit either way.
 */

/** Gap between the cursor and the tooltip, px. */
export const TOOLTIP_OFFSET = 12;
/** Space kept between the tooltip and the window edge, px. */
const _EDGE_MARGIN = 4;

export interface TooltipPlacement {
  left: number;
  top: number;
}

function _axis(cursor: number, size: number, viewport: number, offset: number): number {
  const after = cursor + offset;
  if (after + size <= viewport - _EDGE_MARGIN) return after;
  const before = cursor - offset - size;
  if (before >= _EDGE_MARGIN) return before;
  // Fits neither side: as far from the edges as it can be
  return Math.max(_EDGE_MARGIN, Math.min(after, viewport - _EDGE_MARGIN - size));
}

/** Top-left corner for a `width` × `height` tooltip at cursor (`x`, `y`) in a `viewportW` × `viewportH` window. */
export function placeTooltip(
  x: number, y: number, width: number, height: number,
  viewportW: number, viewportH: number, offset = TOOLTIP_OFFSET,
): TooltipPlacement {
  return {
    left: _axis(x, width, viewportW, offset),
    top: _axis(y, height, viewportH, offset),
  };
}
