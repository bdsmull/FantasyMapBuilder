/**
 * Fill a child map's terrain from its parent's.
 *
 * Each child cell takes the terrain of the parent cell under its centre, so a parent
 * cell becomes a patch of child cells to paint detail into. Terrains are matched as in
 * the terrain check (terrainMismatch.ts): by `code`, else by name. When the child's
 * tilesets lack the parent's terrain, another variant of it is used (deep water for
 * ocean, small mountains for large ones); with none, the cells are left empty and the
 * terrain is reported.
 *
 * Only empty cells are filled (no tile on any tile layer); painting goes on the child's
 * lowest tile layer.
 */

import type { TmjMap } from '../types/tmj';
import { isTileLayer } from '../types/tmj';
import { cellCenter } from '../canvas/canvasUtils';
import type { Affine } from './crossScaleLines';
import { apply } from './crossScaleLines';
import { cellLookup, groundAt, terrainTable } from './terrainMismatch';
import { turnPx } from './worldWrap';

export interface TerrainFill {
  /** The cells to paint, ready for the store's applyTileChanges. */
  changes: { layerIndex: number; col: number; row: number; newGid: number }[];
  /** Empty child cells that lie over the parent. */
  over: number;
  /** Parent terrains the child has no tile for (their cells stay empty). */
  unmatched: string[];
}

/** Whether a map has no tiles at all. */
export function isBlank(map: TmjMap): boolean {
  return map.layers.every((l) => !isTileLayer(l) || l.data.every((g) => !g));
}

/** `map` with a fill's tiles painted in (for a map that isn't open in the editor). */
export function applyFill(map: TmjMap, changes: TerrainFill['changes']): TmjMap {
  const layers = map.layers.map((l) => (isTileLayer(l) ? { ...l, data: [...l.data] } : l));
  for (const c of changes) {
    const l = layers[c.layerIndex];
    if (isTileLayer(l)) l.data[c.row * l.width + c.col] = c.newGid;
  }
  return { ...map, layers };
}

/**
 * The tiles that fill `child`'s empty cells from `parent`. `childToParent` maps the
 * child's pixels to the parent's.
 */
export function fillFromParent(parent: TmjMap, child: TmjMap, childToParent: Affine): TerrainFill {
  const out: TerrainFill = { changes: [], over: 0, unmatched: [] };
  const parentCell = cellLookup(parent);
  const turn = turnPx(parent);
  // On a world that wraps, the child may sit a turn to either side of the parent's cells
  const shifts = turn ? [0, -turn, turn] : [0];
  const parentTable = terrainTable(parent), childTable = terrainTable(child);
  const gidFor = new Map<string, number | null>();
  const unmatched = new Set<string>();

  for (let row = 0; row < child.height; row++) {
    for (let col = 0; col < child.width; col++) {
      const ground = groundAt(child, col, row);
      if (ground.gid || ground.layerIndex < 0) continue;
      const p = apply(childToParent, cellCenter(child, col, row));
      let cell: { col: number; row: number } | null = null;
      for (const s of shifts) {
        cell = parentCell(p.x + s, p.y);
        if (cell) break;
      }
      if (!cell) continue;
      out.over++;
      const info = parentTable.info(groundAt(parent, cell.col, cell.row).gid);
      if (!info) continue;
      let gid = gidFor.get(info.key);
      if (gid === undefined) {
        gid = childTable.gidFor(info.key) ?? childTable.gidForFamily(info.family) ?? null;
        gidFor.set(info.key, gid);
      }
      if (gid === null) {
        unmatched.add(info.name);
        continue;
      }
      out.changes.push({ layerIndex: ground.layerIndex, col, row, newGid: gid });
    }
  }
  out.unmatched = [...unmatched].sort();
  return out;
}
