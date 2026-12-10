/**
 * Heights from terrain types (#8 phase 3a).
 *
 * A terrain tile can carry Tiled custom properties (floats, meters):
 *   heightBase   – absolute: typical ground height for this terrain, above sea level
 *                  (landscape tilesets such as Coarse Detail)
 *   heightOffset – relative: how far this terrain sits above or below the ground around it
 *                  (detail tilesets such as Fine Detail): a pond −1.5 m, a road +0.1 m.
 *                  The ground is the parent map's, under each sample (or a ground level
 *                  when there is no parent), so a town follows the countryside it's in.
 *   heightRelief – how much the ground varies within it (used by generation, 3b)
 * A tile has a base or an offset, not both (a base wins).
 * They live in the world set's shared .tsj tileset, so a type means the same on
 * every map that uses it.
 *
 * "Heights from terrain" sets each height sample from the terrain around it, then
 * smooths across boundaries so different types meet in slopes, not cliffs. Hand-set
 * (masked) samples are kept and hold the surface around them in place; samples with
 * no terrain settings nearby keep their current height (terrainGaps lists the painted
 * types responsible, so the panel can say so).
 */

import type { TmjMap, TmjTileEntry, TmjTileset, TmjProperty } from '../types/tmj';
import { isTileLayer } from '../types/tmj';
import type { HeightPatch } from './heightGrid';
import { hexNeighbours } from './heightGrid';
import { canonicalSample, hasSeamTwin, mod, wrapsX } from './worldWrap';

export const TILE_HEIGHT_BASE = 'heightBase';
export const TILE_HEIGHT_OFFSET = 'heightOffset';
export const TILE_HEIGHT_RELIEF = 'heightRelief';

/** Height settings of a terrain type, in cm. */
export interface TerrainHeight {
  /** The base height (absolute), or the offset from the ground (relative). */
  baseCm: number;
  reliefCm: number;
  /** An offset from the ground around it (`heightOffset`) rather than a height above sea level. */
  relative: boolean;
}

const _GID_MASK = 0x0fffffff; // strip Tiled's flip flags

function _num(props: TmjProperty[] | undefined, name: string): number | null {
  const v = props?.find((p) => p.name === name)?.value;
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** A tile's height settings, or null if it has neither a base height nor an offset. */
export function tileTerrainHeight(tile: Pick<TmjTileEntry, 'properties'> | undefined): TerrainHeight | null {
  const base = _num(tile?.properties, TILE_HEIGHT_BASE);
  const offset = base === null ? _num(tile?.properties, TILE_HEIGHT_OFFSET) : null;
  const value = base ?? offset;
  if (value === null) return null;
  return {
    baseCm: Math.round(value * 100),
    reliefCm: Math.round(Math.max(0, _num(tile?.properties, TILE_HEIGHT_RELIEF) ?? 0) * 100),
    relative: base === null,
  };
}

/** Lookup from a cell's GID to its terrain height settings. */
export function terrainLookup(map: TmjMap): (gid: number) => TerrainHeight | null {
  const byGid = new Map<number, TerrainHeight>();
  for (const ts of map.tilesets) {
    for (const tile of ts.tiles ?? []) {
      const h = tileTerrainHeight(tile);
      if (h) byGid.set(ts.firstgid + tile.id, h);
    }
  }
  return (gid) => (gid ? byGid.get(gid & _GID_MASK) ?? null : null);
}

/** True when any tile in the map's tilesets has a base height. */
export function hasTerrainHeights(map: TmjMap): boolean {
  return map.tilesets.some((ts) => (ts.tiles ?? []).some((t) => tileTerrainHeight(t) !== null));
}

/**
 * Terrain settings per cell (row-major): the topmost tile layer whose tile there has
 * settings, so a layer of roads or buildings without settings shows the terrain under it.
 */
export function cellTerrain(map: TmjMap): (TerrainHeight | null)[] {
  const lookup = terrainLookup(map);
  const cells: (TerrainHeight | null)[] = new Array(map.width * map.height).fill(null);
  const layers = map.layers.filter(isTileLayer);
  for (let i = 0; i < cells.length; i++) {
    for (let l = layers.length - 1; l >= 0; l--) {
      const h = lookup(layers[l].data[i] ?? 0);
      if (h) { cells[i] = h; break; }
    }
  }
  return cells;
}

/**
 * Neighbouring samples of each sample (square: the 4 around a corner; hex: the 6 around a centre).
 * On a wrapped map they continue across the seam, as canonical samples (see worldWrap.ts).
 */
export function sampleNeighbours(map: TmjMap, cols: number, rows: number): (i: number) => number[] {
  if (map.orientation === 'hexagonal') {
    const wrap = wrapsX(map);
    // The neighbour pattern depends only on column/row parity (the stagger): work it
    // out once per parity on a small interior grid, then offset it
    const probe = { ...map, width: 6, height: 6 };
    const patterns = new Map<number, [number, number][]>();
    const pattern = (col: number, row: number) => {
      const key = (col & 1) * 2 + (row & 1);
      let p = patterns.get(key);
      if (!p) {
        const pc = 2 + (col & 1), pr = 2 + (row & 1);
        p = hexNeighbours(probe, pc, pr).map((n) => [n.col - pc, n.row - pr] as [number, number]);
        patterns.set(key, p);
      }
      return p;
    };
    return (i) => {
      const col = i % cols, row = (i - col) / cols;
      const out: number[] = [];
      for (const [dc, dr] of pattern(col, row)) {
        const c = wrap ? mod(col + dc, cols) : col + dc, r = row + dr;
        if (c >= 0 && r >= 0 && c < cols && r < rows) out.push(r * cols + c);
      }
      return out;
    };
  }
  if (hasSeamTwin(map)) {
    const W = cols - 1, canonical = canonicalSample(map, cols);
    return (i) => {
      const c = canonical(i), col = c % cols, start = c - col, row = start / cols;
      const out = [start + mod(col - 1, W), start + mod(col + 1, W)];
      if (row > 0) out.push(c - cols);
      if (row < rows - 1) out.push(c + cols);
      return out;
    };
  }
  return (i) => {
    const col = i % cols, row = (i - col) / cols;
    const out: number[] = [];
    if (col > 0) out.push(i - 1);
    if (col < cols - 1) out.push(i + 1);
    if (row > 0) out.push(i - cols);
    if (row < rows - 1) out.push(i + cols);
    return out;
  };
}

/** Smoothing passes across terrain boundaries: each blends a sample halfway to its neighbours' average. */
const _SMOOTH_PASSES = 2;

/**
 * A value per height sample taken from the terrain around it: the hex's own type on
 * hex maps, the average of the (up to 4) cells meeting at a corner on square maps.
 * `pick` chooses the value (e.g. base or relief); `has` is 0 where no terrain sets one.
 */
export function terrainSamples(
  map: TmjMap, cols: number, rows: number, pick: (t: TerrainHeight) => number,
): { values: Float64Array; has: Uint8Array } {
  const cells = cellTerrain(map);
  const values = new Float64Array(cols * rows);
  const has = new Uint8Array(cols * rows);
  const wrap = wrapsX(map);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      let sum = 0, n = 0;
      if (map.orientation === 'hexagonal') {
        const t = cells[row * map.width + col];
        if (t) { sum = pick(t); n = 1; }
      } else {
        for (const [dc, dr] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
          const c = wrap ? mod(col + dc, map.width) : col + dc, r = row + dr;
          if (c < 0 || r < 0 || c >= map.width || r >= map.height) continue;
          const t = cells[r * map.width + c];
          if (t) { sum += pick(t); n++; }
        }
      }
      if (n === 0) continue;
      const i = row * cols + col;
      values[i] = sum / n;
      has[i] = 1;
    }
  }
  return { values, has };
}

/** Smooth `values` in place where `free` is set: each pass blends a sample halfway to its neighbours' average. */
export function smoothSamples(
  map: TmjMap, cols: number, rows: number, values: Float64Array | Int32Array, free: Uint8Array, passes = _SMOOTH_PASSES,
): void {
  const neighbours = sampleNeighbours(map, cols, rows);
  for (let pass = 0; pass < passes; pass++) {
    const prev = values.slice();
    for (let i = 0; i < values.length; i++) {
      if (!free[i]) continue;
      const ns = neighbours(i);
      if (ns.length === 0) continue;
      let sum = 0;
      for (const j of ns) sum += prev[j];
      const v = 0.5 * prev[i] + 0.5 * (sum / ns.length);
      values[i] = values instanceof Int32Array ? Math.round(v) : v;
    }
  }
}

/** Whether any painted terrain on the map has a relative height (an offset from the ground). */
export function hasRelativeTerrain(map: TmjMap): boolean {
  return cellTerrain(map).some((t) => t?.relative);
}

/** Whether any painted terrain on the map has an absolute (base) height. */
export function hasAbsoluteTerrain(map: TmjMap): boolean {
  return cellTerrain(map).some((t) => t && !t.relative);
}

/**
 * New heights for the patch from the map's terrain. Returns the heights and how many
 * samples were set from terrain (0 = the map has no terrain settings under any free sample).
 *
 * Relative terrain is set from `ground`: the height (cm) of the ground around each sample
 * (by sample index), usually the parent map's ground under it. Without one, sea level.
 */
export function heightsFromTerrain(
  map: TmjMap, patch: HeightPatch, ground: (i: number) => number = () => 0,
): { cm: Int32Array; changed: number } {
  const { cols, rows } = patch;
  // A sample's terrain can mix absolute and relative types (square maps average the cells
  // at a corner): its height is the average of each type's own, a relative one being the
  // ground plus its offset
  const { values: absolute, has } = terrainSamples(map, cols, rows, (t) => (t.relative ? 0 : t.baseCm));
  const relShare = terrainSamples(map, cols, rows, (t) => (t.relative ? 1 : 0)).values;
  const offsets = terrainSamples(map, cols, rows, (t) => (t.relative ? t.baseCm : 0)).values;
  const out = patch.cm.slice();
  const free = new Uint8Array(cols * rows); // set from terrain, and free to smooth
  let changed = 0;
  for (let i = 0; i < out.length; i++) {
    if (patch.mask[i] || !has[i]) continue;
    out[i] = Math.round(absolute[i] + offsets[i] + (relShare[i] > 0 ? relShare[i] * ground(i) : 0));
    free[i] = 1;
    changed++;
  }
  if (changed > 0) smoothSamples(map, cols, rows, out, free);
  return { cm: out, changed };
}

/** Painted terrain with no height setting: a tile type, its tileset, and the cells it leaves without one. */
export interface TerrainGap {
  tileset: string;
  type: string;
  cells: number;
}

/**
 * What "Heights from terrain" can't set: for each cell where no tile layer gives a base
 * height, the topmost painted tile there (by type, most cells first), and how many cells
 * have no tile at all. Those places keep their current height.
 */
export function terrainGaps(map: TmjMap): { gaps: TerrainGap[]; emptyCells: number } {
  const cells = cellTerrain(map);
  const layers = map.layers.filter(isTileLayer);
  const sets = [...map.tilesets].sort((a, b) => b.firstgid - a.firstgid);
  const byKey = new Map<string, TerrainGap>();
  let emptyCells = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i]) continue;
    let gid = 0;
    for (let l = layers.length - 1; l >= 0 && !gid; l--) gid = (layers[l].data[i] ?? 0) & _GID_MASK;
    if (!gid) { emptyCells++; continue; }
    const ts = sets.find((s) => s.firstgid <= gid);
    const localId = ts ? gid - ts.firstgid : gid;
    const type = ts?.tiles?.find((t) => t.id === localId)?.type || `Tile ${localId + 1}`;
    const tileset = ts?.name ?? '?';
    const key = `${tileset}\u0000${type}`;
    const gap = byKey.get(key);
    if (gap) gap.cells++;
    else byKey.set(key, { tileset, type, cells: 1 });
  }
  return { gaps: [...byKey.values()].sort((a, b) => b.cells - a.cells), emptyCells };
}

/** Most terrain types named in a gap note; the rest are counted. */
const _MAX_NAMED_GAPS = 6;

/**
 * A note on what heights from terrain left alone, e.g. 'No height setting for Plains, Forest
 * (Default Regional): 3,456 cells kept their current height.' Empty when nothing was missed.
 */
export function describeTerrainGaps(gaps: TerrainGap[], emptyCells: number): string {
  const n = (k: number) => k.toLocaleString('en-US');
  const kept = (k: number, what: string) => `${n(k)} ${what}${k === 1 ? ' kept its' : 's kept their'} current height.`;
  const parts: string[] = [];
  if (gaps.length) {
    const named = gaps.slice(0, _MAX_NAMED_GAPS);
    // Group the named types by tileset: "Plains, Forest (Default Regional)"
    const bySet = new Map<string, string[]>();
    for (const g of named) bySet.set(g.tileset, [...(bySet.get(g.tileset) ?? []), g.type]);
    const list = [...bySet].map(([ts, types]) => `${types.join(', ')} (${ts})`).join('; ');
    const more = gaps.length > named.length ? ` and ${gaps.length - named.length} more type${gaps.length - named.length === 1 ? '' : 's'}` : '';
    const cells = gaps.reduce((s, g) => s + g.cells, 0);
    parts.push(`No height setting for ${list}${more}: ${kept(cells, 'cell')}`);
  }
  if (emptyCells) parts.push(kept(emptyCells, 'unpainted cell'));
  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Suggested values for common terrain names
// ---------------------------------------------------------------------------

/** [name keywords, base m, relief m], most specific first. */
const _SUGGESTIONS: [string[], number, number][] = [
  [['deep ocean', 'abyss', 'deep sea'], -3000, 500],
  [['ocean', 'sea', 'deep salt water'], -200, 50],
  [['salt water', 'shallows'], -5, 2],
  [['deep fresh water', 'deep lake'], -30, 10],
  [['lake', 'water', 'river', 'pond'], -2, 1],
  [['swamp', 'marsh', 'bog', 'fen', 'wetland', 'mud'], 2, 1],
  // Before 'sand', so "Sandy Desert" isn't taken for a beach
  [['dune', 'desert'], 300, 50],
  [['beach', 'coast', 'shore', 'sand'], 2, 1],
  [['flood plain', 'floodplain'], 10, 2],
  [['high mountain', 'peak', 'summit'], 4000, 1000],
  [['volcano'], 2500, 1000],
  // The legend's large and small mountains, rocky or forested
  [['large mountain', 'large rocky mountain', 'large forested mountain'], 2500, 900],
  [['small mountain', 'small rocky mountain', 'small forested mountain'], 1500, 600],
  [['mountain'], 2000, 800],
  [['highland', 'plateau', 'mesa'], 1000, 200],
  [['foothill'], 800, 250],
  [['hill'], 400, 150],
  // High ice: an ice sheet over high ground; low ice: ice near sea level
  [['high ice', 'ice sheet', 'ice cap'], 2000, 500],
  [['glacier', 'ice', 'snow', 'tundra'], 200, 50],
  [['jungle', 'rainforest'], 100, 30],
  [['forest', 'woods', 'woodland'], 200, 50],
  [['plain', 'grass', 'meadow', 'prairie', 'steppe', 'savanna', 'farm', 'field'], 100, 20],
];

/**
 * [name keywords, offset m, relief m] for relative (detail) terrain, most specific first:
 * how far a type sits above or below the ground around it, and how much it varies.
 */
const _OFFSET_SUGGESTIONS: [string[], number, number][] = [
  [['deep salt water', 'deep sea', 'deep ocean'], -8, 1],
  [['deep fresh water', 'deep water', 'deep lake', 'deep river'], -4, 0.5],
  [['riverbed', 'river bed'], -2, 0.3],
  [['ford', 'shallows'], -0.5, 0.2],
  [['water', 'river', 'lake', 'pond', 'sea', 'ocean', 'harbour', 'harbor', 'stream', 'canal', 'moat'], -1.5, 0.3],
  [['swamp', 'marsh', 'bog', 'fen'], -0.5, 0.2],
  [['wetland', 'mud', 'reed'], -0.3, 0.2],
  [['beach', 'sand', 'shore'], -0.3, 0.3],
  [['quay', 'wharf', 'pier', 'dock', 'jetty'], 1, 0],
  // Before 'wood' and 'stone': a wood floor is no wood
  [['floor'], 0.2, 0],
  [['road', 'street', 'cobble', 'paving', 'paved', 'plaza', 'square', 'yard'], 0.1, 0.1],
  [['path', 'track', 'trail', 'lane'], 0, 0.1],
  [['building', 'house', 'block', 'inn', 'tavern', 'stable', 'temple', 'church', 'chapel', 'shrine', 'keep',
    'tower', 'warehouse', 'barn', 'mill', 'village', 'hamlet', 'hut', 'shop', 'hall', 'castle', 'fort'], 0.3, 0],
  [['woodland', 'forest', 'woods', 'copse', 'grove', 'thicket', 'jungle'], 0, 1.5],
  [['heath', 'moor', 'scrub', 'brush'], 0, 2],
  [['orchard', 'vineyard'], 0, 1],
  [['field', 'corn', 'wheat', 'barley', 'oat', 'crop', 'fallow', 'farm', 'plough', 'plow', 'arable'], 0, 0.5],
  [['meadow', 'pasture', 'grass', 'lawn', 'garden', 'park', 'green'], 0, 1],
  [['gravel', 'dirt', 'earth', 'soil', 'ground'], 0, 0.3],
  [['snow', 'ice', 'tundra', 'glacier'], 0, 0.5],
  [['lava'], 0, 0.5],
  [['hill', 'mound', 'barrow', 'knoll'], 3, 2],
];

/** Things on the ground rather than ground: no offset suggested (they keep the ground under them). */
const _NOT_GROUND = /\b(wall|walls|cliff|tree|rock|chest|door|spawn|stairs|bridge)\b/;

/** Suggested [offset m, relief m] for a relative (detail) terrain name, or null if it isn't recognised. */
export function suggestTerrainOffset(name: string): { offsetM: number; reliefM: number } | null {
  const n = name.toLowerCase();
  if (_NOT_GROUND.test(n)) return null;
  for (const [keys, offsetM, reliefM] of _OFFSET_SUGGESTIONS) {
    if (keys.some((k) => n.includes(k))) return { offsetM, reliefM };
  }
  return null;
}

/** The built-in landscape tileset (and its numbered copies, "Coarse Detail (2)"): absolute heights. */
const _LANDSCAPE_TILESET = /^Coarse Detail\b/;

/**
 * Whether a tileset's heights are relative (offsets from the ground). A tileset with
 * settings goes by them: relative when it has offsets and no base heights. One without
 * any is taken as a detail tileset (relative), except the built-in landscape one,
 * Coarse Detail, so Suggest values doesn't give a town landscape heights (grass 100 m).
 */
export function tilesetIsRelative(tileset: Pick<TmjTileset, 'name' | 'tiles'>): boolean {
  const tiles = tileset.tiles ?? [];
  const has = (name: string) => tiles.some((t) => _num(t.properties, name) !== null);
  const base = has(TILE_HEIGHT_BASE), offset = has(TILE_HEIGHT_OFFSET);
  if (base || offset) return !base;
  return !_LANDSCAPE_TILESET.test(tileset.name);
}

/** Suggested [base m, relief m] for a terrain name, or null if it isn't recognised. */
export function suggestTerrainHeight(name: string): { baseM: number; reliefM: number } | null {
  const n = name.toLowerCase();
  for (const [keys, baseM, reliefM] of _SUGGESTIONS) {
    if (keys.some((k) => n.includes(k))) return { baseM, reliefM };
  }
  return null;
}

/**
 * A tile's properties with the height settings replaced (null removes one): `baseM` is a
 * base height, or with `relative` an offset from the ground.
 */
export function withTerrainHeight(props: TmjProperty[], baseM: number | null, reliefM: number | null, relative = false): TmjProperty[] {
  const rest = props.filter((p) => p.name !== TILE_HEIGHT_BASE && p.name !== TILE_HEIGHT_OFFSET && p.name !== TILE_HEIGHT_RELIEF);
  if (baseM !== null) rest.push({ name: relative ? TILE_HEIGHT_OFFSET : TILE_HEIGHT_BASE, type: 'float', value: baseM });
  if (reliefM !== null) rest.push({ name: TILE_HEIGHT_RELIEF, type: 'float', value: reliefM });
  return rest;
}
