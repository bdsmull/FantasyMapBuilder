/**
 * A new, empty map: a Ground tile layer and an Objects layer. Used by New Map and by a new
 * floor plan's level 0 (#86).
 */
import type { TmjMap } from '../types/tmj';
import type { UnitSystem } from '../data/mapScales';
import { regularHexTileSize } from '../canvas/hexGeometry';

export interface BlankMapOptions {
  scale: string;
  units?: UnitSystem;
  hex: boolean;
  width: number;
  height: number;
  /** Square maps: a cell's size in pixels. */
  tileW?: number;
  tileH?: number;
  /** Hex maps: a side's length in pixels. */
  hexSize?: number;
  tilesets: TmjMap['tilesets'];
}

export function blankMap(o: BlankMapOptions): TmjMap {
  const { width, height, hex } = o;
  const hexSize = o.hexSize ?? 40;
  return {
    scale: o.scale,
    ...(o.units ? { units: o.units } : {}),
    tiledversion: '1.10.0',
    version: '1.10',
    type: 'map',
    orientation: hex ? 'hexagonal' : 'orthogonal',
    renderorder: 'right-down',
    width,
    height,
    // Hex maps: Tiled's tile size is the hex's bounding box, derived from the side length.
    ...(hex ? regularHexTileSize(hexSize, 'x') : { tilewidth: o.tileW ?? 32, tileheight: o.tileH ?? 32 }),
    infinite: false,
    nextlayerid: 3,
    nextobjectid: 1,
    ...(hex ? { staggeraxis: 'x', staggerindex: 'odd', hexsidelength: hexSize } : {}),
    tilesets: o.tilesets,
    layers: [
      {
        type: 'tilelayer', id: 1, name: 'Ground', width, height,
        visible: true, opacity: 1, offsetx: 0, offsety: 0, data: new Array(width * height).fill(0),
      },
      {
        type: 'objectgroup', id: 2, name: 'Objects',
        visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#a0a0a0', objects: [],
      },
    ],
  } as TmjMap;
}
