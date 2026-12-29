/**
 * Shared canvas utilities: coordinate conversion and image caching.
 */

import type { TmjMap, TmjObject, TmjTileset, TmjTileEntry } from '../types/tmj';
import { tilesetForGid, localId, tileColor } from '../types/tmj';
import { tilesetImageUrl } from '../api/client';
import { hexLayout, hexCenter } from './hexGeometry';

// ---------------------------------------------------------------------------
// Coordinate helpers
// ---------------------------------------------------------------------------

export interface ViewState {
  zoom: number;
  pan: { x: number; y: number };
}

interface _Area { x0: number; y0: number; x1: number; y1: number }

/** Adds a line through map-pixel points to the current path. */
export function tracePath(ctx: CanvasRenderingContext2D, points: { x: number; y: number }[], zoom: number): void {
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * zoom, p.y * zoom) : ctx.lineTo(p.x * zoom, p.y * zoom)));
}

/** Keeps what's drawn next inside an area (map pixels). */
export function clipIn(ctx: CanvasRenderingContext2D, r: _Area, zoom: number): void {
  ctx.beginPath();
  ctx.rect(r.x0 * zoom, r.y0 * zoom, (r.x1 - r.x0) * zoom, (r.y1 - r.y0) * zoom);
  ctx.clip();
}

/** Keeps what's drawn next out of some areas (map pixels). */
export function clipOut(ctx: CanvasRenderingContext2D, areas: _Area[], zoom: number): void {
  // Holes via the even-odd rule; one at a time, as they may overlap
  for (const r of areas) {
    const big = 1e7;
    ctx.beginPath();
    ctx.rect(-big, -big, 2 * big, 2 * big);
    ctx.rect(r.x0 * zoom, r.y0 * zoom, (r.x1 - r.x0) * zoom, (r.y1 - r.y0) * zoom);
    ctx.clip('evenodd');
  }
}

/** Centre of cell (col, row) in map pixels (object coordinate space), for square or hex maps. */
export function cellCenter(map: TmjMap, col: number, row: number): { x: number; y: number } {
  if (map.orientation === 'hexagonal') return hexCenter(hexLayout(map), col, row);
  return { x: (col + 0.5) * map.tilewidth, y: (row + 0.5) * map.tileheight };
}

/**
 * Convert canvas-space pixel coordinates to tile column/row.
 * Returns fractional values; use Math.floor for the cell index.
 */
/** The pan that puts map pixel (x, y) at the centre of a canvas `width` × `height` at `zoom`. */
export function centredPan(x: number, y: number, zoom: number, width: number, height: number): { x: number; y: number } {
  return { x: width / 2 - x * zoom, y: height / 2 - y * zoom };
}

export function screenToTile(
  px: number,
  py: number,
  view: ViewState,
  tileW: number,
  tileH: number,
): { col: number; row: number } {
  return {
    col: Math.floor((px - view.pan.x) / (tileW * view.zoom)),
    row: Math.floor((py - view.pan.y) / (tileH * view.zoom)),
  };
}

/** Convert tile column/row to canvas-space pixel coordinates (top-left of tile). */
export function tileToScreen(
  col: number,
  row: number,
  view: ViewState,
  tileW: number,
  tileH: number,
): { x: number; y: number } {
  return {
    x: view.pan.x + col * tileW * view.zoom,
    y: view.pan.y + row * tileH * view.zoom,
  };
}

// ---------------------------------------------------------------------------
// Sprite-sheet image cache
// ---------------------------------------------------------------------------

const _imageCache = new Map<string, HTMLImageElement | null>();

/**
 * Load a sprite-sheet image (async, cached).
 * Returns null if the image source is empty or fails to load.
 */
export function loadTilesetImage(
  tileset: TmjTileset,
  onLoad: () => void,
): HTMLImageElement | null {
  const src = tileset.image;
  if (!src) return null;

  if (_imageCache.has(src)) return _imageCache.get(src) ?? null;

  // Start loading
  _imageCache.set(src, null); // mark as in-progress
  const img = new Image();
  img.onload = () => {
    _imageCache.set(src, img);
    onLoad();
  };
  img.onerror = () => {
    _imageCache.set(src, null);
  };
  img.src = tilesetImageUrl(src);
  return null;
}

export function clearImageCache(): void {
  _imageCache.clear();
}

// ---------------------------------------------------------------------------
// Tile lookup
// ---------------------------------------------------------------------------

export interface TileInfo {
  tileset: TmjTileset;
  entry: TmjTileEntry | null;
  color: [number, number, number];
  image: HTMLImageElement | null;
  /** Source rect on the sprite sheet */
  srcX: number;
  srcY: number;
}

export function getTileInfo(
  map: TmjMap,
  gid: number,
  onImageLoad: () => void,
): TileInfo | null {
  if (gid === 0) return null;
  const ts = tilesetForGid(map, gid);
  if (!ts) return null;
  const lid = localId(map, gid);
  const entry = ts.tiles.find((t) => t.id === lid) ?? null;
  const color = entry ? tileColor(entry) : [200, 200, 200] as [number, number, number];
  const image = loadTilesetImage(ts, onImageLoad);
  const srcX = (lid % ts.columns) * ts.tilewidth;
  const srcY = Math.floor(lid / ts.columns) * ts.tileheight;
  return { tileset: ts, entry, color, image, srcX, srcY };
}

// ---------------------------------------------------------------------------
// Object type accent colors (by type, ignoring case; others are light grey)
// ---------------------------------------------------------------------------

const OBJECT_TYPE_COLORS: Record<string, string> = {
  npc: 'rgb(255,220,50)',
  enemy: 'rgb(255,80,80)',
  chest: 'rgb(200,160,40)',
  door: 'rgb(150,110,60)',
  trigger: 'rgb(80,200,255)',
  spawn: 'rgb(255,100,200)',
  exit: 'rgb(100,255,150)',
  // Shapes (#63), by kind: dwellings, work buildings, trade and civic, worship, stone and
  // military, farmland, green spaces, paved places
  house: 'rgb(214,160,110)', farmhouse: 'rgb(214,160,110)', cottage: 'rgb(214,160,110)', quarters: 'rgb(214,160,110)',
  barn: 'rgb(165,115,75)', stables: 'rgb(165,115,75)', mill: 'rgb(165,115,75)', warehouse: 'rgb(165,115,75)', workshop: 'rgb(165,115,75)', smithy: 'rgb(165,115,75)', bakehouse: 'rgb(165,115,75)', brewery: 'rgb(165,115,75)', kitchen: 'rgb(165,115,75)', armourer: 'rgb(165,115,75)',
  shop: 'rgb(225,125,95)', tavern: 'rgb(225,125,95)', inn: 'rgb(225,125,95)', guildhall: 'rgb(225,125,95)', townhall: 'rgb(225,125,95)', hall: 'rgb(225,125,95)', infirmary: 'rgb(225,125,95)', market: 'rgb(225,125,95)',
  temple: 'rgb(185,140,225)', chapel: 'rgb(185,140,225)', shrine: 'rgb(185,140,225)',
  tower: 'rgb(150,160,185)', keep: 'rgb(150,160,185)', barracks: 'rgb(150,160,185)', armoury: 'rgb(150,160,185)', wall: 'rgb(150,160,185)', gatehouse: 'rgb(150,160,185)',
  field: 'rgb(205,195,95)', croft: 'rgb(205,195,95)', meadow: 'rgb(205,195,95)',
  common: 'rgb(95,180,95)', green: 'rgb(95,180,95)', park: 'rgb(95,180,95)', garden: 'rgb(95,180,95)', gardens: 'rgb(95,180,95)', wood: 'rgb(95,180,95)',
  square: 'rgb(200,195,170)', yard: 'rgb(200,195,170)', bridge: 'rgb(200,195,170)', wharf: 'rgb(200,195,170)',
};

/**
 * Whether an object is a point. Tiled marks points with `point: true`, but older files
 * (and some tools) leave it out, so a zero-size object counts too. Polygons and polylines
 * are also saved with zero width and height (their shape is in their corner list), so
 * they never count as points.
 */
export function isPointObject(o: TmjObject): boolean {
  return !!o.point || (o.width === 0 && o.height === 0 && !o.polygon && !o.polyline && !o.ellipse && o.gid === undefined);
}

export function objectColor(type: string): string {
  return OBJECT_TYPE_COLORS[type.toLowerCase()] ?? 'rgb(220,220,220)';
}

/** An `rgb(r,g,b)` colour with an opacity. */
export function hexToRgba(color: string, alpha: number): string {
  const m = color.match(/rgb\((\d+),(\d+),(\d+)\)/);
  if (m) return `rgba(${m[1]},${m[2]},${m[3]},${alpha})`;
  return color;
}
