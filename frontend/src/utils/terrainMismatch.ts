/**
 * Parent terrain vs. child maps (#11).
 *
 * Every map's terrain is painted by hand; nothing is derived. A parent cell that a
 * child map covers should still agree with what the child shows there, so the editor
 * compares them and offers to repaint the cells that disagree (never automatically).
 *
 * For each parent cell the child covers at least half of, the child's ground is sampled
 * on a grid over the cell. A cell's ground is its lowest painted tile.
 *   - If the parent's tilesets have the child's main terrain there (the same `code`;
 *     built-in tiles from before 2.2.0 count as their codes; tiles without one by name),
 *     terrains are compared directly: the cell disagrees when its own terrain, or a
 *     variant of it (deep or shallow water, large or small mountains, high or low ice),
 *     makes up less than a quarter of the child's ground under it. Updating it paints
 *     the child's main terrain.
 *   - Otherwise (e.g. a town tileset under a world one) only water vs. land is compared:
 *     a land cell disagrees when over three quarters of the child's ground under it is
 *     water, a water cell when under a quarter is. These can't be updated: the parent
 *     has no tile for the child's terrain.
 * An unpainted parent cell over a painted child disagrees.
 *
 * Positions are matched with the same placement as elevation and roads (affine maps
 * between the two maps' pixels, see crossScaleLines.ts).
 */

import type { TmjMap, TmjTileEntry } from '../types/tmj';
import { isTileLayer, tilesetForGid } from '../types/tmj';
import { tileSymbol } from '../canvas/terrainSymbols';
import { cellCenter } from '../canvas/canvasUtils';
import { hexLayout, pixelToHex } from '../canvas/hexGeometry';
import { cellToPixel, pixelToCell } from './worldSurface';
import type { Affine, Rect } from './crossScaleLines';
import { apply, applyRect, invert, mapExtent } from './crossScaleLines';
import { mod, turnPx, wrapsX } from './worldWrap';

/** A parent cell is checked when the child covers at least this share of it. */
export const MIN_COVER = 0.5;
/** The parent's terrain must make up at least this share of the child's ground under the cell. */
export const MIN_SHARE = 0.25;
/** Most samples per axis over one parent cell. */
const _MAX_SAMPLES = 16;
/** Most samples for one child, so a check after each edit stays quick: fewer per cell over big areas. */
const _SAMPLE_BUDGET = 400_000;

const _GID_MASK = 0x0fffffff; // strip Tiled's flip flags

/**
 * Codes of the built-in tiles as named before 2.2.0, which had no `code` (copies of them
 * live on in older world sets), so they compare equal to the coded tiles that replaced them.
 */
const _LEGACY_CODES: Record<string, string> = {
  // Coarse Detail ("Default Hex")
  plains: 'p', forest: 'f', hills: 'h', mountains: 'M', ocean: 'O', coast: 'o',
  desert: 'D', swamp: 's', tundra: 'u', volcano: 'v', city: 'C', dungeon: 'c',
  // Fine Detail ("Default Tile")
  grass: 'g', dirt: 'e', sand: 'b', 'stone floor': 'n', water: 'w', 'deep water': 'W', snow: 'i',
  lava: 'V', 'stone wall': 'N', 'brick wall': 'B', 'ice wall': 'K', tree: 'y', rock: 'k',
  chest: 'x', door: 'E', spawn: 'A',
};

const _WATER_WORDS = /\b(water|ocean|sea|lake|river|pond|lagoon|bay)\b/i;

/** What a tile means for the comparison. */
export interface TerrainInfo {
  /** `c:<code>` (a built-in tile from before codes counts as its code), or `n:<name>` for a tile without one: equal keys are the same terrain. */
  key: string;
  /**
   * Variants of one terrain share a family (deep and shallow water, large and small
   * mountains, high and low ice): a coarse map's "Coast" over a child's ocean is no
   * disagreement. From the tile's symbol; otherwise the key.
   */
  family: string;
  name: string;
  water: boolean;
}

/** A terrain symbol's family: water of any depth, mountains of either size, ice high or low. */
function _family(symbol: string): string {
  if (symbol.startsWith('water-')) return 'water';
  return symbol.replace(/-(large|small|high|low)$/, '');
}

function _info(entry: TmjTileEntry | undefined, tilesetName: string, id: number): TerrainInfo {
  const name = (entry?.type ?? '').trim();
  const own = entry?.properties?.find((p) => p.name === 'code')?.value;
  const code = typeof own === 'string' && own !== '' ? own : _LEGACY_CODES[name.toLowerCase()];
  const key = code ? `c:${code}`
    : name ? `n:${name.toLowerCase()}`
    : `t:${tilesetName}#${id}`;
  const symbol = tileSymbol(entry);
  return {
    key,
    family: symbol ? `f:${_family(symbol)}` : key,
    name: name || `${tilesetName} #${id}`,
    water: symbol ? symbol.startsWith('water-') : _WATER_WORDS.test(name),
  };
}

/** A map's tiles, by GID, and its GIDs by terrain key. */
export interface TerrainTable {
  info: (gid: number) => TerrainInfo | null;
  /** The map's tile for a terrain key (the first one, in tileset order). */
  gidFor: (key: string) => number | undefined;
  /** The map's first tile of a terrain family (another variant of the terrain). */
  gidForFamily: (family: string) => number | undefined;
}

export function terrainTable(map: TmjMap): TerrainTable {
  const byGid = new Map<number, TerrainInfo>();
  const byKey = new Map<string, number>();
  const byFamily = new Map<string, number>();
  for (const ts of map.tilesets) {
    for (const tile of ts.tiles ?? []) {
      const gid = ts.firstgid + tile.id;
      const info = _info(tile, ts.name, tile.id);
      byGid.set(gid, info);
      if (!byKey.has(info.key)) byKey.set(info.key, gid);
      if (!byFamily.has(info.family)) byFamily.set(info.family, gid);
    }
  }
  return {
    info: (gid) => {
      const g = gid & _GID_MASK;
      if (!g) return null;
      let info = byGid.get(g);
      if (!info) {
        // A tile with no entry in its tileset (an image tileset without properties)
        const ts = tilesetForGid(map, g);
        info = _info(undefined, ts?.name ?? '?', ts ? g - ts.firstgid : g);
        byGid.set(g, info);
      }
      return info;
    },
    gidFor: (key) => byKey.get(key),
    gidForFamily: (family) => byFamily.get(family),
  };
}

/** A cell's ground: its lowest painted tile, and the layer it's on (the lowest tile layer when unpainted). */
export function groundAt(map: TmjMap, col: number, row: number): { layerIndex: number; gid: number } {
  let first = -1;
  for (let i = 0; i < map.layers.length; i++) {
    const l = map.layers[i];
    if (!isTileLayer(l)) continue;
    if (first < 0) first = i;
    const gid = l.data[row * l.width + col] ?? 0;
    if (gid & _GID_MASK) return { layerIndex: i, gid };
  }
  return { layerIndex: first, gid: 0 };
}

/** A lookup from a map pixel to its cell, or null off the map. */
export function cellLookup(map: TmjMap): (x: number, y: number) => { col: number; row: number } | null {
  if (map.orientation === 'hexagonal') {
    const layout = hexLayout(map);
    return (x, y) => {
      const { u, v } = pixelToCell(map, x, y);
      if (u < 0 || v < 0 || u >= map.width || v >= map.height) return null;
      return pixelToHex(layout, x, y, map.width, map.height);
    };
  }
  return (x, y) => {
    const col = Math.floor(x / map.tilewidth), row = Math.floor(y / map.tileheight);
    return col >= 0 && row >= 0 && col < map.width && row < map.height ? { col, row } : null;
  };
}

/** A parent cell that disagrees with the child map over it. */
export interface TerrainMismatch {
  col: number;
  row: number;
  /** The child map. */
  child: string;
  /** The child's main terrain under the cell, and its share of the child's ground there. */
  childTerrain: string;
  share: number;
  /** The parent's terrain there, or null when unpainted. */
  parentTerrain: string | null;
  /** Only water vs. land could be compared (the parent has no tile for the child's terrain). */
  waterOnly: boolean;
  /** Share of the child's ground under the cell that is water. */
  waterShare: number;
  /** The layer and tile updating the cell paints, or null when it can't be updated. */
  fix: { layerIndex: number; gid: number } | null;
}

export interface TerrainCheck {
  /** Parent cells compared. */
  checked: number;
  mismatches: TerrainMismatch[];
}

/**
 * Compare `parent`'s terrain with `child`'s, over the parent cells the child covers.
 * `parentToChild` maps the parent's pixels to the child's.
 */
export function checkTerrain(parent: TmjMap, child: TmjMap, childName: string, parentToChild: Affine): TerrainCheck {
  const result: TerrainCheck = { checked: 0, mismatches: [] };
  if (parent.width <= 0 || parent.height <= 0) return result;
  const childToParent = invert(parentToChild);
  const area: Rect = applyRect(childToParent, mapExtent(child));
  const turn = turnPx(parent);
  const wrap = wrapsX(parent);

  // Samples per axis: enough to see each child cell under a parent cell, at most _MAX_SAMPLES
  const pp0 = cellToPixel(parent, 0, 0), pp1 = cellToPixel(parent, 1, 1);
  const cp0 = cellToPixel(child, 0, 0), cp1 = cellToPixel(child, 1, 1);
  const across = Math.max(
    Math.abs((pp1.x - pp0.x) * parentToChild.sx / (cp1.x - cp0.x || 1)),
    Math.abs((pp1.y - pp0.y) * parentToChild.sy / (cp1.y - cp0.y || 1)),
  );

  // Parent cells the child's area might touch (one extra each side for the hex stagger)
  const a = pixelToCell(parent, area.x0, area.y0), b = pixelToCell(parent, area.x1, area.y1);
  const r0 = Math.max(0, Math.floor(a.v) - 1), r1 = Math.min(parent.height - 1, Math.ceil(b.v) + 1);
  const cols = new Set<number>();
  for (let c = Math.floor(a.u) - 1; c <= Math.ceil(b.u) + 1; c++) {
    if (wrap) cols.add(mod(c, parent.width));
    else if (c >= 0 && c < parent.width) cols.add(c);
  }
  const budget = Math.floor(Math.sqrt(_SAMPLE_BUDGET / Math.max(1, cols.size * (r1 - r0 + 1))));
  const n = Math.max(1, Math.min(_MAX_SAMPLES, budget, Math.ceil(across - 1e-9)));
  const cellOf = cellLookup(child);
  // On a world that wraps, the child may sit a turn to either side of a cell
  const shifts = turn ? [0, -turn, turn] : [0];

  const parentTable = terrainTable(parent), childTable = terrainTable(child);
  const childGround = new Map<number, TerrainInfo | null>();
  const groundInfo = (col: number, row: number) => {
    const i = row * child.width + col;
    let info = childGround.get(i);
    if (info === undefined) {
      info = childTable.info(groundAt(child, col, row).gid);
      childGround.set(i, info);
    }
    return info;
  };

  for (let row = r0; row <= r1; row++) {
    for (const col of cols) {
      const centre = cellCenter(parent, col, row);
      const c = pixelToCell(parent, centre.x, centre.y);
      let inside = 0, painted = 0, water = 0;
      const counts = new Map<string, { info: TerrainInfo; n: number }>();
      const families = new Map<string, number>();
      for (let j = 0; j < n; j++) {
        const v = c.v - 0.5 + (j + 0.5) / n;
        for (let i = 0; i < n; i++) {
          const u = c.u - 0.5 + (i + 0.5) / n;
          const p = cellToPixel(parent, u, v);
          let cell: { col: number; row: number } | null = null;
          for (const s of shifts) {
            const q = apply(parentToChild, { x: p.x + s, y: p.y });
            cell = cellOf(q.x, q.y);
            if (cell) break;
          }
          if (!cell) continue;
          inside++;
          const info = groundInfo(cell.col, cell.row);
          if (!info) continue;
          painted++;
          if (info.water) water++;
          families.set(info.family, (families.get(info.family) ?? 0) + 1);
          const entry = counts.get(info.key);
          if (entry) entry.n++;
          else counts.set(info.key, { info, n: 1 });
        }
      }
      // Too little of the cell under the child, or the child mostly unpainted there
      if (inside < MIN_COVER * n * n || painted < MIN_COVER * inside) continue;
      result.checked++;

      let main: { info: TerrainInfo; n: number } | null = null;
      for (const e of counts.values()) if (!main || e.n > main.n) main = e;
      const ground = groundAt(parent, col, row);
      const own = parentTable.info(ground.gid);
      const fixGid = parentTable.gidFor(main!.info.key);
      let bad: boolean, waterOnly = false;
      if (fixGid !== undefined) {
        bad = !own || (own.family !== main!.info.family && (families.get(own.family) ?? 0) < MIN_SHARE * painted);
      } else {
        waterOnly = true;
        const share = water / painted;
        bad = !own || (own.water ? share < MIN_SHARE : share > 1 - MIN_SHARE);
      }
      if (!bad) continue;
      result.mismatches.push({
        col, row, child: childName,
        childTerrain: main!.info.name,
        share: main!.n / painted,
        parentTerrain: own?.name ?? null,
        waterOnly,
        waterShare: water / painted,
        fix: fixGid !== undefined && ground.layerIndex >= 0 ? { layerIndex: ground.layerIndex, gid: fixGid } : null,
      });
    }
  }
  return result;
}

/** One line on a mismatched cell, e.g. "'andra' is mostly Dense Forest here (70%)". */
export function describeMismatch(m: TerrainMismatch): string {
  const what = m.waterOnly
    ? `mostly ${m.waterShare > 0.5 ? 'water' : 'land'}`
    : `mostly ${m.childTerrain} (${Math.round(m.share * 100)}%)`;
  return `${m.parentTerrain ? '' : 'Not painted; '}'${m.child}' is ${what} here`;
}
