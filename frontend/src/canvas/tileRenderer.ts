/**
 * HTML5 Canvas renderer for square-grid TileMaps.
 * Mirrors the functionality of map_editor/rendering/tile_renderer.py.
 */

import { planOf } from '../utils/planCopies';
import { drawLine } from './lineRenderer';
import { drawLocation, isPlainLocation } from './locationRenderer';
import { BUILTIN_LOCATION_KINDS, kindFor } from '../data/locationKinds';
import type { LocationKind } from '../data/locationKinds';
import { isLocation, readGroupRules, readLocation } from '../utils/locations';
import type { GroupRule } from '../utils/locations';
import { polygonPoints } from '../utils/shapes';
import type { LineRect, LineStyleFn } from './lineRenderer';
import { CONTOUR_TYPE } from '../utils/lines';
import { CEILING_TYPE } from '../utils/ceilings';
import { isRegion, labelPoint } from '../utils/regions';
import { WORLD_ORIGIN_TYPE } from '../utils/worldCoords';
import type { TmjMap, TmjTileLayer, TmjObjectLayer } from '../types/tmj';
import { isTileLayer, isObjectLayer } from '../types/tmj';
import type { ViewState } from './canvasUtils';
import { clipOut, getTileInfo, hexToRgba, isPointObject, objectColor } from './canvasUtils';
import { upright } from './mirrorView';
import { MIN_SYMBOL_CELL_PX, symbolInk, symbolStamp, tileSymbol } from './terrainSymbols';

const BACKGROUND = '#141414';
const GRID_COLOR = 'rgba(0,0,0,0.27)';

/** Areas (map pixels) where objects aren't drawn, by object ID. */
export type HiddenShapes = ReadonlyMap<number, LineRect[]>;

export interface RenderOptions {
  view: ViewState;
  showGrid: boolean;
  /** Draw terrain symbols on color-only tiles when cells are big enough (terrainSymbols.ts). */
  showSymbols?: boolean;
  /** Called when a sprite-sheet image finishes loading (to trigger a re-render). */
  onImageLoad: () => void;
  /**
   * Drawn right after the last tile layer, before object layers (e.g. the elevation
   * overlay). Called inside the pan transform; map pixels scale by zoom.
   */
  afterTileLayers?: (ctx: CanvasRenderingContext2D) => void;
  /** How to draw line objects (roads, rivers); without it they are skipped. */
  lineStyle?: LineStyleFn;
  /** The prop location kinds in force (#85); the built-in ones when not given. */
  locationKinds?: LocationKind[];
  /** Sample roll (#85): the locations it doesn't use, drawn faded. */
  unusedLocations?: ReadonlySet<number>;
  /** Shapes hidden in some areas, by ID: a more detailed map's versions show there (#82). */
  hiddenShapes?: HiddenShapes;
  /**
   * Draw only part of the map, without clearing the canvas: the tile layers, or what goes
   * over them (the hook, object layers and grid). For a world that wraps, drawn once per
   * turn: every turn's ground comes first, so none of it covers what reaches over the seam.
   */
  part?: 'ground' | 'objects';
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function renderTileMap(
  ctx: CanvasRenderingContext2D,
  map: TmjMap,
  options: RenderOptions,
): void {
  const { view, showGrid, showSymbols, onImageLoad, afterTileLayers, lineStyle, part } = options;
  const kinds = options.locationKinds ?? BUILTIN_LOCATION_KINDS;
  const rules = readGroupRules(map);
  const { zoom, pan } = view;

  if (!part) {
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  ctx.save();
  ctx.translate(pan.x, pan.y);

  // Overlay hook goes after the last tile layer (or first, if there are none)
  const lastTileLayer = map.layers.reduce((last, l, i) => (isTileLayer(l) ? i : last), -1);
  if (lastTileLayer < 0 || part === 'objects') afterTileLayers?.(ctx);

  map.layers.forEach((layer, index) => {
    if (part && isTileLayer(layer) !== (part === 'ground')) return;
    if (layer.visible) {
      ctx.globalAlpha = layer.opacity;
      if (isTileLayer(layer)) {
        drawTileLayer(ctx, map, layer, view, onImageLoad, !!showSymbols);
      } else if (isObjectLayer(layer)) {
        drawObjectLayer(ctx, layer, map.tilewidth, zoom, kinds, rules, lineStyle, options.unusedLocations, options.hiddenShapes);
      }
      ctx.globalAlpha = 1;
    }
    if (index === lastTileLayer && part !== 'objects') afterTileLayers?.(ctx);
  });

  ctx.globalAlpha = 1;

  if (showGrid && part !== 'ground') {
    drawGrid(ctx, map, zoom);
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Tile layer
// ---------------------------------------------------------------------------

function drawTileLayer(
  ctx: CanvasRenderingContext2D,
  map: TmjMap,
  layer: TmjTileLayer,
  view: ViewState,
  onImageLoad: () => void,
  showSymbols: boolean,
): void {
  const { zoom, pan } = view;
  const tw = map.tilewidth;
  const th = map.tileheight;
  // Symbols fill most of the cell's shorter side, centered
  const symbolSize = Math.min(tw, th) * zoom * 0.84;
  const withSymbols = showSymbols && Math.min(tw, th) * zoom >= MIN_SYMBOL_CELL_PX;
  // Only the cells in view (ctx is already moved by the pan)
  const c0 = Math.max(0, Math.floor(-pan.x / (tw * zoom))), c1 = Math.min(layer.width - 1, Math.floor((ctx.canvas.width - pan.x) / (tw * zoom)));
  const r0 = Math.max(0, Math.floor(-pan.y / (th * zoom))), r1 = Math.min(layer.height - 1, Math.floor((ctx.canvas.height - pan.y) / (th * zoom)));

  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const gid = layer.data[row * layer.width + col];
      if (gid === 0) continue;

      const info = getTileInfo(map, gid, onImageLoad);
      if (!info) continue;

      const dx = col * tw * zoom;
      const dy = row * th * zoom;

      if (info.image) {
        ctx.drawImage(
          info.image,
          info.srcX,
          info.srcY,
          info.tileset.tilewidth,
          info.tileset.tileheight,
          dx,
          dy,
          tw * zoom,
          th * zoom,
        );
      } else {
        // Placeholder: solid color rectangle
        ctx.fillStyle = `rgb(${info.color[0]},${info.color[1]},${info.color[2]})`;
        ctx.fillRect(dx, dy, tw * zoom, th * zoom);
        const symbol = withSymbols ? tileSymbol(info.entry) : null;
        const stamp = symbol && symbolStamp(symbol, symbolSize, symbolInk(info.color));
        if (stamp) ctx.drawImage(stamp, dx + (tw * zoom - stamp.width) / 2, dy + (th * zoom - stamp.height) / 2);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Object layer
// ---------------------------------------------------------------------------

function drawObjectLayer(
  ctx: CanvasRenderingContext2D,
  layer: TmjObjectLayer,
  tileW: number,
  zoom: number,
  kinds: LocationKind[],
  rules: Record<string, GroupRule>,
  lineStyle?: LineStyleFn,
  unused?: ReadonlySet<number>,
  hidden?: HiddenShapes,
): void {
  for (const obj of layer.objects) {
    if (!obj.visible || isEditorDrawn(obj) || planOf(obj) !== null) continue; // copies of floor plans: copyRenderer.ts
    if (obj.polyline) {
      const style = lineStyle?.(obj);
      if (style) drawLine(ctx, obj, zoom, style.cls, style.pixelsPerMeter, { exclude: style.exclude });
      continue;
    }
    if (drawIfLocation(ctx, obj, kinds, rules, zoom, unused?.has(obj.id))) continue;
    drawObjectShape(ctx, obj, Math.max(4, tileW / 4), zoom, hidden?.get(obj.id));
  }
  drawObjectNames(ctx, layer.objects, zoom, kinds, hidden);
}

/** How faded a location a sample roll doesn't use is drawn. */
const _UNUSED_ALPHA = 0.2;

/**
 * Draws a prop location (#85) and returns true; false for other objects and for plain
 * points with nothing set, which draw as before (drawObjectShape). `faded`: one a sample roll
 * doesn't use. (Plain points have chance 1 and no group, so every roll uses them.)
 */
export function drawIfLocation(ctx: CanvasRenderingContext2D, obj: TmjObjectLayer['objects'][0], kinds: LocationKind[], rules: Record<string, GroupRule>, zoom: number, faded = false): boolean {
  if (!drawsAsLocation(obj, kinds)) return false;
  ctx.save();
  if (faded) ctx.globalAlpha *= _UNUSED_ALPHA;
  drawLocation(ctx, readLocation(obj, 0), kindFor(obj.type, kinds), rules, zoom);
  ctx.restore();
  return true;
}

/** Whether an object is drawn as a prop location (see isPlainLocation). */
export function drawsAsLocation(obj: TmjObjectLayer['objects'][0], kinds: LocationKind[]): boolean {
  return isLocation(obj) && !isPlainLocation(readLocation(obj, 0), kindFor(obj.type, kinds));
}

/** Objects the editor draws itself (contours, ceilings, regions, the world origin), not the map renderers. */
export function isEditorDrawn(obj: TmjObjectLayer['objects'][0]): boolean {
  return obj.type === CONTOUR_TYPE || obj.type === CEILING_TYPE || isRegion(obj) || obj.type === WORLD_ORIGIN_TYPE;
}

/** Name font for area objects: a little smaller than region names, so regions stand out. */
export const NAME_FONT = "500 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
/** Room left around a name inside its shape, in screen pixels. */
const _NAME_MARGIN_PX = 4;
/** The least on-screen height a shape needs for its name. */
const _NAME_MIN_HEIGHT_PX = 14;

/**
 * Draw the names of a layer's area objects (polygons, rectangles, ellipses) at their
 * centres, in the style of region names. After the shapes, so a neighbour's fill doesn't
 * cover a name. A name is drawn only when it fits inside its shape's bounds at this zoom:
 * maps with hundreds of named buildings or fields stay readable, and names appear as
 * you zoom in.
 */
export function drawObjectNames(
  ctx: CanvasRenderingContext2D,
  objects: TmjObjectLayer['objects'],
  zoom: number,
  kinds: LocationKind[] = BUILTIN_LOCATION_KINDS,
  hidden?: HiddenShapes,
): void {
  let fontSet = false;
  for (const obj of objects) {
    const name = obj.name?.trim() || planOf(obj); // an unnamed copy of a floor plan shows the plan's
    if (!name || !obj.visible || isEditorDrawn(obj) || obj.polyline || obj.gid !== undefined || isPointObject(obj) || drawsAsLocation(obj, kinds)) continue;
    let at: { x: number; y: number };
    let w: number;
    let h: number;
    if (obj.polygon && obj.polygon.length > 0) {
      const pts = polygonPoints(obj);
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      w = Math.max(...xs) - Math.min(...xs);
      h = Math.max(...ys) - Math.min(...ys);
      at = labelPoint(pts);
    } else {
      w = obj.width;
      h = obj.height;
      at = { x: obj.x + w / 2, y: obj.y + h / 2 };
    }
    if (hidden?.get(obj.id)?.some((r) => at.x >= r.x0 && at.x <= r.x1 && at.y >= r.y0 && at.y <= r.y1)) continue;
    if (!fontSet) {
      ctx.font = NAME_FONT;
      fontSet = true;
    }
    drawFittedName(ctx, name, objectColor(obj.type), at, w, h, zoom);
  }
  if (fontSet) {
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'miter';
  }
}

/** Draws a shape's name at `at` in the font set, if it fits a shape `w` by `h` (all in map pixels) at this zoom. */
export function drawFittedName(ctx: CanvasRenderingContext2D, name: string, color: string, at: { x: number; y: number }, w: number, h: number, zoom: number): void {
  if (h * zoom < _NAME_MIN_HEIGHT_PX || ctx.measureText(name).width > w * zoom - 2 * _NAME_MARGIN_PX) return;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round'; // no spikes on letters like "w"
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.fillStyle = _lighten(color);
  upright(ctx, at.x * zoom, () => {
    ctx.strokeText(name, at.x * zoom, at.y * zoom);
    ctx.fillText(name, at.x * zoom, at.y * zoom);
  });
}

/** A type colour mixed halfway to white, for text over a dark outline. */
function _lighten(color: string): string {
  const m = color.match(/rgb\((\d+),(\d+),(\d+)\)/);
  if (!m) return color;
  const mix = (c: string) => Math.round((Number(c) + 255) / 2);
  return `rgb(${mix(m[1])},${mix(m[2])},${mix(m[3])})`;
}

/**
 * Draw one object that isn't a line: a point as a filled circle of `pointRadius` map
 * pixels with its initial; an ellipse, polygon or rectangle as a translucent fill with an
 * outline, coloured by type; a tile object as a small square. Shared by the square and
 * hex renderers. A polygon isn't drawn inside `hidden` areas.
 */
export function drawObjectShape(
  ctx: CanvasRenderingContext2D,
  obj: TmjObjectLayer['objects'][0],
  pointRadius: number,
  zoom: number,
  hidden: LineRect[] = [],
): void {
  const color = objectColor(obj.type);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;

  if (isPointObject(obj)) {
    // Filled circle
    const r = pointRadius * zoom;
    const cx = obj.x * zoom;
    const cy = obj.y * zoom;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    drawLabel(ctx, obj.name.charAt(0), cx, cy);
  } else if (obj.ellipse) {
    const x = obj.x * zoom;
    const y = obj.y * zoom;
    const w = obj.width * zoom;
    const h = obj.height * zoom;
    ctx.fillStyle = hexToRgba(color, 0.24);
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (obj.polygon && obj.polygon.length > 0) {
    ctx.fillStyle = hexToRgba(color, 0.24);
    // Tiled turns a polygon about its position by `rotation` degrees
    const pts = polygonPoints(obj);
    if (hidden.length) { ctx.save(); clipOut(ctx, hidden, zoom); }
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * zoom, p.y * zoom) : ctx.lineTo(p.x * zoom, p.y * zoom)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (hidden.length) ctx.restore();
  } else if (obj.gid !== undefined) {
    // Tile object — small filled square
    const s = Math.max(6, pointRadius * 4 / 3) * zoom;
    ctx.fillStyle = color;
    ctx.fillRect(obj.x * zoom, obj.y * zoom, s, s);
    drawLabel(ctx, obj.name.charAt(0), obj.x * zoom + s / 2, obj.y * zoom + s / 2);
  } else {
    // Rectangle, turned about its top-left corner as Tiled does
    const x = obj.x * zoom;
    const y = obj.y * zoom;
    const w = obj.width * zoom;
    const h = obj.height * zoom;
    ctx.fillStyle = hexToRgba(color, 0.24);
    if (!obj.rotation) {
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((obj.rotation * Math.PI) / 180);
    ctx.fillRect(0, 0, w, h);
    ctx.strokeRect(0, 0, w, h);
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Grid
// ---------------------------------------------------------------------------

function drawGrid(
  ctx: CanvasRenderingContext2D,
  map: TmjMap,
  zoom: number,
): void {
  ctx.strokeStyle = GRID_COLOR;
  ctx.lineWidth = 1;
  const tw = map.tilewidth * zoom;
  const th = map.tileheight * zoom;
  const mapW = map.width * tw;
  const mapH = map.height * th;

  ctx.beginPath();
  for (let col = 0; col <= map.width; col++) {
    const x = col * tw;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, mapH);
  }
  for (let row = 0; row <= map.height; row++) {
    const y = row * th;
    ctx.moveTo(0, y);
    ctx.lineTo(mapW, y);
  }
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function drawLabel(ctx: CanvasRenderingContext2D, char: string, cx: number, cy: number): void {
  ctx.font = 'bold 10px sans-serif';
  const w = ctx.measureText(char).width;
  const x = cx - w / 2;
  const y = cy + 4;
  upright(ctx, cx, () => {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillText(char, x + 1, y + 1);
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.fillText(char, x, y);
  });
}
