/**
 * The heights of the left panel's sections above Layers, set by dragging the dividers under them
 * (components/SectionDivider.tsx) and remembered in this browser. Layers takes what's left.
 */

export type SectionId = 'maps' | 'floorPlans';
export type SectionHeights = Record<SectionId, number>;

/** Until they're changed, or after a double-click on a divider. */
export const USUAL_HEIGHTS: SectionHeights = { maps: 200, floorPlans: 200 };
/** The least a section shrinks to, open: its header and a row or two. App.css has it too, for a small window. */
export const MIN_SECTION_PX = 100;

const _KEY = 'sectionHeight.';

/** The heights on both sides of a divider moved down by `by` px: neither goes below its smallest. */
export function moveDivider(above: number, below: number, by: number): { above: number; below: number } {
  // One that's already smaller (in a small window) can grow, but not shrink further
  const up = Math.min(0, MIN_SECTION_PX - above), down = Math.max(0, below - MIN_SECTION_PX);
  const moved = Math.round(Math.max(up, Math.min(by, down)));
  return { above: above + moved, below: below - moved };
}

export function storedHeights(): SectionHeights {
  const read = (id: SectionId) => {
    try {
      const n = typeof localStorage !== 'undefined' ? Number(localStorage.getItem(_KEY + id)) : 0;
      return Number.isFinite(n) && n >= MIN_SECTION_PX ? n : USUAL_HEIGHTS[id];
    } catch {
      return USUAL_HEIGHTS[id];
    }
  };
  return { maps: read('maps'), floorPlans: read('floorPlans') };
}

export function storeHeights(heights: SectionHeights): void {
  try {
    if (typeof localStorage === 'undefined') return;
    for (const id of ['maps', 'floorPlans'] as const) localStorage.setItem(_KEY + id, String(heights[id]));
  } catch { /* not stored */ }
}
