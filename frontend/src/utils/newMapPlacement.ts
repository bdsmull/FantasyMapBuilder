/**
 * Placing a new map under another as it's made (NewMapDialog): where it goes on its parent,
 * and the scale it starts at.
 */
import type { TmjMap } from '../types/tmj';
import { MAP_SCALES } from '../data/mapScales';
import { placementAt } from './worldSetUtils';
import { pixelToCell } from './worldSurface';
import type { WorldSetNode } from '../types/worldSet';

/** The next finer scale than a map's (a town under a city), or null for the finest or none. */
export function finerScale(scale: string | undefined): string | null {
  const i = MAP_SCALES.findIndex((s) => s.id === scale);
  return i > 0 ? MAP_SCALES[i - 1].id : null;
}

/** The map pixel in the middle of the view. */
export function viewCentre(zoom: number, pan: { x: number; y: number }, view: { width: number; height: number }): { x: number; y: number } {
  return { x: (view.width / 2 - pan.x) / zoom, y: (view.height / 2 - pan.y) / zoom };
}

/**
 * The world set node for a new map centred at `at` (map pixels on `parent`; the middle of the
 * parent when not given). Without both cell sizes it's anchored at that cell.
 */
export function childNodeAt(
  name: string, child: TmjMap, childMPU: number | undefined, parentName: string, parent: TmjMap, parentMPU: number | undefined,
  at?: { x: number; y: number },
): WorldSetNode {
  const { u, v } = at ? pixelToCell(parent, at.x, at.y) : { u: parent.width / 2, v: parent.height / 2 };
  const cu = Math.min(Math.max(u, 0), parent.width - 1e-6), cv = Math.min(Math.max(v, 0), parent.height - 1e-6);
  const { anchor, offset } = childMPU && parentMPU
    ? placementAt(child.width, child.height, childMPU, parentMPU, cu, cv)
    : { anchor: { col: Math.floor(cu), row: Math.floor(cv) }, offset: null };
  return { mapName: name, parentMapName: parentName, parentAnchor: anchor, ...(offset ? { parentOffset: offset } : {}), z: 0, zLabel: null };
}
