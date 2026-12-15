import { describe, it, expect, beforeEach } from 'vitest';
import { pointTool, pointKey, isPlainPoint, withPointAt } from '../tools/pointTool';
import { listPoints } from '../components/PointControls';
import { withWrap } from '../utils/worldWrap';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import type { TmjMap, TmjObject, TmjObjectLayer } from '../types/tmj';

const obj = (o: Partial<TmjObject>): TmjObject => ({ id: 1, name: '', type: '', x: 0, y: 0, width: 0, height: 0, visible: true, point: true, ...o });
const map = (): TmjMap => ({
  orientation: 'orthogonal', width: 10, height: 10, tilewidth: 10, tileheight: 10,
  nextlayerid: 3, nextobjectid: 42, tilesets: [],
  layers: [
    { type: 'tilelayer', id: 1, name: 'Ground', width: 10, height: 10, visible: true, opacity: 1, offsetx: 0, offsety: 0, data: new Array(100).fill(1) },
    { type: 'objectgroup', id: 2, name: 'Places', visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#fff', objects: [obj({ id: 7, name: 'Inn', x: 25, y: 25 })] },
  ],
});
const s = () => useMapStore.getState();
const v = () => useViewStore.getState();
const objects = () => (s().mapData!.layers[1] as TmjObjectLayer).objects;
const ids = () => objects().map((o) => o.id);

describe('Points tool (#38)', () => {
  beforeEach(() => {
    s().loadMap(map(), 'm', 'ws');
    s().setActiveLayer(1);
    s().setZoom(1);
    v().setSelectedObjectId(null);
  });

  it("takes new IDs from the map's nextobjectid, and keeps it ahead", () => {
    pointTool.onPress(8, 8, s(), { x: 85, y: 85 });
    expect(ids()).toEqual([7, 42]);
    expect(objects()[1]).toMatchObject({ name: 'Point 42', x: 85, y: 85, point: true });
    expect(s().mapData!.nextobjectid).toBe(43);
    expect(v().selectedObjectId).toBe(42);
  });

  it('a click on a point selects it instead of adding one', () => {
    pointTool.onPress(2, 2, s(), { x: 27, y: 24 });
    expect(ids()).toEqual([7]);
    expect(v().selectedObjectId).toBe(7);
  });

  it('Delete removes the selected point; Esc deselects', () => {
    pointTool.onPress(2, 2, s(), { x: 25, y: 25 });
    expect(pointKey('Escape', s())).toBe(true);
    expect(v().selectedObjectId).toBeNull();
    expect(pointKey('Delete', s())).toBe(false); // nothing selected
    pointTool.onPress(2, 2, s(), { x: 25, y: 25 });
    expect(pointKey('Delete', s())).toBe(true);
    expect(ids()).toEqual([]);
    expect(v().selectedObjectId).toBeNull();
  });

  it('right-click removes the nearest point', () => {
    pointTool.onRightPress!(2, 2, s(), { x: 30, y: 30 });
    expect(ids()).toEqual([]);
  });

  it('adding a point can be undone and redone', () => {
    pointTool.onPress(8, 8, s(), { x: 85, y: 85 });
    s().undo();
    expect(ids()).toEqual([7]);
    s().redo();
    expect(ids()).toEqual([7, 42]);
    expect(objects()[1].name).toBe('Point 42');
  });

  it('spot heights and water bodies are not plain points', () => {
    expect(isPlainPoint(obj({}))).toBe(true);
    expect(isPlainPoint(obj({ type: 'spot height' }))).toBe(false);
    expect(isPlainPoint(obj({ type: 'water' }))).toBe(false);
    expect(isPlainPoint(obj({ point: undefined, polyline: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }))).toBe(false);
  });

  it('places a point where you click, not at the cell centre', () => {
    pointTool.onPress(6, 3, s(), { x: 63.4, y: 31.6 });
    expect(objects()[1]).toMatchObject({ x: 63, y: 32 });
  });

  it('a click just beside a point (outside its marker) places a new one', () => {
    pointTool.onPress(2, 2, s(), { x: 37, y: 25 }); // 12 px away; the marker is 10 px
    expect(ids()).toEqual([7, 42]);
    s().setZoom(4); // closer in, the marker covers less of the map
    pointTool.onPress(2, 2, s(), { x: 28, y: 25 });
    expect(ids()).toEqual([7, 42, 43]);
  });

  it('drag a point to move it: one undo step, drawn where it goes meanwhile', () => {
    pointTool.onPress(2, 2, s(), { x: 26, y: 25 });
    pointTool.onDrag(5, 5, s(), { x: 50, y: 40 });
    expect(v().pointDrag).toEqual({ id: 7, x: 50, y: 40 });
    expect(objects()[0]).toMatchObject({ x: 25, y: 25 }); // not moved until released
    expect(withPointAt(s().mapData!, 7, 50, 40).layers[1]).toMatchObject({ objects: [{ id: 7, x: 50, y: 40 }] });
    pointTool.onDrag(5, 5, s(), { x: 55.4, y: 44.6 });
    pointTool.onRelease(s());
    expect(objects()[0]).toMatchObject({ id: 7, name: 'Inn', x: 55, y: 45 });
    expect(v().pointDrag).toBeNull();
    expect(v().selectedObjectId).toBe(7);
    s().undo();
    expect(objects()[0]).toMatchObject({ x: 25, y: 25 });
  });

  it('a click on a point (or a jiggle under 3 screen pixels) does not move it', () => {
    pointTool.onPress(2, 2, s(), { x: 26, y: 25 });
    pointTool.onDrag(2, 2, s(), { x: 27, y: 26 });
    pointTool.onRelease(s());
    expect(objects()[0]).toMatchObject({ x: 25, y: 25 });
    expect(s().past).toHaveLength(0);
  });

  it('Esc during a drag puts the point back', () => {
    pointTool.onPress(2, 2, s(), { x: 25, y: 25 });
    pointTool.onDrag(5, 5, s(), { x: 50, y: 50 });
    pointTool.onCancel!(s());
    pointTool.onRelease(s());
    expect(objects()[0]).toMatchObject({ x: 25, y: 25 });
    expect(v().pointDrag).toBeNull();
  });

  it('on a wrapped map, a point dragged across the seam lands on the world', () => {
    s().loadMap({ ...map(), properties: withWrap([], true) }, 'm', 'ws');
    pointTool.onPress(2, 2, s(), { x: 25, y: 25 });
    pointTool.onDrag(0, 2, s(), { x: -15, y: 25 });
    pointTool.onRelease(s());
    expect(objects()[0]).toMatchObject({ x: 85, y: 25 });
  });

  it('rename a point (one undo step); an empty name is ignored', () => {
    s().updatePoint(7, { name: '  Prancing Pony ' });
    expect(objects()[0].name).toBe('Prancing Pony');
    s().updatePoint(7, { name: '   ' });
    expect(objects()[0].name).toBe('Prancing Pony');
    s().undo();
    expect(objects()[0].name).toBe('Inn');
  });

  it("lists the map's plain points with their layer", () => {
    pointTool.onPress(8, 8, s(), { x: 85, y: 85 });
    const m = s().mapData!;
    const withSpot = { ...m, layers: [...m.layers, { ...(m.layers[1] as TmjObjectLayer), id: 9, name: 'Heights', visible: false, objects: [obj({ id: 50, type: 'spot height' })] }] };
    expect(listPoints(withSpot).map((p) => [p.location.id, p.layer, p.layerVisible])).toEqual([[7, 'Places', true], [42, 'Places', true]]);
  });
});
