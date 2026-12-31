/**
 * Giving a placed map another parent (#116): where on the new parent it goes to stay at the same
 * place in the world. Its anchor counts the old parent's cells, which mean nothing on the new one.
 */
import type { WorldSetNode } from '../types/worldSet';
import { mapFrame, pixelToWorld, worldToPixel } from './worldCoords';
import type { WorldMapSource } from './worldCoords';
import { cellToPixel, pixelToCell } from './worldSurface';
import { placementAt } from './worldSetUtils';

export type NewParentPlace =
  | { anchor: { col: number; row: number }; offset: { x: number; y: number } | null }
  /** Why its place can't be kept, for the user. */
  | { problem: string };

/** The maps it takes to place `names` in the world: themselves and every map above them. */
export function withMapsAbove(nodes: WorldSetNode[], names: string[]): string[] {
  const parent = new Map(nodes.map((n) => [n.mapName, n.parentMapName]));
  const found = new Set<string>();
  for (const name of names) {
    for (let at: string | null | undefined = name; at && !found.has(at); at = parent.get(at)) found.add(at);
  }
  return [...found];
}

/** Where map `name`, placed now, goes on `parentName` to keep its centre where it is in the world. */
export function placeOnNewParent(
  name: string, parentName: string, nodes: WorldSetNode[], lookup: (name: string) => WorldMapSource | undefined,
): NewParentPlace {
  const child = lookup(name), parent = lookup(parentName);
  if (!child) return { problem: `"${name}" has no scale, or its file can't be read` };
  if (!parent) return { problem: `"${parentName}" has no scale, or its file can't be read` };
  const from = mapFrame(name, nodes, lookup), to = mapFrame(parentName, nodes, lookup);
  if (!from || !to) return { problem: `a map above "${from ? parentName : name}" has no scale, or its file can't be read` };
  if (from.root !== to.root) return { problem: `"${parentName}" isn't part of the same world` };
  const middle = cellToPixel(child.map, child.map.width / 2, child.map.height / 2);
  const world = pixelToWorld(from, child.map, middle.x, middle.y);
  const at = worldToPixel(to, parent.map, world.x, world.y);
  const { u, v } = pixelToCell(parent.map, at.x, at.y);
  if (!(u >= 0 && v >= 0 && u < parent.map.width && v < parent.map.height)) return { problem: `"${parentName}" doesn't cover that spot` };
  return placementAt(child.map.width, child.map.height, child.mpu, parent.mpu, u, v);
}
