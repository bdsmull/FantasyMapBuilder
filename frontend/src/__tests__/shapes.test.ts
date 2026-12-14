import { describe, it, expect, beforeEach, vi } from 'vitest';
import { isFreeShape, polygonPoints, readShapes, shapeAt, rotatePoints, withShapePoints } from '../utils/shapes';
import { REGION_TYPE } from '../utils/regions';
import { CONTOUR_TYPE } from '../utils/lines';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { shapeTool, shapeKey, rectangleCorners, turnHandle, turnCentre, removeShapeCorner } from '../tools/shapeTool';
import { inspectAt } from '../utils/inspect';
import { drawObjectShape } from '../canvas/tileRenderer';
import type { TmjLayer, TmjMap, TmjObject } from '../types/tmj';

let _id = 1;
/** A polygon object: a rectangle from (x0, y0) to (x1, y1), map pixels. */
const rect = (type: string, x0: number, y0: number, x1: number, y1: number, extra: Partial<TmjObject> = {}): TmjObject => ({
  id: _id++, name: '', type, x: x0, y: y0, width: 0, height: 0, visible: true,
  polygon: [{ x: 0, y: 0 }, { x: x1 - x0, y: 0 }, { x: x1 - x0, y: y1 - y0 }, { x: 0, y: y1 - y0 }], ...extra,
});
const objects = (name: string, id: number, objs: TmjObject[], visible = true): TmjLayer => ({
  type: 'objectgroup', id, name, visible, opacity: 1, offsetx: 0, offsety: 0, color: '#fff', objects: objs,
});
const tiles = (w: number, h: number): TmjLayer => ({
  type: 'tilelayer', id: 9, name: 'Ground', visible: true, opacity: 1, offsetx: 0, offsety: 0, width: w, height: h, data: new Array(w * h).fill(0),
});
const square = (layers: TmjLayer[] = [], w = 20, h = 20): TmjMap => ({
  orientation: 'orthogonal', width: w, height: h, tilewidth: 16, tileheight: 16,
  nextlayerid: 10, nextobjectid: 100, tilesets: [], layers,
});
const near = (a: { x: number; y: number }[], b: { x: number; y: number }[]) => {
  expect(a).toHaveLength(b.length);
  a.forEach((p, i) => { expect(p.x).toBeCloseTo(b[i].x, 6); expect(p.y).toBeCloseTo(b[i].y, 6); });
};

describe('free shapes on a map', () => {
  it('are polygons the editor gives no meaning of its own', () => {
    expect(isFreeShape(rect('house', 0, 0, 10, 10))).toBe(true);
    expect(isFreeShape(rect('', 0, 0, 10, 10))).toBe(true);
    expect(isFreeShape(rect(REGION_TYPE, 0, 0, 10, 10))).toBe(false);
    expect(isFreeShape(rect(CONTOUR_TYPE, 0, 0, 10, 10))).toBe(false);
    expect(isFreeShape(rect('ceiling', 0, 0, 10, 10))).toBe(false);
    expect(isFreeShape({ ...rect('house', 0, 0, 10, 10), polygon: undefined, polyline: [{ x: 0, y: 0 }, { x: 5, y: 5 }] })).toBe(false);
    expect(isFreeShape({ ...rect('house', 0, 0, 10, 10), polygon: [{ x: 0, y: 0 }, { x: 5, y: 0 }] })).toBe(false);
  });

  it("apply Tiled's rotation: clockwise degrees about the object's position", () => {
    const o = rect('house', 100, 50, 110, 70, { rotation: 90 });
    near(polygonPoints(o), [{ x: 100, y: 50 }, { x: 100, y: 60 }, { x: 80, y: 60 }, { x: 80, y: 50 }]);
    near(polygonPoints({ ...o, rotation: 0 }), [{ x: 100, y: 50 }, { x: 110, y: 50 }, { x: 110, y: 70 }, { x: 100, y: 70 }]);
  });

  it('are read from shown layers only, unless asked for all', () => {
    const map = square([
      objects('Fields', 1, [rect('field', 0, 0, 100, 100), rect('field', 0, 0, 50, 50, { visible: false })]),
      objects('Hidden', 2, [rect('house', 0, 0, 10, 10)], false),
      objects('Regions', 3, [rect(REGION_TYPE, 0, 0, 100, 100)]),
    ]);
    expect(readShapes(map).map((s) => s.type)).toEqual(['field']);
    expect(readShapes(map, false).map((s) => s.type)).toEqual(['field', 'field', 'house']);
  });

  it('a click picks the smallest shape there: a house in a field, not the field', () => {
    const field = rect('field', 0, 0, 200, 200), house = rect('house', 40, 40, 60, 60);
    const shapes = readShapes(square([objects('L', 1, [field, house])]));
    expect(shapeAt(shapes, 50, 50)?.id).toBe(house.id);
    expect(shapeAt(shapes, 100, 100)?.id).toBe(field.id);
    expect(shapeAt(shapes, 300, 300)).toBeNull();
  });

  it('Inspect finds a turned polygon where it is drawn', () => {
    const map = square([objects('L', 1, [rect('house', 100, 50, 110, 70, { rotation: 90 })])]);
    expect(inspectAt(map, 90, 55, 4)!.objects.map((o) => o.type)).toContain('house');
    expect(inspectAt(map, 105, 65, 4)!.objects.map((o) => o.type)).not.toContain('house');
  });

  it('are drawn with their rotation', () => {
    const calls: Array<[number, number]> = [];
    const ctx = new Proxy({}, {
      get: (_t, k) => (k === 'moveTo' || k === 'lineTo' ? (x: number, y: number) => calls.push([x, y]) : () => {}),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    drawObjectShape(ctx, rect('house', 100, 50, 110, 70, { rotation: 90 }), 4, 1);
    near(calls.map(([x, y]) => ({ x, y })), [{ x: 100, y: 50 }, { x: 100, y: 60 }, { x: 80, y: 60 }, { x: 80, y: 50 }]);
  });

  it('withShapePoints replaces one shape\'s corners (and its rotation) for drawing a drag', () => {
    const o = rect('house', 0, 0, 10, 10, { rotation: 30 });
    const map = square([objects('L', 1, [o])]);
    const moved = withShapePoints(map, o.id, [{ x: 5, y: 5 }, { x: 15, y: 5 }, { x: 15, y: 15 }]);
    near(readShapes(moved)[0].points, [{ x: 5, y: 5 }, { x: 15, y: 5 }, { x: 15, y: 15 }]);
    expect(withShapePoints(map, 9999, [])).toBe(map);
  });
});

describe('shapes in the store', () => {
  const s = () => useMapStore.getState();
  beforeEach(() => { s().loadMap(square([tiles(20, 20)]), 'm', 'ws'); });

  it('a new shape on a tile layer goes on a "Shapes" layer above it (one undo step)', () => {
    const id = s().addShape([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], { name: ' Mill ', type: 'mill' })!;
    const layer = s().mapData!.layers[1];
    expect(layer.name).toBe('Shapes');
    expect(s().mapData!.layers[0].name).toBe('Ground');
    expect(readShapes(s().mapData!)[0]).toMatchObject({ id, name: 'Mill', type: 'mill' });
    expect(s().mapData!.nextobjectid).toBe(id + 1);
    s().undo();
    expect(readShapes(s().mapData!)).toHaveLength(0);
    expect(s().mapData!.layers).toHaveLength(1);
  });

  it('with a tile layer active, a new shape joins the layer with the most shapes of its type', () => {
    s().loadMap(square([
      tiles(20, 20),
      objects('Open spaces', 1, [rect('square', 0, 0, 5, 5), rect('House', 0, 0, 5, 5)]),
      objects('Buildings', 2, [rect('house', 0, 0, 5, 5), rect('house', 10, 10, 15, 15)]),
    ]), 'm', 'ws');
    const corners = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
    const house = s().addShape(corners, { name: '', type: 'HOUSE' })!;
    const plaza = s().addShape(corners, { name: '', type: 'square' })!;
    const barn = s().addShape(corners, { name: '', type: 'barn' })!;
    const layerOf = (id: number) => s().mapData!.layers[readShapes(s().mapData!).find((sh) => sh.id === id)!.layerIndex].name;
    expect([layerOf(house), layerOf(plaza), layerOf(barn)]).toEqual(['Buildings', 'Open spaces', 'Shapes']);
  });

  it('a new shape goes on the active layer when it is an object layer', () => {
    s().loadMap(square([tiles(20, 20), objects('Town', 1, [])]), 'm', 'ws');
    s().setActiveLayer(1);
    s().addShape([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], { name: '', type: 'house' });
    expect(s().mapData!.layers.map((l) => l.name)).toEqual(['Ground', 'Town']);
    expect(readShapes(s().mapData!)[0].layerIndex).toBe(1);
  });

  it('updateShape changes corners (dropping a rotation), name, type and properties; deleteShape removes it', () => {
    const o = rect('house', 100, 50, 110, 70, { rotation: 90, properties: [{ name: 'stories', type: 'int', value: 2 }] });
    s().loadMap(square([objects('Town', 1, [o])]), 'm', 'ws');
    const turned = readShapes(s().mapData!)[0].points;
    s().updateShape(o.id, { points: turned });
    const layer = s().mapData!.layers[0];
    const stored = layer.type === 'objectgroup' ? layer.objects[0] : null;
    expect(stored?.rotation).toBeUndefined();
    near(readShapes(s().mapData!)[0].points, turned); // the same place, now without rotation
    s().updateShape(o.id, { name: 'The Mill', type: 'mill', properties: [{ name: 'stories', type: 'int', value: 3 }] });
    expect(readShapes(s().mapData!)[0]).toMatchObject({ name: 'The Mill', type: 'mill' });
    expect(readShapes(s().mapData!)[0].object.properties).toEqual([{ name: 'stories', type: 'int', value: 3 }]);
    s().updateShape(o.id, { properties: [] });
    expect(readShapes(s().mapData!)[0].object.properties).toBeUndefined();
    s().updateShape(o.id, { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }); // too few corners: ignored
    expect(readShapes(s().mapData!)[0].points).toHaveLength(4);
    s().deleteShape(o.id);
    expect(readShapes(s().mapData!)).toHaveLength(0);
    s().undo();
    expect(readShapes(s().mapData!)).toHaveLength(1);
  });

  it('live edits with the same key are one undo step; a new key starts another', () => {
    const o = rect('house', 0, 0, 10, 10);
    s().loadMap(square([objects('Town', 1, [o])]), 'm', 'ws');
    for (const t of ['w', 'wa', 'warehouse']) s().updateShape(o.id, { type: t }, 'visit-1');
    expect(s().past).toHaveLength(1);
    s().updateShape(o.id, { name: 'Old store' }, 'visit-2');
    s().updateShape(o.id, { points: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }] }); // no key: its own step
    s().updateShape(o.id, { name: 'Old stores' }, 'visit-2'); // after another step: not merged into the earlier one
    expect(s().past).toHaveLength(4);
    s().undo(); s().undo(); s().undo();
    expect(readShapes(s().mapData!)[0]).toMatchObject({ type: 'warehouse', name: '' });
    s().undo();
    expect(readShapes(s().mapData!)[0]).toMatchObject({ type: 'house' });
  });

  it("doesn't change regions, contours or points through the shape actions", () => {
    const region = rect(REGION_TYPE, 0, 0, 10, 10);
    s().loadMap(square([objects('Regions', 1, [region])]), 'm', 'ws');
    s().updateShape(region.id, { name: 'x' });
    s().deleteShape(region.id);
    expect(s().past).toHaveLength(0);
  });
});

describe('the Shapes tool', () => {
  const s = () => useMapStore.getState();
  const v = () => useViewStore.getState();
  let clock = 0;
  const press = (x: number, y: number) => {
    clock += 1000; // far apart in time: not a double-click
    vi.spyOn(Date, 'now').mockReturnValue(clock);
    shapeTool.onPress(0, 0, s(), { x, y });
  };
  const drag = (x: number, y: number) => shapeTool.onDrag(0, 0, s(), { x, y });
  const release = () => { shapeTool.onRelease(s()); vi.restoreAllMocks(); };
  const click = (x: number, y: number) => { press(x, y); release(); };
  const shape = (id: number) => readShapes(s().mapData!).find((sh) => sh.id === id)!;
  let field: TmjObject, house: TmjObject;

  beforeEach(() => {
    field = rect('field', 0, 0, 200, 200);
    house = rect('house', 40, 40, 60, 60);
    s().loadMap(square([objects('Town', 1, [field, house])]), 'm', 'ws');
    s().setZoom(1);
    v().setShapeMode('select');
    v().setDraftLine(null);
    v().selectShape(null);
    v().setNewShapeType('house');
  });

  it('a click inside selects the smallest shape there; a click outside every shape deselects', () => {
    click(50, 50);
    expect(v().selectedShapeId).toBe(house.id);
    click(150, 150);
    expect(v().selectedShapeId).toBe(field.id);
    click(300, 300);
    expect(v().selectedShapeId).toBeNull();
    expect(s().past).toHaveLength(0); // selecting changes nothing
  });

  it('dragging a shape moves it (one undo step); a small wobble only selects it', () => {
    press(50, 50); drag(51, 51); release();
    expect(s().past).toHaveLength(0);
    press(50, 50); drag(80, 90);
    expect(v().shapeDrag?.id).toBe(house.id); // drawn where it's going
    release();
    near(shape(house.id).points, [{ x: 70, y: 80 }, { x: 90, y: 80 }, { x: 90, y: 100 }, { x: 70, y: 100 }]);
    expect(v().shapeDrag).toBeNull();
    expect(s().past).toHaveLength(1);
    s().undo();
    near(shape(house.id).points, [{ x: 40, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 60 }, { x: 40, y: 60 }]);
  });

  it('the turn handle turns the shape about its centre', () => {
    click(50, 50);
    const h = turnHandle(shape(house.id).points, 1);
    expect(h).toEqual({ x: 50, y: 40 - 22 });
    const c = turnCentre(shape(house.id).points);
    press(h.x, h.y);
    drag(c.x + 30, c.y); // from straight above the centre to its right: a quarter turn clockwise
    release();
    near(shape(house.id).points, rotatePoints([{ x: 40, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 60 }, { x: 40, y: 60 }], c, Math.PI / 2));
    expect(s().past).toHaveLength(1);
  });

  it('corners drag; a midpoint adds a corner; Delete removes the selected corner, then the shape', () => {
    click(50, 50);
    press(60, 60); drag(70, 70); release(); // the bottom-right corner
    expect(shape(house.id).points[2]).toEqual({ x: 70, y: 70 });
    expect(v().selectedPoint).toBe(2);
    press(50, 40); drag(50, 30); release(); // the top side's midpoint
    expect(shape(house.id).points).toHaveLength(5);
    expect(shape(house.id).points[1]).toEqual({ x: 50, y: 30 });
    expect(shapeKey('Delete', s())).toBe(true); // the new corner is selected
    expect(shape(house.id).points).toHaveLength(4);
    expect(removeShapeCorner(s())).toBe(false); // none selected now
    expect(shapeKey('Delete', s())).toBe(true); // so Delete removes the shape
    expect(readShapes(s().mapData!).map((sh) => sh.id)).toEqual([field.id]);
    expect(v().selectedShapeId).toBeNull();
  });

  it('Rectangle: a drag draws one of the type for new shapes, and selects it; a click draws nothing', () => {
    v().setShapeMode('rectangle');
    v().setNewShapeType('barn');
    click(100, 100);
    expect(readShapes(s().mapData!)).toHaveLength(2);
    press(130, 120); drag(100, 100);
    expect(v().shapeDrag).toEqual({ id: -1, points: rectangleCorners({ x: 130, y: 120 }, { x: 100, y: 100 }) });
    release();
    const added = readShapes(s().mapData!)[2];
    expect(added).toMatchObject({ type: 'barn', name: '' });
    expect(added.points).toEqual([{ x: 100, y: 100 }, { x: 130, y: 100 }, { x: 130, y: 120 }, { x: 100, y: 120 }]);
    expect(v().selectedShapeId).toBe(added.id);
    expect(v().shapeMode).toBe('rectangle'); // ready for the next one
  });

  it('Polygon: clicks add corners, even inside other shapes; Enter closes it; Esc goes back to Select', () => {
    v().setShapeMode('polygon');
    click(45, 45); click(55, 45); click(55, 55);
    expect(shapeKey('Enter', s())).toBe(true);
    const added = readShapes(s().mapData!)[2];
    expect(added).toMatchObject({ type: 'house' });
    expect(added.points).toHaveLength(3);
    expect(v().selectedShapeId).toBe(added.id);
    expect(shapeKey('Escape', s())).toBe(true); // deselects
    expect(v().selectedShapeId).toBeNull();
    expect(shapeKey('Escape', s())).toBe(true); // then back to Select
    expect(v().shapeMode).toBe('select');
    expect(shapeKey('Escape', s())).toBe(false);
  });

  it("doesn't take hold of shapes on hidden layers, or while drawing", () => {
    s().loadMap(square([objects('Town', 1, [house], false)]), 'm', 'ws');
    expect(shapeTool.picks!(s(), { x: 50, y: 50 })).toBe(false);
    s().loadMap(square([objects('Town', 1, [house])]), 'm', 'ws');
    expect(shapeTool.picks!(s(), { x: 50, y: 50 })).toBe(true);
    v().setShapeMode('polygon');
    expect(shapeTool.picks!(s(), { x: 50, y: 50 })).toBe(false);
  });
});
