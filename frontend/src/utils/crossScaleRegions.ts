/**
 * Named regions across map scales (#82): the regions drawn on the maps above and below the open
 * one, placed on it (see crossScale.ts), read-only.
 *
 * Shapes with the same name are one region (regions.ts), so where the open map or a nearer one
 * draws a name, a map further away doesn't draw it again (`distinctRegions`).
 */
import { isObjectLayer } from '../types/tmj';
import type { TmjMap } from '../types/tmj';
import type { MapsShown, Rect, RelatedMap } from './crossScale';
import { ghostShown, showsAt } from './crossScale';
import { areaCopyAt, placeArea } from './crossScaleAreas';
import type { GhostArea } from './crossScaleAreas';
import { readRegions, regionKey } from './regions';
import type { RegionHit } from './regions';
import { reachShifts, wrapPixelX } from './worldWrap';

export type GhostRegion = GhostArea;

/** The regions of a map except those hidden by themselves (in Tiled); a hidden layer's count, as its lines do. */
function _regions(map: TmjMap) {
  const hidden = new Set(map.layers.flatMap((l) => (isObjectLayer(l) ? l.objects.filter((o) => o.visible === false).map((o) => o.id) : [])));
  return readRegions(map).filter((r) => !hidden.has(r.id));
}

/** The regions of every related map that reach the open map. `turn`: one turn of the world (worldTurn). */
export function ghostRegions(related: RelatedMap[], openRect: Rect, turn = 0): GhostRegion[] {
  return related.flatMap((source) => _regions(source.map).flatMap((r) => placeArea(source, r.id, r.name.trim(), [r.points], openRect, turn) ?? []));
}

/**
 * The regions of the groups shown, the furthest map's first (drawing order), less those whose
 * name the open map draws (`ownNames`) or a nearer map has the same way (above or below).
 */
export function distinctRegions(ghosts: GhostRegion[], ownNames: string[], shown: Pick<MapsShown, 'above' | 'below'>): GhostRegion[] {
  const own = new Set(ownNames.map(regionKey));
  const on = ghosts.filter((g) => ghostShown(g, { here: true, ...shown }));
  const nearer = (g: GhostRegion) => on.some((o) => Math.sign(o.source.depth) === Math.sign(g.source.depth)
    && Math.abs(o.source.depth) < Math.abs(g.source.depth) && regionKey(o.name) === regionKey(g.name));
  return on
    .filter((g) => !g.name || (!own.has(regionKey(g.name)) && !nearer(g)))
    .sort((a, b) => Math.abs(b.source.depth) - Math.abs(a.source.depth));
}

/** Those of them that are drawn: not the ones that cover the open map. */
export const shownGhostRegions = (...args: Parameters<typeof distinctRegions>): GhostRegion[] => distinctRegions(...args).filter((g) => !g.covers);

/**
 * The regions of the maps below that hold pixel (x, y) of the open map, for Inspect: after the
 * `found` ones (regionsAt: this map's and those above), less the names already there.
 */
export function withRegionsBelow(found: RegionHit[], ghosts: GhostRegion[], map: TmjMap, x: number, y: number): RegionHit[] {
  const out = [...found], named = new Set(found.map((r) => regionKey(r.name)));
  const spots = reachShifts(map).map((s) => ({ x: wrapPixelX(map, x) + s, y }));
  for (const g of ghosts) {
    if (g.source.depth < 0 || !g.name || named.has(regionKey(g.name))) continue;
    if (!spots.some((p) => showsAt({ ghost: g, exclude: [] }, p) && areaCopyAt(g, p))) continue;
    named.add(regionKey(g.name));
    out.push({ name: g.name, mapName: g.source.name, id: g.id, inherited: true });
  }
  return out;
}
