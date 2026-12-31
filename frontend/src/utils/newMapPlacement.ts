/**
 * Placing a new map under another as it's made (NewMapDialog): where it goes on its parent,
 * and the scale it starts at.
 */
import type { TmjMap } from '../types/tmj';
import { MAP_SCALES } from '../data/mapScales';
import { placementAt } from './worldSetUtils';
import { pixelToCell } from './worldSurface';
import type { WorldSetNode } from '../types/worldSet';
import { applyFill, fillFromParent, isBlank } from './terrainFill';
import { childToParent } from './crossScale';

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
 * parent when not given), on the ground unless `level` says otherwise. Without both cell sizes it's anchored at that cell.
 */
export function childNodeAt(
  name: string, child: TmjMap, childMPU: number | undefined, parentName: string, parent: TmjMap, parentMPU: number | undefined,
  at?: { x: number; y: number }, level: Pick<WorldSetNode, 'z' | 'zLabel'> = { z: 0, zLabel: null },
): WorldSetNode {
  const { u, v } = at ? pixelToCell(parent, at.x, at.y) : { u: parent.width / 2, v: parent.height / 2 };
  const cu = Math.min(Math.max(u, 0), parent.width - 1e-6), cv = Math.min(Math.max(v, 0), parent.height - 1e-6);
  const { anchor, offset } = childMPU && parentMPU
    ? placementAt(child.width, child.height, childMPU, parentMPU, cu, cv)
    : { anchor: { col: Math.floor(cu), row: Math.floor(cv) }, offset: null };
  return { mapName: name, parentMapName: parentName, parentAnchor: anchor, ...(offset ? { parentOffset: offset } : {}), z: level.z, zLabel: level.zLabel ?? null };
}

/**
 * A blank new map placed by `node` with its parent's terrain, as placing a blank map does in
 * the World Sets dialog: each cell gets the terrain of the parent cell under its centre.
 * The same map when it has tiles already, is above or below ground, or either cell size is unknown.
 */
export function withParentTerrain(child: TmjMap, childMPU: number | undefined, node: WorldSetNode, parent: TmjMap, parentMPU: number | undefined): TmjMap {
  if (!childMPU || !parentMPU || !node.parentAnchor || node.z !== 0 || !isBlank(child)) return child;
  const fill = fillFromParent(parent, child, childToParent(child, childMPU, parent, parentMPU, node.parentAnchor, node.parentOffset ?? null));
  return fill.changes.length ? applyFill(child, fill.changes) : child;
}
