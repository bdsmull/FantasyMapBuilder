/**
 * Terrain symbols: a small line drawing on each color-only terrain tile (peaks for
 * mountains, bumps for hills, trees for forest, waves for water…), so types with
 * similar colors can be told apart on the map and in the palette.
 *
 * A tile's symbol is its `symbol` property if it names one of TERRAIN_SYMBOLS, else
 * the symbol of its world-legend `code` (see data/defaultTilesets.ts), else that of a
 * built-in tile with its name: world sets keep the copy of a built-in they were given,
 * which may predate the codes and symbols. Other tiles, and tiles drawn from a sprite
 * sheet, get none.
 *
 * Each symbol is drawn in a unit box (0..1 both ways, y down) in one ink: dark on
 * light colors, light on dark ones. Stamps are cached per symbol, size and ink, so
 * drawing a map is one drawImage per cell.
 */

import type { TmjTileEntry } from '../types/tmj';

/** Tile property naming a tile's symbol (one of TERRAIN_SYMBOLS). */
export const TILE_SYMBOL = 'symbol';

export const TERRAIN_SYMBOLS = [
  'mountains-rocky-large', 'mountains-rocky-small', 'volcano',
  'mountains-forested-large', 'mountains-forested-small',
  'foothills-grassy', 'hills-grassy', 'foothills-rocky', 'hills-rocky',
  'foothills-forested', 'hills-forested',
  'plateau', 'plains', 'desert-sandy', 'desert-rocky', 'forest-dense', 'forest-plains',
  'water-deep', 'water-shallow', 'ice-high', 'ice-low', 'tundra', 'wetlands', 'swamp',
  'city', 'dungeon',
] as const;

export type TerrainSymbol = typeof TERRAIN_SYMBOLS[number];

const _SYMBOL_SET = new Set<string>(TERRAIN_SYMBOLS);

/**
 * The symbol of each world-legend code, and of the codes the editor adds (v u C c).
 * Fresh and salt water share a symbol; their colors differ.
 */
export const SYMBOL_BY_CODE: Record<string, TerrainSymbol> = {
  M: 'mountains-rocky-large', m: 'mountains-rocky-small',
  L: 'mountains-forested-large', l: 'mountains-forested-small',
  H: 'foothills-grassy', h: 'hills-grassy',
  R: 'foothills-rocky', r: 'hills-rocky',
  T: 'foothills-forested', t: 'hills-forested',
  P: 'plateau', p: 'plains',
  D: 'desert-sandy', d: 'desert-rocky',
  F: 'forest-dense', f: 'forest-plains',
  W: 'water-deep', w: 'water-shallow',
  O: 'water-deep', o: 'water-shallow',
  I: 'ice-high', i: 'ice-low',
  S: 'wetlands', s: 'swamp',
  v: 'volcano', u: 'tundra', C: 'city', c: 'dungeon',
};

/**
 * Symbols of built-in tiles by name (lower case), for copies saved without `code` or `symbol`:
 * Coarse Detail's uncoded tiles, its names before 2.2.0, and Fine Detail's coded tiles.
 */
const _SYMBOL_BY_BUILTIN_NAME: Record<string, TerrainSymbol> = {
  volcano: 'volcano', tundra: 'tundra', city: 'city', dungeon: 'dungeon',
  plains: 'plains', forest: 'forest-plains', hills: 'hills-grassy', mountains: 'mountains-rocky-large',
  ocean: 'water-deep', coast: 'water-shallow', desert: 'desert-sandy', swamp: 'swamp',
  water: 'water-shallow', 'deep water': 'water-deep', snow: 'ice-low',
};

const _bySymbolEntry = new WeakMap<TmjTileEntry, TerrainSymbol | null>();

/** The symbol to draw on a tile, or null for none. */
export function tileSymbol(entry: TmjTileEntry | null | undefined): TerrainSymbol | null {
  if (!entry) return null;
  const cached = _bySymbolEntry.get(entry);
  if (cached !== undefined) return cached;
  const props = entry.properties ?? [];
  const named = props.find((p) => p.name === TILE_SYMBOL)?.value;
  const code = props.find((p) => p.name === 'code')?.value;
  const symbol = typeof named === 'string' && _SYMBOL_SET.has(named)
    ? named as TerrainSymbol
    : (typeof code === 'string' ? SYMBOL_BY_CODE[code] : undefined)
      ?? _SYMBOL_BY_BUILTIN_NAME[(entry.type ?? '').trim().toLowerCase()]
      ?? null;
  _bySymbolEntry.set(entry, symbol);
  return symbol;
}

/** Ink for a symbol on a tile of this color: dark on light colors, light on dark ones. */
export function symbolInk(color: readonly [number, number, number]): string {
  const [r, g, b] = color;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5 ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.75)';
}

/** Symbols are left out on the map below this cell size on screen, px. */
export const MIN_SYMBOL_CELL_PX = 20;

// ---------------------------------------------------------------------------
// Drawing (unit box)
// ---------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function _peak(c: Ctx, x: number, base: number, w: number, h: number, fill = false): void {
  c.beginPath();
  c.moveTo(x - w / 2, base);
  c.lineTo(x, base - h);
  c.lineTo(x + w / 2, base);
  if (fill) { c.closePath(); c.fill(); }
  c.stroke();
}

function _bump(c: Ctx, x: number, base: number, w: number, h: number): void {
  c.beginPath();
  c.moveTo(x - w / 2, base);
  c.quadraticCurveTo(x, base - 2 * h, x + w / 2, base);
  c.stroke();
}

function _tree(c: Ctx, x: number, base: number, s: number): void {
  c.beginPath();
  c.moveTo(x - s * 0.45, base - s * 0.25);
  c.lineTo(x, base - s);
  c.lineTo(x + s * 0.45, base - s * 0.25);
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(x, base - s * 0.25);
  c.lineTo(x, base);
  c.stroke();
}

/** Grass: three upright ticks, the middle one tallest. */
function _tuft(c: Ctx, x: number, base: number, s: number): void {
  c.beginPath();
  c.moveTo(x - s * 0.35, base); c.lineTo(x - s * 0.35, base - s * 0.6);
  c.moveTo(x, base); c.lineTo(x, base - s);
  c.moveTo(x + s * 0.35, base); c.lineTo(x + s * 0.35, base - s * 0.6);
  c.stroke();
}

function _dot(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function _wave(c: Ctx, x0: number, x1: number, y: number, amp: number): void {
  const n = 2, step = (x1 - x0) / (n * 2);
  c.beginPath();
  c.moveTo(x0, y);
  for (let i = 0; i < n * 2; i++) {
    const xa = x0 + step * i;
    c.quadraticCurveTo(xa + step / 2, y + (i % 2 === 0 ? -amp : amp), xa + step, y);
  }
  c.stroke();
}

function _star(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 2;
    c.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
    c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  c.stroke();
}

const _DRAW: Record<TerrainSymbol, (c: Ctx) => void> = {
  'mountains-rocky-large': (c) => { _peak(c, 0.72, 0.8, 0.42, 0.38); _peak(c, 0.42, 0.82, 0.66, 0.62); },
  'mountains-rocky-small': (c) => { _peak(c, 0.5, 0.76, 0.5, 0.42); },
  'volcano': (c) => {
    c.beginPath();
    c.moveTo(0.16, 0.82); c.lineTo(0.42, 0.42); c.lineTo(0.58, 0.42); c.lineTo(0.84, 0.82);
    c.stroke();
    c.beginPath();
    c.moveTo(0.5, 0.36); c.quadraticCurveTo(0.4, 0.27, 0.5, 0.2); c.quadraticCurveTo(0.6, 0.13, 0.52, 0.06);
    c.stroke();
  },
  'mountains-forested-large': (c) => { _peak(c, 0.5, 0.74, 0.62, 0.56); _tree(c, 0.2, 0.9, 0.32); _tree(c, 0.8, 0.9, 0.32); },
  'mountains-forested-small': (c) => { _peak(c, 0.42, 0.72, 0.46, 0.4); _tree(c, 0.74, 0.86, 0.32); },
  'foothills-grassy': (c) => { _peak(c, 0.32, 0.6, 0.4, 0.26); _peak(c, 0.66, 0.6, 0.4, 0.22); _tuft(c, 0.5, 0.88, 0.18); },
  'hills-grassy': (c) => { _bump(c, 0.32, 0.6, 0.42, 0.18); _bump(c, 0.68, 0.6, 0.42, 0.15); _tuft(c, 0.5, 0.88, 0.18); },
  'foothills-rocky': (c) => {
    _peak(c, 0.32, 0.6, 0.4, 0.26); _peak(c, 0.66, 0.6, 0.4, 0.22);
    _dot(c, 0.3, 0.8, 0.04); _dot(c, 0.52, 0.86, 0.04); _dot(c, 0.72, 0.8, 0.04);
  },
  'hills-rocky': (c) => {
    _bump(c, 0.32, 0.6, 0.42, 0.18); _bump(c, 0.68, 0.6, 0.42, 0.15);
    _dot(c, 0.3, 0.8, 0.04); _dot(c, 0.52, 0.86, 0.04); _dot(c, 0.72, 0.8, 0.04);
  },
  'foothills-forested': (c) => { _peak(c, 0.36, 0.7, 0.46, 0.34); _tree(c, 0.72, 0.84, 0.38); },
  'hills-forested': (c) => { _bump(c, 0.36, 0.7, 0.48, 0.2); _tree(c, 0.72, 0.84, 0.38); },
  'plateau': (c) => {
    c.beginPath();
    c.moveTo(0.12, 0.7); c.lineTo(0.28, 0.4); c.lineTo(0.72, 0.4); c.lineTo(0.88, 0.7);
    c.stroke();
    _tuft(c, 0.5, 0.36, 0.14);
  },
  'plains': (c) => { _tuft(c, 0.25, 0.5, 0.18); _tuft(c, 0.72, 0.42, 0.18); _tuft(c, 0.48, 0.82, 0.18); },
  'desert-sandy': (c) => {
    c.beginPath();
    c.moveTo(0.1, 0.5); c.quadraticCurveTo(0.35, 0.3, 0.6, 0.5);
    c.moveTo(0.4, 0.78); c.quadraticCurveTo(0.65, 0.58, 0.9, 0.78);
    c.stroke();
  },
  'desert-rocky': (c) => {
    for (const [x, y] of [[0.22, 0.3], [0.62, 0.24], [0.42, 0.52], [0.8, 0.56], [0.24, 0.76], [0.6, 0.82]]) _dot(c, x, y, 0.045);
  },
  'forest-dense': (c) => { _tree(c, 0.28, 0.82, 0.5); _tree(c, 0.72, 0.82, 0.5); _tree(c, 0.5, 0.68, 0.5); },
  'forest-plains': (c) => { _tree(c, 0.3, 0.6, 0.4); _tree(c, 0.72, 0.84, 0.4); _tuft(c, 0.3, 0.88, 0.14); },
  'water-deep': (c) => { _wave(c, 0.15, 0.85, 0.3, 0.07); _wave(c, 0.15, 0.85, 0.52, 0.07); _wave(c, 0.15, 0.85, 0.74, 0.07); },
  'water-shallow': (c) => { _wave(c, 0.25, 0.75, 0.42, 0.06); _wave(c, 0.25, 0.75, 0.64, 0.06); },
  'ice-high': (c) => { _star(c, 0.5, 0.5, 0.32); },
  'ice-low': (c) => {
    _star(c, 0.5, 0.4, 0.18);
    c.beginPath(); c.moveTo(0.2, 0.78); c.lineTo(0.8, 0.78); c.stroke();
  },
  'tundra': (c) => { _tuft(c, 0.3, 0.5, 0.14); _tuft(c, 0.7, 0.76, 0.14); _dot(c, 0.7, 0.36, 0.035); _dot(c, 0.3, 0.8, 0.035); },
  'wetlands': (c) => { _tuft(c, 0.3, 0.56, 0.2); _tuft(c, 0.7, 0.5, 0.2); _wave(c, 0.15, 0.85, 0.78, 0.06); },
  'swamp': (c) => {
    _tuft(c, 0.5, 0.5, 0.24);
    c.beginPath();
    c.moveTo(0.14, 0.66); c.lineTo(0.38, 0.66); c.moveTo(0.62, 0.66); c.lineTo(0.86, 0.66);
    c.moveTo(0.26, 0.82); c.lineTo(0.74, 0.82);
    c.stroke();
  },
  'city': (c) => {
    c.beginPath();
    c.rect(0.2, 0.5, 0.36, 0.32);
    c.moveTo(0.16, 0.52); c.lineTo(0.38, 0.32); c.lineTo(0.6, 0.52);
    c.rect(0.62, 0.3, 0.18, 0.52);
    c.stroke();
  },
  'dungeon': (c) => {
    c.beginPath();
    c.moveTo(0.3, 0.84); c.lineTo(0.3, 0.46); c.arc(0.5, 0.46, 0.2, Math.PI, 0); c.lineTo(0.7, 0.84);
    c.closePath();
    c.fill();
  },
};

/** Draw a symbol in a `size` × `size` box at (x, y). */
export function drawTerrainSymbol(c: Ctx, symbol: TerrainSymbol, x: number, y: number, size: number, ink: string): void {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.strokeStyle = ink;
  c.fillStyle = ink;
  c.lineWidth = Math.max(1, size / 18) / size;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  _DRAW[symbol](c);
  c.restore();
}

// ---------------------------------------------------------------------------
// Cached stamps for the map
// ---------------------------------------------------------------------------

const _MAX_STAMPS = 400;
const _stamps = new Map<string, HTMLCanvasElement>();

/** A canvas with the symbol drawn at `size` px (rounded), reused between frames. */
export function symbolStamp(symbol: TerrainSymbol, size: number, ink: string): HTMLCanvasElement | null {
  const px = Math.max(1, Math.round(size));
  const key = `${symbol}|${px}|${ink}`;
  let stamp = _stamps.get(key);
  if (stamp) return stamp;
  if (typeof document === 'undefined') return null;
  if (_stamps.size >= _MAX_STAMPS) _stamps.clear(); // e.g. after zooming through many sizes
  stamp = document.createElement('canvas');
  stamp.width = px;
  stamp.height = px;
  const c = stamp.getContext('2d');
  if (!c) return null;
  drawTerrainSymbol(c, symbol, 0, 0, px, ink);
  _stamps.set(key, stamp);
  return stamp;
}
