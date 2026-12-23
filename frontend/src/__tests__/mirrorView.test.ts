/** Floor plan levels shown mirrored (#108): the picture, pointer positions, and when it applies. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mirrorCanvas, mirroredPoint, mirroredX, upright } from '../canvas/mirrorView';
import { drawLabel } from '../canvas/tileRenderer';
import { inspectTool } from '../tools/inspectTool';
import { navigateToMap, openMapIn } from '../utils/navigation';
import { useMapStore } from '../store/mapStore';
import { planShownMirrored, useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import type { TmjMap } from '../types/tmj';

vi.mock('../api/client', async (original) => ({ ...(await original<object>()), getMap: vi.fn(async () => plan()) }));

const plan = (o: Partial<TmjMap> = {}): TmjMap => ({
  orientation: 'orthogonal', width: 10, height: 8, tilewidth: 16, tileheight: 16, nextlayerid: 1, nextobjectid: 1, tilesets: [], layers: [], ...o,
});
const hex = plan({ orientation: 'hexagonal', tilewidth: 28, tileheight: 32, hexsidelength: 16, staggeraxis: 'y', staggerindex: 'odd' });

/** A canvas context that keeps its horizontal transform, and where text lands on screen. */
function canvas(width: number) {
  let t = { a: 1, e: 0 };
  const stack: (typeof t)[] = [], text: { x: number; flipped: boolean }[] = [];
  const ctx = {
    canvas: { width, height: 300 },
    save: () => { stack.push(t); },
    restore: () => { t = stack.pop()!; },
    translate: (x: number) => { t = { a: t.a, e: t.e + t.a * x }; },
    scale: (x: number) => { t = { a: t.a * x, e: t.e }; },
    getTransform: () => t,
    measureText: () => ({ width: 6 }),
    fillText: (_: string, x: number) => { text.push({ x: t.a * x + t.e, flipped: t.a < 0 }); },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, onScreen: (x: number) => t.a * x + t.e, text };
}

describe('the mirrored picture', () => {
  const view = { zoom: 2.5, pan: { x: 37, y: -12 } };
  for (const [name, map] of [['square', plan()], ['hex', hex]] as const) {
    it(`${name}: a map pixel is drawn where the pointer finds it, and the map keeps its place`, () => {
      const { ctx, onScreen } = canvas(640);
      const drawn = mirrorCanvas(ctx, map, view);
      const screen = (x: number) => onScreen(drawn.pan.x + x * drawn.zoom);
      const right = mirroredX(map, 0);
      expect(screen(right)).toBeCloseTo(view.pan.x); // its right edge is where the left one was
      expect(screen(0)).toBeCloseTo(view.pan.x + right * view.zoom);
      for (const x of [0, 13, 101.5, right]) {
        const p = mirroredPoint(map, view, { x: screen(x), y: 50 });
        expect((p.x - view.pan.x) / view.zoom).toBeCloseTo(x);
        expect(p.y).toBe(50);
      }
    });
  }

  it('text beside a marker is flipped back, and stays on its right', () => {
    const { ctx, onScreen, text } = canvas(640);
    upright(ctx, 100, () => ctx.fillText('a', 109, 0));
    expect(text.pop()).toEqual({ x: 109, flipped: false }); // unmirrored: as it was
    mirrorCanvas(ctx, plan(), view);
    upright(ctx, 100, () => ctx.fillText('a', 109, 0));
    expect(text.pop()).toEqual({ x: onScreen(100) + 9, flipped: false });
    drawLabel(ctx, 'D', 100, 0);
    expect(text.every((t) => !t.flipped)).toBe(true);
  });
});

describe('which maps are shown mirrored', () => {
  const s = () => useMapStore.getState();
  const mirrored = () => planShownMirrored(useViewStore.getState(), s().mapName);
  const open = (name: string, m?: boolean) => navigateToMap(name, { saveFirst: false, mirrored: m });
  beforeEach(() => {
    useWorldSetStore.setState({ activeWorldSetName: 'W' });
    useViewStore.getState().setPlanMirrored(false);
    s().loadMap(plan(), 'town', 'W');
  });

  it('a plan opened from a mirrored copy is; from the library, or another copy, it is not', async () => {
    await open('House A@0', true);
    expect(mirrored()).toBe(true);
    await open('town');
    expect(mirrored()).toBe(false);
    await open('House A@0');
    expect(mirrored()).toBe(false);
    await open('town');
    await open('House A@0', false);
    expect(mirrored()).toBe(false);
  });

  it('its other levels are shown the same way, and another plan as drawn', async () => {
    await open('House A@0', true);
    await open('House A@1');
    expect(mirrored()).toBe(true);
    await open('Shop@0');
    expect(mirrored()).toBe(false);
  });

  it('the switch works however the plan was opened, and carries on to its other levels', async () => {
    await open('House A@0'); // from the library
    useViewStore.getState().setPlanMirrored(true);
    expect(mirrored()).toBe(true);
    await open('House A@1');
    expect(mirrored()).toBe(true);
    useViewStore.getState().setPlanMirrored(false);
    await openMapIn('W', 'House A@0', { saveFirst: false, mirrored: true }); // Back, to how it was shown before
    expect(mirrored()).toBe(false);
    await open('town');
    await open('House A@0', true); // the next mirrored copy
    expect(mirrored()).toBe(true);
  });

  it('means nothing on a map that is not a floor plan', () => {
    useViewStore.getState().setPlanMirrored(true);
    expect(mirrored()).toBe(false);
  });

  it('back and forward show a plan as it was opened', async () => {
    await openMapIn('W', 'House A@0', { saveFirst: false, mirrored: true });
    expect(mirrored()).toBe(true);
    await openMapIn('W', 'town', { saveFirst: false, mirrored: false });
    await openMapIn('W', 'House A@0', { saveFirst: false, mirrored: false });
    expect(mirrored()).toBe(false);
  });

  it('dragging with Inspect pans the way the pointer goes', async () => {
    await open('House A@0', true);
    s().setPan({ x: 20, y: 0 });
    // The pointer moves 30 px right on screen: 30 px left in the mirrored plan's own pixels
    inspectTool.onPress(0, 0, s(), { x: 100, y: 40 });
    inspectTool.onDrag(0, 0, s(), { x: 70, y: 40 });
    expect(s().pan).toEqual({ x: 50, y: 0 });
    inspectTool.onRelease(s());
  });
});
