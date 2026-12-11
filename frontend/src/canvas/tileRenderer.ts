/**
 * HTML5 Canvas renderer for square-grid TileMaps.
 * Mirrors the functionality of map_editor/rendering/tile_renderer.py.
 */

import { drawLine } from './lineRenderer';
import type { LineStyleFn } from './lineRenderer';
import { CONTOUR_TYPE } from '../utils/lines';
import { CEILING_TYPE } from '../utils/ceilings';
import { isRegion } from '../utils/regions';
import { WORLD_ORIGIN_TYPE } from '../utils/worldCoords';
import type { TmjMap, TmjTileLayer, TmjObjectLayer } from '../types/tmj';
import { isTileLayer, isObjectLayer } from '../types/tmj';
import type { ViewState } from './canvasUtils';
import { getTileInfo, isPointObject, objectColor } from './canvasUtils';
import { MIN_SYMBOL_CELL_PX, symbolInk, symbolStamp, tileSymbol } from './terrainSymbols';

const BACKGROUND = '#141414';
const GRID_COLOR = 'rgba(0,0,0,0.27)';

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
        drawObjectLayer(ctx, layer, map.tilewidth, zoom, lineStyle);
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
  lineStyle?: LineStyleFn,
): void {
  for (const obj of layer.objects) {
    if (!obj.visible || obj.type === CONTOUR_TYPE || obj.type === CEILING_TYPE || isRegion(obj) || obj.type === WORLD_ORIGIN_TYPE) continue; // drawn by the editor
    if (obj.polyline) {
      const style = lineStyle?.(obj);
      if (style) drawLine(ctx, obj, zoom, style.cls, style.pixelsPerMeter, { exclude: style.exclude });
      continue;
    }
    drawObjectShape(ctx, obj, Math.max(4, tileW / 4), zoom);
  }
}

/**
 * Draw one object that isn't a line: a point as a filled circle of `pointRadius` map
 * pixels with its initial; an ellipse, polygon or rectangle as a translucent fill with an
 * outline, coloured by type; a tile object as a small square. Shared by the square and
 * hex renderers.
 */
export function drawObjectShape(
  ctx: CanvasRenderingContext2D,
  obj: TmjObjectLayer['objects'][0],
  pointRadius: number,
  zoom: number,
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
    ctx.beginPath();
    ctx.moveTo((obj.x + obj.polygon[0].x) * zoom, (obj.y + obj.polygon[0].y) * zoom);
    for (const pt of obj.polygon.slice(1)) {
      ctx.lineTo((obj.x + pt.x) * zoom, (obj.y + pt.y) * zoom);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (obj.gid !== undefined) {
    // Tile object — small filled square
    const s = Math.max(6, pointRadius * 4 / 3) * zoom;
    ctx.fillStyle = color;
    ctx.fillRect(obj.x * zoom, obj.y * zoom, s, s);
    drawLabel(ctx, obj.name.charAt(0), (obj.x + s / 2) * zoom, (obj.y + s / 2) * zoom);
  } else {
    // Rectangle
    const x = obj.x * zoom;
    const y = obj.y * zoom;
    const w = obj.width * zoom;
    const h = obj.height * zoom;
    ctx.fillStyle = hexToRgba(color, 0.24);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    drawLabel(ctx, obj.name.charAt(0), x + w / 2, y + h / 2);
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
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillText(char, x + 1, y + 1);
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.fillText(char, x, y);
}

/** Parse a CSS rgb() string like 'rgb(255,80,80)' and add alpha. */
function hexToRgba(color: string, alpha: number): string {
  const m = color.match(/rgb\((\d+),(\d+),(\d+)\)/);
  if (m) return `rgba(${m[1]},${m[2]},${m[3]},${alpha})`;
  return color;
}
