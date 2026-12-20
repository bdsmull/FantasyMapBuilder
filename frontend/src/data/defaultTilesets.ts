/**
 * Built-in tileset definitions, by level of detail rather than map shape (squares and
 * hexes work at any scale):
 *   Fine Detail   – ground, water, floors, walls and objects, for Site scale and smaller
 *   Coarse Detail – landscape types (plains, forest, mountains, salt water…), for Town scale and larger
 * Mirrors the placeholder tile data from map_editor/models/tileset.py.
 *
 * Coarse Detail has a tile for every terrain type of the world legend, and every tile
 * carries its letter as the `code` property (e.g. "M"):
 *   M/m rocky mountains (large/small)   L/l forested mountains (large/small)
 *   H/h grassy foothills/hills  R/r rocky foothills/hills  T/t forested foothills/hills
 *   P/p grassy plateau/plains   D/d sandy/rocky desert     F/f dense forest/forested plains
 *   W/w deep/shallow fresh water         O/o deep/shallow salt water
 *   I/i high/low ice                     S/s wetlands/swamp
 * and four codes the editor adds to the legend for its other types:
 *   v volcano   u tundra   C city   c dungeon
 * Fine Detail gives every tile a code too: the legend's letter when the tile is that very type
 * (w/W fresh water, o/O salt water, i snow, I ice, u tundra, S/s wetlands/swamp, F dense
 * forest), and otherwise a letter no Coarse Detail tile uses:
 *   g grass  e dirt  q mud  b sand  G gravel  V lava  J/j road/path  n/N stone floor/wall
 *   z/Z wood floor/wall  B brick wall  K ice wall  X cliff  y tree  k rock  a bridge
 *   U stairs  E door  x chest  A spawn
 * Coarse Detail lists the legend's types in the legend's order, with the other types beside the
 * nearest legend type (Volcano after the rocky mountains, Tundra after the ice). A world set keeps
 * the copy it was given, so changing these doesn't change maps already painted.
 * Coarse Detail's landscape tiles carry heightBase/heightRelief, so Heights from terrain works
 * on a new world set: the values Manage Tilesets → Heights… → Suggest values gives their names
 * (utils/terrainHeights.ts). City and Dungeon get none (their height is their surroundings').
 * Fine Detail's ground tiles carry relative heights instead (heightOffset/heightRelief): how far
 * each sits above or below the ground around it (a pond −1.5 m, a road +0.1 m), the ground being
 * the parent map's. Landscape heights per type would turn every pond into a 100 m pit.
 * Tiles render as solid-colored blocks using their color_r/g/b properties, with a terrain
 * symbol on top (canvas/terrainSymbols.ts): from the tile's `code`, or its `symbol` property.
 * They used to be named "Default Tile" and "Default Hex"; world sets made then keep those names.
 */

import type { TmjTileset, TmjTileEntry } from '../types/tmj';
import { MAP_SCALE_BY_ID } from './mapScales';
import { suggestTerrainHeight, suggestTerrainOffset, withTerrainHeight } from '../utils/terrainHeights';

/** Tile property holding the world-legend letter of a terrain type. */
export const TILE_CODE = 'code';

function t(
  id: number, type: string,
  r: number, g: number, b: number,
  cat: string,
  code?: string,
): TmjTileEntry {
  return {
    id,
    type,
    properties: [
      { name: 'color_r', type: 'int', value: r },
      { name: 'color_g', type: 'int', value: g },
      { name: 'color_b', type: 'int', value: b },
      { name: 'category', type: 'string', value: cat },
      ...(code ? [{ name: TILE_CODE, type: 'string' as const, value: code }] : []),
    ],
  };
}

/**
 * Ground tiles with relative heights (offsets from the ground around them, and relief): the
 * values "Suggest values" gives their names in a relative tileset. Walls and objects get none.
 */
function withOffsets(tiles: TmjTileEntry[]): TmjTileEntry[] {
  return tiles.map((tile) => {
    const cat = tile.properties?.find((p) => p.name === 'category')?.value;
    const offset = cat === 'TERRAIN' ? suggestTerrainOffset(tile.type ?? '') : null;
    return offset ? { ...tile, properties: withTerrainHeight(tile.properties ?? [], offset.offsetM, offset.reliefM, true) } : tile;
  });
}

/** Landscape tiles with their height settings: the values "Suggest values" gives their names. */
function withHeights(tiles: TmjTileEntry[]): TmjTileEntry[] {
  return tiles.map((tile) => {
    const height = suggestTerrainHeight(tile.type ?? '');
    return height ? { ...tile, properties: withTerrainHeight(tile.properties ?? [], height.baseM, height.reliefM) } : tile;
  });
}

/** 29 tiles of ground, water, floors, walls and objects, for detailed maps (Site scale and smaller). */
export const FINE_DETAIL_TILESET: TmjTileset = {
  firstgid: 1,
  name: 'Fine Detail',
  tilewidth: 32,
  tileheight: 32,
  tilecount: 29,
  columns: 8,
  image: '',
  imagewidth: 256,
  imageheight: 128,
  tiles: withOffsets([
    t(0,  'Grass',           106, 168,  79, 'TERRAIN', 'g'),
    t(1,  'Dirt',            180, 122,  63, 'TERRAIN', 'e'),
    t(2,  'Mud',              95,  75,  50, 'TERRAIN', 'q'),
    t(3,  'Sand',            230, 210, 140, 'TERRAIN', 'b'),
    t(4,  'Gravel',          170, 160, 145, 'TERRAIN', 'G'),
    t(5,  'Snow',            230, 240, 255, 'TERRAIN', 'i'),
    t(6,  'Ice',             200, 235, 255, 'TERRAIN', 'I'),
    t(7,  'Tundra',          190, 210, 220, 'TERRAIN', 'u'),
    t(8,  'Fresh Water',      95, 170, 175, 'TERRAIN', 'w'),
    t(9,  'Deep Fresh Water', 35, 115, 140, 'TERRAIN', 'W'),
    t(10, 'Salt Water',       90, 160, 220, 'TERRAIN', 'o'),
    t(11, 'Deep Salt Water',  30,  80, 180, 'TERRAIN', 'O'),
    t(12, 'Wetlands',         95, 135, 105, 'TERRAIN', 'S'),
    t(13, 'Swamp',            80, 110,  60, 'TERRAIN', 's'),
    t(14, 'Dense Forest',     20,  80,  30, 'TERRAIN', 'F'),
    t(15, 'Lava',            220,  80,  20, 'TERRAIN', 'V'),
    t(16, 'Road',            105, 100,  95, 'TERRAIN', 'J'),
    t(17, 'Path',            195, 165, 115, 'TERRAIN', 'j'),
    t(18, 'Stone Floor',     160, 160, 160, 'TERRAIN', 'n'),
    t(19, 'Wood Floor',      175, 130,  80, 'TERRAIN', 'z'),
    t(20, 'Stone Wall',       90,  90,  90, 'WALL', 'N'),
    t(21, 'Brick Wall',      140,  70,  50, 'WALL', 'B'),
    t(22, 'Wood Wall',       105,  70,  40, 'WALL', 'Z'),
    t(23, 'Ice Wall',        180, 220, 240, 'WALL', 'K'),
    t(24, 'Cliff',           115, 100,  85, 'WALL', 'X'),
    t(25, 'Tree',             39, 110,  39, 'OBJECT', 'y'),
    t(26, 'Rock',            120, 110, 100, 'OBJECT', 'k'),
    t(27, 'Bridge',          170, 110,  50, 'OBJECT', 'a'),
    t(28, 'Stairs',          200, 195, 180, 'OBJECT', 'U'),
    // Doors, chests and spawn points are prop locations now (Points tool, #85), not tiles.
    // World sets made before keep their copy with tiles 29-31, which their maps may use.
  ]),
};

/** 28 landscape types, for overview maps (Town scale and larger): every legend terrain type, and more. */
export const COARSE_DETAIL_TILESET: TmjTileset = {
  firstgid: 1,
  name: 'Coarse Detail',
  tilewidth: 32,
  tileheight: 32,
  tilecount: 28,
  columns: 8,
  image: '',
  imagewidth: 256,
  imageheight: 128,
  tiles: withHeights([
    t(0,  'Large Rocky Mountains',   110, 100, 110, 'TERRAIN', 'M'),
    t(1,  'Small Rocky Mountains',   140, 130, 135, 'TERRAIN', 'm'),
    t(2,  'Volcano',                 180,  50,  20, 'TERRAIN', 'v'),
    t(3,  'Large Forested Mountains', 40,  75,  55, 'TERRAIN', 'L'),
    t(4,  'Small Forested Mountains', 60,  95,  65, 'TERRAIN', 'l'),
    t(5,  'Grassy Foothills',        125, 150,  75, 'TERRAIN', 'H'),
    t(6,  'Grassy Hills',            160, 140,  90, 'TERRAIN', 'h'),
    t(7,  'Rocky Foothills',         130, 115, 100, 'TERRAIN', 'R'),
    t(8,  'Rocky Hills',             150, 135, 115, 'TERRAIN', 'r'),
    t(9,  'Forested Foothills',       55, 110,  50, 'TERRAIN', 'T'),
    t(10, 'Forested Hills',           75, 130,  60, 'TERRAIN', 't'),
    t(11, 'Grassy Plateau',          170, 200, 110, 'TERRAIN', 'P'),
    t(12, 'Grassy Plains',           144, 200,  80, 'TERRAIN', 'p'),
    t(13, 'Sandy Desert',            220, 195, 110, 'TERRAIN', 'D'),
    t(14, 'Rocky Desert',            185, 160, 120, 'TERRAIN', 'd'),
    t(15, 'Dense Forest',             20,  80,  30, 'TERRAIN', 'F'),
    t(16, 'Forested Plains',          34, 120,  34, 'TERRAIN', 'f'),
    t(17, 'Deep Fresh Water',         35, 115, 140, 'TERRAIN', 'W'),
    t(18, 'Shallow Fresh Water',      95, 170, 175, 'TERRAIN', 'w'),
    t(19, 'Deep Salt Water',          30,  80, 180, 'TERRAIN', 'O'),
    t(20, 'Shallow Salt Water',       90, 160, 220, 'TERRAIN', 'o'),
    t(21, 'High Ice',                200, 235, 255, 'TERRAIN', 'I'),
    t(22, 'Low Ice',                 236, 244, 252, 'TERRAIN', 'i'),
    t(23, 'Tundra',                  190, 210, 220, 'TERRAIN', 'u'),
    t(24, 'Wetlands',                 95, 135, 105, 'TERRAIN', 'S'),
    t(25, 'Swamp',                    80, 110,  60, 'TERRAIN', 's'),
    t(26, 'City',                    190, 190, 190, 'OBJECT', 'C'),
    t(27, 'Dungeon',                  80,  60,  80, 'SPECIAL', 'c'),
  ]),
};

/** The built-in tilesets, coarse first. */
export const BUILTIN_TILESETS: TmjTileset[] = [COARSE_DETAIL_TILESET, FINE_DETAIL_TILESET];

/**
 * The built-in tileset that suits a map: Coarse Detail for Town scale and larger, Fine
 * Detail for Site scale and smaller. Without a preset scale it goes by shape (hex: coarse).
 */
export function builtinTilesetFor(scaleId: string | undefined, orientation: string): TmjTileset {
  const shape = MAP_SCALE_BY_ID[scaleId ?? '']?.defaultShape ?? (orientation === 'hexagonal' ? 'hex' : 'tile');
  return shape === 'hex' ? COARSE_DETAIL_TILESET : FINE_DETAIL_TILESET;
}

/**
 * The largest cells (meters) that also get Fine Detail beside Coarse Detail: Local scale
 * (1 km). Coarser maps, where roads and ponds are too small to paint, get Coarse only.
 */
const _FINE_DETAIL_MAX_CELL_M = 1000;

/**
 * The built-in tilesets a new map starts with, in order: builtinTilesetFor's, and for maps
 * from Town to Local scale Fine Detail as well, after Coarse Detail (which matches the parent's
 * terrain when the map is filled from it).
 */
export function builtinTilesetsFor(scaleId: string | undefined, orientation: string): TmjTileset[] {
  const main = builtinTilesetFor(scaleId, orientation);
  const cell = MAP_SCALE_BY_ID[scaleId ?? '']?.metric.metersPerUnit;
  return main === COARSE_DETAIL_TILESET && cell !== undefined && cell <= _FINE_DETAIL_MAX_CELL_M
    ? [COARSE_DETAIL_TILESET, FINE_DETAIL_TILESET]
    : [main];
}
