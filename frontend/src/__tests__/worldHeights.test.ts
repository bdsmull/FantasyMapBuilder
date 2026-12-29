import { describe, it, expect } from 'vitest';
import { buildRaster, rasterGrid, rasterHeightAt, spacingSetting, DEFAULT_SPACING_M } from '../utils/worldHeights';
import type { RasterGrid } from '../utils/worldHeights';
import { cellSizeMeters, mapFrame } from '../utils/worldCoords';
import type { MapFrame } from '../utils/worldCoords';
import type { SurfaceSource } from '../utils/worldSurface';
import { sampleGrid } from '../utils/heightGrid';
import type { HeightPatch } from '../utils/heightGrid';
import { mapFromFile } from '../api/tmjFile';
import type { TmjMap } from '../types/tmj';
import type { WorldSet, WorldSetNode } from '../types/worldSet';

declare global {
  interface ImportMeta {
    glob: (patterns: string | string[], options: { eager: true; query: string; import: string }) => Record<string, string>;
  }
}

// ---------------------------------------------------------------------------
// The shared test world set (clients/conformance), with heights from a formula
// ---------------------------------------------------------------------------

const _FILES = import.meta.glob(
  ['../../../clients/conformance/**/*.json', '../../../clients/conformance/*/maps/*.tmj'],
  { eager: true, query: '?raw', import: 'default' },
);
const _file = (suffix: string) => {
  const key = Object.keys(_FILES).find((k) => k.endsWith(suffix));
  if (!key) throw new Error(`conformance file ${suffix} not found`);
  return _FILES[key];
};

const worldSet = JSON.parse(_file('Conformance/Conformance.worldset.json')) as WorldSet;
const maps = new Map<string, TmjMap>(
  Object.entries(_FILES)
    .filter(([k]) => k.endsWith('.tmj'))
    .map(([k, text]) => [k.split('/').pop()!.replace(/\.tmj$/, ''), mapFromFile(JSON.parse(text) as TmjMap)]),
);
const nodes = worldSet.nodes;

/**
 * Maps given heights for the test, and the heights: centimeters at sample (c, r).
 * clients/python/tests and tests/test_world_heights.py use the same formula.
 */
const HEIGHT_MAPS = ['world', 'kingdom', 'province', 'city', 'cellar', 'tower', 'ring', 'straits', 'isle', 'band', 'hexring'];
const testHeight = (name: string, c: number, r: number) =>
  Math.round(100 * (10 * name.length - 30 + 40 * Math.sin(0.9 * c + 0.4 * r) + 3 * c - 2 * r));

function _patch(name: string, map: TmjMap): HeightPatch {
  const { cols, rows } = sampleGrid(map);
  const cm = new Int32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cm[r * cols + c] = testHeight(name, c, r);
  return { cols, rows, cm, mask: new Uint8Array(cols * rows) };
}

const patches = new Map(HEIGHT_MAPS.map((n) => [n, _patch(n, maps.get(n)!)]));
const lookup = (name: string): SurfaceSource | undefined => {
  const map = maps.get(name);
  const mpu = map && cellSizeMeters(map, worldSet.units);
  return map && mpu ? { map, mpu, patch: patches.get(name) ?? null } : undefined;
};
const frameOf = (name: string) => mapFrame(name, nodes, (n) => {
  const s = lookup(n);
  return s?.mpu ? { map: s.map, mpu: s.mpu } : undefined;
})!;
const roots = nodes.filter((n) => n.parentMapName === null).map((n) => n.mapName);
const spacing = spacingSetting(worldSet.worldHeightSpacingM);

const _r = (v: number) => Math.round(v * 1e6) / 1e6;

/** Each root's raster as stored: float32 values, and the grid file. */
function computeRasters() {
  const out: Record<string, { meta: Record<string, unknown>; values: Float32Array }> = {};
  for (const root of roots) {
    const built = buildRaster(frameOf(root), nodes, lookup, spacing);
    if (!built) continue;
    const values = Float32Array.from(built.values);
    const { grid } = built;
    out[root] = {
      meta: {
        root, format: 'float32le', units: 'm', cols: grid.cols, rows: grid.rows,
        west: grid.west, north: grid.north,
        east: grid.west + grid.cols * grid.spacingX, south: grid.north - grid.rows * grid.spacingY,
        spacingX: grid.spacingX, spacingY: grid.spacingY, wrapsX: grid.wrapsX,
        min: Math.min(...values), max: Math.max(...values),
      },
      values,
    };
  }
  return out;
}

/** Points to look up in each raster: sample centres, between them, past the edges, a turn round. */
function lookups(rasters: ReturnType<typeof computeRasters>) {
  const out: unknown[] = [];
  for (const [root, { meta, values }] of Object.entries(rasters)) {
    const grid = meta as unknown as RasterGrid;
    const east = grid.west + grid.cols * grid.spacingX, south = grid.north - grid.rows * grid.spacingY;
    const w = east - grid.west, h = grid.north - south;
    const points: [number, number][] = [
      [grid.west + 0.5 * grid.spacingX, grid.north - 0.5 * grid.spacingY],
      [grid.west + 0.37 * w, grid.north - 0.61 * h],
      [grid.west + 0.83 * w, grid.north - 0.29 * h],
      [grid.west + 0.1 * grid.spacingX, south + 0.2 * grid.spacingY],
      [east - 0.1 * grid.spacingX, grid.north - 0.5 * h],
      [grid.west + 0.5 * w + 2 * w, grid.north - 0.4 * h],
      [grid.west - 0.25 * w, grid.north - 0.4 * h],
      [grid.west + 0.5 * w, grid.north + 1],
    ];
    for (const [x, y] of points) {
      const height = rasterHeightAt(grid, values, x, y);
      out.push({ root, world: [_r(x), _r(y)], height: height === null ? null : _r(height) });
    }
  }
  return out;
}

function _r32(values: Float32Array): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((v, i) => view.setFloat32(i * 4, v, true));
  return bytes;
}

function _fromR32(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Float32Array.from({ length: bytes.length / 4 }, (_, i) => view.getFloat32(i * 4, true));
}

// ---------------------------------------------------------------------------

describe('world heights: shared test suite (clients/conformance)', () => {
  it('matches the stored rasters and expected lookups', async () => {
    const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
    const fs = await import(/* @vite-ignore */ 'node:fs' as string);
    const rasters = computeRasters();
    const expected = {
      note: 'Generated by frontend/src/__tests__/worldHeights.test.ts (UPDATE_CONFORMANCE=1). '
        + 'Rasters are in Conformance/world_heights, built from heights given by the formula to the maps listed. '
        + 'World meters, x east, y north; heights in meters. Compare within 1e-6.',
      heightMaps: HEIGHT_MAPS,
      heightFormula: 'cm = round(100 * (10 * len(name) - 30 + 40 * sin(0.9 * c + 0.4 * r) + 3 * c - 2 * r)) at sample (c, r)',
      rasters: Object.keys(rasters),
      worldHeight: lookups(rasters),
    };
    const dir = new URL('../../../clients/conformance/', import.meta.url);
    if (env.UPDATE_CONFORMANCE) {
      const out = new URL('Conformance/world_heights/', dir);
      fs.mkdirSync(out, { recursive: true });
      for (const [root, { meta, values }] of Object.entries(rasters)) {
        fs.writeFileSync(new URL(`${root}.json`, out), JSON.stringify(meta, null, 2) + '\n');
        fs.writeFileSync(new URL(`${root}.r32`, out), _r32(values));
      }
      fs.writeFileSync(new URL('expected_heights.json', dir), JSON.stringify(expected, null, 2) + '\n');
      return;
    }
    expect(JSON.parse(fs.readFileSync(new URL('expected_heights.json', dir), 'utf8'))).toEqual(JSON.parse(JSON.stringify(expected)));
    for (const [root, { meta, values }] of Object.entries(rasters)) {
      const stored = new URL(`Conformance/world_heights/${root}`, dir);
      expect(JSON.parse(fs.readFileSync(new URL(`${stored.href}.json`), 'utf8'))).toEqual(meta);
      expect(_fromR32(fs.readFileSync(new URL(`${stored.href}.r32`)))).toEqual(values);
    }
  });

  it('builds rasters for the roots with heights, and none for the others', () => {
    expect(Object.keys(computeRasters()).sort()).toEqual(['hexring', 'ring', 'world']);
  });
});

// ---------------------------------------------------------------------------

describe('rasterGrid', () => {
  const square = (width: number, height: number, mpu: number, wrap = false): { frame: MapFrame; map: TmjMap } => {
    const map = {
      orientation: 'orthogonal', width, height, tilewidth: 32, tileheight: 32, layers: [],
      properties: wrap ? [{ name: 'wrapX', type: 'bool', value: true }] : [],
    } as unknown as TmjMap;
    return {
      map,
      frame: { name: 'r', root: 'r', mpu, bx: 0, by: 0, ox: (width / 2) * mpu, oy: (height / 2) * mpu, circumference: wrap ? width * mpu : null },
    };
  };

  it('is 25 km apart on a world-sized map, centred cells across its extent', () => {
    const { frame, map } = square(80, 40, 500_000);
    const g = rasterGrid(frame, map)!;
    expect([g.cols, g.rows, g.spacingX, g.spacingY]).toEqual([1600, 800, 25_000, 25_000]);
    expect([g.west, g.north]).toEqual([-20_000_000, 10_000_000]);
  });

  it('is finer on a small world: 64 samples along the longer side', () => {
    const { frame, map } = square(20, 10, 1000); // 20 km x 10 km
    const g = rasterGrid(frame, map)!;
    expect([g.cols, g.rows]).toEqual([64, 32]);
    expect(g.spacingX).toBeCloseTo(312.5);
  });

  it('is coarser when 25 km would make more than 4096 samples', () => {
    const { frame, map } = square(400, 100, 500_000); // 200,000 km
    const g = rasterGrid(frame, map)!;
    expect(g.cols).toBe(4096);
    expect(g.rows).toBe(1024);
  });

  it('honours a spacing setting, within those limits', () => {
    const { frame, map } = square(80, 40, 500_000);
    expect(rasterGrid(frame, map, 100_000)!.cols).toBe(400);
    expect(rasterGrid(frame, map, 1e12)!.cols).toBe(64);
    expect(spacingSetting(undefined)).toBe(DEFAULT_SPACING_M);
    expect(spacingSetting(-5)).toBe(DEFAULT_SPACING_M);
    expect(spacingSetting(5000)).toBe(5000);
  });

  it('covers one turn of a wrapped world, whole samples round it', () => {
    const { frame, map } = square(30, 10, 3000, true); // 90 km round
    const g = rasterGrid(frame, map)!;
    expect(g.wrapsX).toBe(true);
    expect(g.cols * g.spacingX).toBeCloseTo(90_000);
  });
});

describe('rasterHeightAt', () => {
  const grid: RasterGrid = { root: 'r', cols: 4, rows: 2, west: 0, north: 20, spacingX: 10, spacingY: 10, wrapsX: false };
  const values = [0, 10, 20, 30, 100, 110, 120, 130];

  it('reads sample centres exactly and interpolates between them', () => {
    expect(rasterHeightAt(grid, values, 5, 15)).toBe(0);
    expect(rasterHeightAt(grid, values, 25, 5)).toBe(120);
    expect(rasterHeightAt(grid, values, 10, 10)).toBeCloseTo(55);
  });

  it('holds the edge value past the outer centres, and is null off the raster', () => {
    expect(rasterHeightAt(grid, values, 39, 19)).toBe(30);
    expect(rasterHeightAt(grid, values, 0, 0)).toBe(100);
    expect(rasterHeightAt(grid, values, 41, 10)).toBeNull();
    expect(rasterHeightAt(grid, values, 10, 21)).toBeNull();
  });

  it('continues round a wrapped world', () => {
    const round = { ...grid, wrapsX: true };
    expect(rasterHeightAt(round, values, 40, 15)).toBeCloseTo(15); // between the last and first column
    expect(rasterHeightAt(round, values, 45 + 40 * 3, 15)).toBeCloseTo(0);
    expect(rasterHeightAt(round, values, -35, 15)).toBeCloseTo(0);
  });
});

describe('buildRaster', () => {
  const at = (root: string, x: number, y: number) => {
    const built = buildRaster(frameOf(root), nodes, lookup, spacing)!;
    const g = built.grid;
    const i = Math.floor((x - g.west) / g.spacingX), j = Math.floor((g.north - y) / g.spacingY);
    return built.values[j * g.cols + i];
  };

  it('is null for a root without heights', () => {
    expect(buildRaster(frameOf('island'), nodes, lookup, spacing)).toBeNull();
  });

  it('takes a child\'s heights inside it, away from its edge', () => {
    // The middle of the band (a child of ring) is the band's own ground
    const band = frameOf('band');
    const g = buildRaster(frameOf('ring'), nodes, lookup, spacing)!.grid;
    const x = band.bx - band.ox + 4 * band.mpu, y = band.oy - (band.by + 1 * band.mpu);
    const i = Math.floor((x - g.west) / g.spacingX), j = Math.floor((g.north - y) / g.spacingY);
    const cx = g.west + (i + 0.5) * g.spacingX, cy = g.north - (j + 0.5) * g.spacingY;
    const bandMap = maps.get('band')!;
    const u = (cx + band.ox - band.bx) / band.mpu, v = (band.oy - cy - band.by) / band.mpu;
    // Square sample grid: bilinear between corners u, v
    const p = patches.get('band')!;
    const c0 = Math.floor(u), r0 = Math.floor(v), tx = u - c0, ty = v - r0;
    const s = (c: number, r: number) => p.cm[r * p.cols + c];
    const want = ((s(c0, r0) * (1 - tx) + s(c0 + 1, r0) * tx) * (1 - ty) + (s(c0, r0 + 1) * (1 - tx) + s(c0 + 1, r0 + 1) * tx) * ty) / 100;
    expect(bandMap.width).toBe(8);
    expect(at('ring', cx, cy)).toBeCloseTo(want, 6);
  });

  it('leaves out levels other than the ground and maps too small to see', () => {
    // Without the cellar, tower and city (all far smaller than a quarter sample on the world) nothing changes
    const without = (skip: string[]) => buildRaster(frameOf('world'), nodes.filter((n: WorldSetNode) => !skip.includes(n.mapName)), lookup, spacing)!.values;
    expect(without(['cellar', 'tower', 'city'])).toEqual(without([]));
    expect(without(['province'])).not.toEqual(without([]));
  });
});
