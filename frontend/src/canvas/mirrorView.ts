/**
 * Showing a map mirrored, left to right (#108): a floor plan level opened from a mirrored copy
 * looks as the building does on the map it came from. Only the picture is flipped, about the
 * middle of the map, so the map keeps its place on screen and zoom and pan mean what they
 * always do. Tools and renderers work in the map's own pixels: the canvas is flipped as a whole
 * (`mirrorCanvas`), text and icons are flipped back (`upright`), and pointer positions are
 * flipped before they're made map positions (`mirroredPoint`).
 */
import type { TmjMap } from '../types/tmj';
import { mapPixelSize } from '../utils/worldCoords';
import type { ViewState } from './canvasUtils';

type Pt = { x: number; y: number };

/** The map pixel shown, mirrored, where `x` is otherwise (and the other way round). */
export function mirroredX(map: TmjMap, x: number): number {
  return mapPixelSize(map).width - x;
}

/** A canvas point's place on the unmirrored picture: what's under the pointer is there. */
export function mirroredPoint(map: TmjMap, view: ViewState, p: Pt): Pt {
  return { x: 2 * view.pan.x + mapPixelSize(map).width * view.zoom - p.x, y: p.y };
}

/**
 * Flips the canvas left to right (until the caller's ctx.restore) and returns the view to draw
 * the map with, so that it lands where `view` puts it. Renderers can go on working out what's
 * in sight from the view they're given.
 */
export function mirrorCanvas(ctx: CanvasRenderingContext2D, map: TmjMap, view: ViewState): ViewState {
  const { width } = ctx.canvas;
  ctx.translate(width, 0);
  ctx.scale(-1, 1);
  return { zoom: view.zoom, pan: { x: width - view.pan.x - mapPixelSize(map).width * view.zoom, y: view.pan.y } };
}

/**
 * Runs `draw`, which draws text or an icon at or beside `x`, so it reads the right way round on
 * a mirrored canvas: flipped back about `x`, so what's to the right of `x` is still on its right.
 */
export function upright(ctx: CanvasRenderingContext2D, x: number, draw: () => void): void {
  if (!((ctx.getTransform?.()?.a ?? 1) < 0)) { draw(); return; }
  ctx.save();
  ctx.translate(2 * x, 0);
  ctx.scale(-1, 1);
  draw();
  ctx.restore();
}
