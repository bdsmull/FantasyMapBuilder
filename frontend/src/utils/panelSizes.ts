/**
 * The side panels' sizes, set by dragging their edges (components/PanelSizer.tsx) and
 * remembered in this browser. They reach the layout as CSS variables on the page, so a drag
 * moves the panels without drawing the whole editor again.
 *
 * - `left`: the left panel's width (also when it slides in from ☰ on narrow screens);
 * - `right`: the tool panel's width;
 * - `tools`: the tool panel's height on narrow screens, where it sits under the map.
 *
 * App.css also keeps each within a share of the window, so the map always has room: a size
 * set in a big window comes back when the window is big again.
 */

export type PanelId = 'left' | 'right' | 'tools';

interface PanelSize {
  /** The CSS variable the layout reads. */
  variable: string;
  min: number;
  /** The most of the window (its width, or height for `tools`) it takes: as in App.css. */
  share: number;
  /** The same on narrow screens, when it's different there (the left panel slides in over the map). */
  narrowShare?: number;
  /** The size until it's changed, or after a double-click; `tools` follows the window's height. */
  initial: (windowSize: number) => number;
}

export const PANEL_SIZES: Record<PanelId, PanelSize> = {
  left: { variable: '--left-size', min: 150, share: 0.4, narrowShare: 0.8, initial: () => 190 },
  right: { variable: '--right-size', min: 190, share: 0.4, initial: () => 230 },
  tools: { variable: '--tools-size', min: 90, share: 0.7, initial: (h) => Math.round(h * 0.38) },
};

/** The widest window with the narrow layout, as in App.css. */
const _NARROW_PX = 1024;

const _KEY = 'panelSize.';

/** A size kept within the panel's limits for a window (its width, or height for `tools`). */
export function clampPanelSize(id: PanelId, size: number, windowSize: number): number {
  const { min, share: usual, narrowShare } = PANEL_SIZES[id];
  const share = windowSize <= _NARROW_PX ? narrowShare ?? usual : usual;
  return Math.round(Math.max(min, Math.min(size, windowSize * share)));
}

/** The size chosen for a panel, or null when it has never been changed (or was reset). */
export function storedPanelSize(id: PanelId): number | null {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(_KEY + id) : null;
    const n = v === null ? NaN : Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** Remember a panel's size; null: back to its initial size. */
export function storePanelSize(id: PanelId, size: number | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (size === null) localStorage.removeItem(_KEY + id);
    else localStorage.setItem(_KEY + id, String(size));
  } catch { /* not stored */ }
}

/** Give the page a panel's size (null: the stylesheet's own). */
export function applyPanelSize(id: PanelId, size: number | null): void {
  const { variable } = PANEL_SIZES[id];
  if (size === null) document.documentElement.style.removeProperty(variable);
  else document.documentElement.style.setProperty(variable, `${size}px`);
}
