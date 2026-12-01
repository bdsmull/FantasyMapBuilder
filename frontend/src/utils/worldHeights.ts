/**
 * Whole-world height raster (#47): the ground of each world sampled on a regular grid in
 * world meters, so tools can read heights anywhere without opening every map.
 *
 * The server builds and stores the rasters (server/world_heights.py, which mirrors this);
 * this is the reference it's checked against (clients/conformance), and the reader.
 *
 * One raster per root map with heights. A sample is the assembled ground surface at its
 * centre (surfaceAt: the most detailed map covering the point, easing into its parent at
 * its edge), from the root and its Z = 0 descendants with heights. Maps smaller than a
 * quarter of the spacing are left out, with their descendants.
 *
 * Grid: 25 km apart (or the world set's `worldHeightSpacingM`), finer if that gives fewer
 * than 64 samples along the root's longer side, coarser if more than 4096; then adjusted
 * so whole samples fit the root's extent, or once round the world when it wraps.
 * Sample (i, j) is at (west + (i + 0.5) * spacingX, north - (j + 0.5) * spacingY).
 */

import type { TmjMap } from '../types/tmj';
import type { WorldSetNode } from '../types/worldSet';
import type { HeightPatch } from './heightGrid';
import type { MapFrame } from './worldCoords';
import { worldRect } from './worldCoords';
import { cellToPixel, placedChildren, surfaceAt } from './worldSurface';
import type { SurfaceSource } from './worldSurface';
import { mod } from './worldWrap';

export const WORLD_HEIGHTS_FOLDER = 'world_heights';
export const SPACING_PROPERTY = 'worldHeightSpacingM';
export const DEFAULT_SPACING_M = 25_000;
const _MIN_ACROSS = 64;
const _MAX_ACROSS = 4096;
/** Maps whose longer side is shorter than this share of the spacing are left out. */
const _MIN_EXTENT = 0.25;

/** A world's sample grid, as stored in world_heights/<root>.json. */
export interface RasterGrid {
  root: string;
  cols: number;
  rows: number;
  west: number;
  north: number;
  spacingX: number;
  spacingY: number;
  /** Whether x repeats every cols * spacingX meters. */
  wrapsX: boolean;
}

/** The world set's spacing setting, if it's a usable one. */
export function spacingSetting(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : DEFAULT_SPACING_M;
}

/** The sample grid of a root map's world (its frame is its own). */
export function rasterGrid(frame: MapFrame, map: TmjMap, spacing: number = DEFAULT_SPACING_M): RasterGrid | null {
  const rect = worldRect(frame, map);
  const width = frame.circumference ?? rect.east - rect.west;
  const height = rect.north - rect.south;
  const longer = Math.max(width, height);
  if (!(longer > 0)) return null;
  const s = Math.max(Math.min(spacing, longer / _MIN_ACROSS), longer / _MAX_ACROSS);
  const cols = Math.max(1, Math.round(width / s));
  const rows = Math.max(1, Math.round(height / s));
  return {
    root: frame.root, cols, rows, west: rect.west, north: rect.north,
    spacingX: width / cols, spacingY: height / rows, wrapsX: frame.circumference !== null,
  };
}

/**
 * A root's raster: heights in meters, row-major from the north-west. `lookup` gives each
 * map with its heights (null without) and cell size; null if the root has no heights.
 */
export function buildRaster(
  frame: MapFrame,
  nodes: WorldSetNode[],
  lookup: (name: string) => SurfaceSource | undefined,
  spacing: number = DEFAULT_SPACING_M,
): { grid: RasterGrid; values: Float64Array } | null {
  const root = lookup(frame.root);
  if (!root?.patch || !root.mpu) return null;
  const grid = rasterGrid(frame, root.map, spacing);
  if (!grid) return null;
  const minExtent = _MIN_EXTENT * Math.min(grid.spacingX, grid.spacingY);
  const children = placedChildren(frame.root, root.mpu, nodes, lookup,
    (child) => Math.max(child.map.width, child.map.height) * (child.mpu ?? 0) >= minExtent);
  const values = new Float64Array(grid.cols * grid.rows);
  const patch: HeightPatch = root.patch;
  for (let j = 0; j < grid.rows; j++) {
    const v = (frame.oy - (grid.north - (j + 0.5) * grid.spacingY)) / root.mpu;
    for (let i = 0; i < grid.cols; i++) {
      const u = (grid.west + (i + 0.5) * grid.spacingX + frame.ox) / root.mpu;
      const p = cellToPixel(root.map, u, v);
      values[j * grid.cols + i] = surfaceAt(root.map, patch, children, p.x, p.y, frame.root).cm / 100;
    }
  }
  return { grid, values };
}

/**
 * Height (meters) at world point (x, y), bilinear between the samples around it, or null
 * off the raster. Past the outer sample centres it holds the edge value; a wrapped world
 * continues round.
 */
export function rasterHeightAt(grid: RasterGrid, values: ArrayLike<number>, x: number, y: number): number | null {
  const east = grid.west + grid.cols * grid.spacingX;
  const south = grid.north - grid.rows * grid.spacingY;
  if (y > grid.north || y < south || (!grid.wrapsX && (x < grid.west || x > east))) return null;
  let fx = (x - grid.west) / grid.spacingX - 0.5;
  fx = grid.wrapsX ? mod(fx, grid.cols) : Math.min(Math.max(fx, 0), grid.cols - 1);
  const fy = Math.min(Math.max((grid.north - y) / grid.spacingY - 0.5, 0), grid.rows - 1);
  const c0 = Math.floor(fx), r0 = Math.floor(fy);
  const tx = fx - c0, ty = fy - r0;
  const c1 = grid.wrapsX ? (c0 + 1) % grid.cols : Math.min(c0 + 1, grid.cols - 1);
  const r1 = Math.min(r0 + 1, grid.rows - 1);
  const at = (c: number, r: number) => values[r * grid.cols + c];
  return (at(c0, r0) * (1 - tx) + at(c1, r0) * tx) * (1 - ty) + (at(c0, r1) * (1 - tx) + at(c1, r1) * tx) * ty;
}
