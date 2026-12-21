import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TmjLayer, TmjMap, TmjObject } from '../types/tmj';
import type { FloorPlan } from '../types/floorPlan';

const PLANS: FloorPlan[] = [
  // An L, off the plan's centre, with a courtyard and an outbuilding
  { name: 'House A', type: 'house', levels: [{ z: 0 }], outline: [
    { outer: [[0, 0], [6, 0], [6, 2], [2, 2], [2, 4], [0, 4]], holes: [[[3, 0.5], [3, 1.5], [5, 1.5], [5, 0.5]]] },
    { outer: [[8, 0], [9, 0], [9, 1], [8, 1]], holes: [] },
  ] },
  { name: 'Shop', type: 'shop', levels: [{ z: 0 }], outline: [{ outer: [[-2, -1], [2, -1], [2, 1], [-2, 1]], holes: [] }] },
  { name: 'Blank', levels: [{ z: 0 }], outline: [] },
];
vi.mock('../api/client', () => ({
  listFloorPlans: vi.fn(async () => PLANS), listFloorPlanUses: vi.fn(async () => ({})), copyFloorPlan: vi.fn(async () => ({})),
  getWorldSet: vi.fn(), saveWorldSet: vi.fn(),
}));

import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { copyToPlace, shapeKey, shapeTool, turnHandle } from '../tools/shapeTool';
import { outlinesOf, polygonPoints, readShapes } from '../utils/shapes';
import { inspectAt } from '../utils/inspect';
import { makeUnique } from '../utils/floorPlanLibrary';
import {
  copyCentre, copyRings, countCopies, describeUses, freePlanName, mirroredCopy, otherProperties, planCopy, planOf, planUses, readCopy,
  refreshedCopies, renamedCopies, turnedCopy, withPieces,
} from '../utils/planCopies';

const [houseA, shop, blank] = PLANS;
const PPM = 10;
const near = (a: { x: number; y: number }, x: number, y: number) => { expect(a.x).toBeCloseTo(x, 3); expect(a.y).toBeCloseTo(y, 3); };
const object = (fields: object, id = 1): TmjObject => ({ id, name: '', type: '', x: 0, y: 0, width: 0, height: 0, visible: true, ...fields });
const layer = (objects: TmjObject[]): TmjLayer => ({
  type: 'objectgroup', id: 2, name: 'Shapes', visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#fff', objects,
});
/** 1 m cells of 10 px. */
const map = (objects: TmjObject[] = []): TmjMap => ({
  orientation: 'orthogonal', width: 60, height: 60, tilewidth: 10, tileheight: 10, metersPerUnit: 1,
  nextlayerid: 10, nextobjectid: 100, tilesets: [], layers: [layer(objects)],
});
const place = (plan: FloorPlan, x: number, y: number, like?: { rotation?: number; mirror?: boolean }) =>
  object(planCopy(plan, PPM, { x, y }, { plan: '', rotation: 0, mirror: false, ...like })!);

describe('a copy of a floor plan', () => {
  it("is the outline's largest piece at the map's scale, centred where it's placed", () => {
    const o = place(houseA, 200, 100);
    expect(o.type).toBe('house');
    expect(readCopy(o)).toEqual({ plan: 'House A', rotation: 0, mirror: false });
    near(copyCentre(o), 200, 100);
    near(o, 170, 120); // the plan's origin: 3 m west and 2 m south of the middle
    expect(o.polygon).toEqual([{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: -20 }, { x: 20, y: -20 }, { x: 20, y: -40 }, { x: 0, y: -40 }]);
    expect(planCopy(blank, PPM, { x: 0, y: 0 })).toBeNull();
    expect(planOf(object({ polygon: o.polygon }))).toBeNull();
    expect(planOf(object({ point: true, properties: o.properties }))).toBeNull();
  });

  it('turns and mirrors about the middle of its outline, and back again', () => {
    const o = place(houseA, 200, 100);
    const turned = { ...o, ...turnedCopy(o, 450) };
    expect(turned.rotation).toBe(90);
    near(copyCentre(turned), 200, 100);
    near(polygonPoints(turned)[0], 180, 70); // clockwise: the bottom left corner goes to the top left
    const flipped = { ...turned, ...mirroredCopy(turned) };
    near(copyCentre(flipped), 200, 100);
    expect(readCopy(flipped)).toMatchObject({ rotation: 90, mirror: true });
    const back = { ...flipped, ...mirroredCopy(flipped) };
    const first = { ...back, ...turnedCopy(back, 0) };
    expect(first.rotation).toBeUndefined();
    polygonPoints(first).forEach((p, i) => near(p, polygonPoints(o)[i].x, polygonPoints(o)[i].y));
    expect(first.properties).toEqual(o.properties);
  });

  it('draws every piece and courtyard where the object says', () => {
    const o = place(houseA, 200, 100, { rotation: 30, mirror: true });
    const rings = copyRings(o, houseA, PPM);
    expect(rings).toHaveLength(3);
    rings[0].forEach((p, i) => near(p, polygonPoints(o)[i].x, polygonPoints(o)[i].y));
    expect(copyRings(o, undefined, PPM)).toEqual([polygonPoints(o)]); // no such plan: the stored corners
  });

  it('follows its plan: corners, type and the map scale, with the origin fixed', () => {
    const o = place(shop, 100, 100, { rotation: 90, mirror: true });
    const m = map([o, object({ polygon: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }] }, 2)]);
    expect(refreshedCopies(m, PLANS, PPM)).toBe(m);
    const grown: FloorPlan = { ...shop, type: 'inn', outline: [{ outer: [[-2, -1], [4, -1], [4, 1], [-2, 1]], holes: [] }] };
    const next = refreshedCopies(m, [houseA, grown], PPM);
    const [c, other] = (next.layers[0] as { objects: TmjObject[] }).objects;
    expect(c).toMatchObject({ x: o.x, y: o.y, rotation: 90, type: 'inn' });
    expect(c.polygon![1]).toEqual({ x: -40, y: 10 });
    expect(other).toBe((m.layers[0] as { objects: TmjObject[] }).objects[1]);
    // Nothing to go by: the copy keeps what it has
    for (const plans of [[], [houseA], [{ ...shop, outline: [] }]]) expect(refreshedCopies(m, plans, PPM)).toBe(m);
    expect(refreshedCopies(m, PLANS, null)).toBe(m);
  });

  it('saved with two flips, becomes one flip and a turn, drawn the same', () => {
    // As it was saved: the largest piece flipped each way asked for, about the origin, then turned
    const old = (mirrorX: boolean, mirrorY: boolean, rotation: number) => object({
      x: 200, y: 100, rotation, type: 'house',
      polygon: houseA.outline![0].outer.map(([x, y]) => ({ x: (mirrorX ? -x : x) * PPM, y: (mirrorY ? y : -y) * PPM })),
      properties: [
        { name: 'floorplan', type: 'string', value: 'House A' },
        ...(mirrorX ? [{ name: 'mirrorX', type: 'bool', value: true }] : []), ...(mirrorY ? [{ name: 'mirrorY', type: 'bool', value: true }] : []),
        { name: 'owner', type: 'string', value: 'Mara' },
      ],
    });
    for (const [x, y, mirror, rotation] of [[true, false, true, 30], [false, true, true, 210], [true, true, false, 210]] as const) {
      const o = old(x, y, 30);
      for (const plans of [PLANS, [shop]]) { // with its plan, and without
        const [now] = (refreshedCopies(map([o]), plans, PPM).layers[0] as { objects: TmjObject[] }).objects;
        expect(readCopy(now)).toEqual({ plan: 'House A', rotation, mirror });
        expect(now.properties!.map((p) => p.name)).toEqual(['floorplan', ...(mirror ? ['mirror'] : []), 'owner']);
        polygonPoints(now).forEach((p, i) => near(p, polygonPoints(o)[i].x, polygonPoints(o)[i].y));
      }
    }
    expect((refreshedCopies(map([old(false, true, 180)]), PLANS, PPM).layers[0] as { objects: TmjObject[] }).objects[0].rotation).toBeUndefined();
  });

  it('is counted and renamed', () => {
    const m = map([place(shop, 0, 0), place(houseA, 50, 50), { ...place(shop, 90, 90), id: 3 }]);
    expect(countCopies(m)).toEqual({ Shop: 2, 'House A': 1 });
    expect(countCopies(renamedCopies(m, 'Shop', 'Bakery'))).toEqual({ Bakery: 2, 'House A': 1 });
    expect(renamedCopies(m, 'Nowhere', 'X')).toBe(m);
    const saved = { Shop: { town: 5, village: 1 } };
    expect(planUses(saved, 'Shop')).toEqual({ total: 6, maps: { town: 5, village: 1 } });
    expect(planUses(saved, 'Shop', { name: 'town', map: m }).total).toBe(3); // the open map as it is now
    expect(planUses(saved, 'Shop', { name: 'town', map: map() }).maps).toEqual({ village: 1 });
    expect([0, 1, 37].map(describeUses)).toEqual(['not used yet', 'used once', 'used 37 times']);
    expect(freePlanName('House A', PLANS)).toBe('House A 2');
    expect(freePlanName('House A 2', [...PLANS, { name: 'house a 2', levels: [] }])).toBe('House A 3');
  });
});

describe('copies in the Shapes tool', () => {
  const store = () => useMapStore.getState();
  const view = () => useViewStore.getState();
  const objects = () => (store().mapData!.layers[0] as { objects: TmjObject[] }).objects;
  const drag = (...pts: [number, number][]) => {
    const at = pts.map(([x, y]) => ({ x, y }));
    shapeTool.onPress(0, 0, store(), at[0]);
    at.slice(1).forEach((p) => shapeTool.onDrag(0, 0, store(), p));
    shapeTool.onRelease(store());
  };
  beforeEach(() => {
    useWorldSetStore.setState({ activeWorldSetName: 'W', activeWorldSet: { name: 'W', nodes: [] } as never, floorPlans: PLANS });
    store().loadMap(map(), 'town', 'W');
    view().selectShape(null);
    view().setShapeMode('floorplan');
    view().setPlacingPlan('Shop');
  });

  it('a click places one, selected; the next is turned and mirrored like it', () => {
    drag([100, 100]);
    expect(objects()).toHaveLength(1);
    expect(view().selectedShapeId).toBe(100);
    store().updateShape(100, { copy: turnedCopy(objects()[0], 45) });
    store().updateShape(100, { copy: mirroredCopy(objects()[0]) });
    drag([300, 100]);
    expect(readCopy(objects()[1])).toEqual({ plan: 'Shop', rotation: 45, mirror: true });
    near(copyCentre(objects()[1]), 300, 100);
    store().undo();
    expect(objects()).toHaveLength(1);
  });

  it('the selected one is dragged and turned where it was placed, keeping its corners', () => {
    drag([100, 100]);
    const polygon = objects()[0].polygon;
    drag([100, 100], [130, 120]);
    expect(objects()).toHaveLength(1);
    near(copyCentre(objects()[0]), 130, 120);
    // The handle is 22 px above the top; a quarter turn to the right
    drag([130, 120 - 10 - 22], [190, 120]);
    expect(objects()[0]).toMatchObject({ rotation: 90, polygon });
    near(copyCentre(objects()[0]), 130, 120);
    expect(shapeKey('Delete', store())).toBe(true);
    expect(objects()).toHaveLength(0);
  });

  it("its corners can't be dragged in Select: that moves it", () => {
    drag([100, 100]);
    view().setShapeMode('select');
    drag([81, 91], [91, 91]); // just inside the top left corner
    near(copyCentre(objects()[0]), 110, 100);
    expect(objects()[0].polygon).toHaveLength(4);
  });

  it('a separate piece is part of the copy: clicked, dragged and inspected like the rest', () => {
    // House A's outbuilding: 8 to 9 m east and 0 to 1 m north of the origin
    store().loadMap(map([place(houseA, 200, 100)]), 'town', 'W');
    view().setShapeMode('select');
    const inspected = (x: number, y: number) => inspectAt(store().mapData!, x, y, 5, PLANS, PPM)!.objects.map((o) => o.id);
    expect(inspected(255, 115)).toEqual([1]);
    expect(inspected(240, 115)).toEqual([]); // between the pieces
    expect(shapeTool.picks!(store(), { x: 255, y: 115 })).toBe(true);
    expect(shapeTool.picks!(store(), { x: 240, y: 115 })).toBe(false);
    drag([255, 115]);
    expect(view().selectedShapeId).toBe(1);
    drag([255, 115], [285, 135]); // the selected one, by its outbuilding
    near(copyCentre(objects()[0]), 230, 120);
    drag([10, 10]);
    expect(view().selectedShapeId).toBeNull();
    // Its outlines are the ones drawn, turned and mirrored too, and the handle is above them all
    store().updateShape(1, { copy: turnedCopy(objects()[0], 90) });
    store().updateShape(1, { copy: mirroredCopy(objects()[0]) });
    const [shape] = withPieces(readShapes(store().mapData!), PLANS, PPM);
    const [main, , outbuilding] = copyRings(objects()[0], houseA, PPM);
    expect(outlinesOf(shape)).toHaveLength(2);
    outlinesOf(shape).forEach((ring, k) => ring.forEach((q, i) => near(q, [main, outbuilding][k][i].x, [main, outbuilding][k][i].y)));
    expect(turnHandle(shape, 1).y).toBeCloseTo(Math.min(...outbuilding.map((p) => p.y)) - 22, 3);
    expect(Math.min(...outbuilding.map((p) => p.y))).toBeLessThan(Math.min(...main.map((p) => p.y)));
  });

  it("can't be placed without an outline, a scale or a map of its own", () => {
    view().setPlacingPlan('Blank');
    expect(copyToPlace(store(), { x: 5, y: 5 })).toBeNull();
    view().setPlacingPlan('gone'); // the first that can be placed
    expect(copyToPlace(store(), { x: 5, y: 5 })?.type).toBe('house');
    store().loadMap({ ...map(), metersPerUnit: undefined }, 'town', 'W');
    expect(copyToPlace(store(), { x: 5, y: 5 })).toBeNull();
    store().loadMap(map(), 'Shop@0', 'W');
    expect(copyToPlace(store(), { x: 5, y: 5 })).toBeNull();
  });

  it('a renamed plan is followed in the undo steps too, without changing the map', () => {
    drag([100, 100]);
    drag([100, 100], [130, 120]);
    useMapStore.setState({ isDirty: false });
    store().renamePlanCopies('Shop', 'Bakery');
    expect(store().isDirty).toBe(false);
    expect(planOf(objects()[0])).toBe('Bakery');
    store().undo();
    expect(planOf(objects()[0])).toBe('Bakery');
    near(copyCentre(objects()[0]), 100, 100);
  });

  it('made unique, becomes a copy of the new plan and keeps its own properties', async () => {
    drag([100, 100]);
    store().updateShape(100, { copy: { properties: [...objects()[0].properties!, { name: 'owner', type: 'string', value: 'Mara' }] } });
    await expect(makeUnique(100, 'house a')).rejects.toThrow(/already exists/);
    await makeUnique(100, 'Shop 2');
    expect(planOf(objects()[0])).toBe('Shop 2');
    expect(otherProperties(objects()[0])).toEqual([{ name: 'owner', type: 'string', value: 'Mara' }]);
    expect(inspectAt(store().mapData!, 100, 100, 5)!.objects[0]).toMatchObject({ floorplan: 'Shop 2', type: 'shop', kind: 'polygon' });
  });
});
