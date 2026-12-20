import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  applyLocation, facingPoint, footprintCorners, groupRule, groupsInUse, isLocation, readGroupRules, readLocation, readLocations,
  startingTogether, withGroupRule, DEFAULT_GROUP_RULE, GROUPS_MAP_PROPERTY,
} from '../utils/locations';
import { BUILTIN_LOCATION_KINDS, kindFor, kindsByCategory, resolveLocationKinds } from '../data/locationKinds';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { pointTool, facingTowards, FACING_HANDLE_PX, locationAt } from '../tools/pointTool';
import { drawObjectShape, drawsAsLocation } from '../canvas/tileRenderer';
import { inspectAt } from '../utils/inspect';
import type { TmjLayer, TmjMap, TmjObject } from '../types/tmj';

const obj = (o: Partial<TmjObject>): TmjObject => ({ id: 1, name: '', type: '', x: 0, y: 0, width: 0, height: 0, visible: true, ...o });
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => { expect(a.x).toBeCloseTo(b.x, 6); expect(a.y).toBeCloseTo(b.y, 6); };
const layers = (objects: TmjObject[]): TmjLayer[] => [
  { type: 'tilelayer', id: 1, name: 'Ground', visible: true, opacity: 1, offsetx: 0, offsety: 0, width: 20, height: 20, data: new Array(400).fill(0) },
  { type: 'objectgroup', id: 2, name: 'Props', visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#fff', objects },
];
/** 16 px cells of 1 m: 16 map pixels to the meter. */
const room = (objects: TmjObject[] = []): TmjMap => ({
  orientation: 'orthogonal', width: 20, height: 20, tilewidth: 16, tileheight: 16, metersPerUnit: 1,
  nextlayerid: 3, nextobjectid: 100, tilesets: [], layers: layers(objects),
});

describe('prop locations', () => {
  it('are points and rectangles the editor gives no other meaning', () => {
    expect(isLocation(obj({ point: true }))).toBe(true);
    expect(isLocation(obj({ type: 'bed', width: 16, height: 32 }))).toBe(true);
    for (const other of [
      obj({ type: 'spot height', point: true }), obj({ type: 'water', point: true }), obj({ type: 'world-origin', point: true }),
      obj({ polygon: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }] }), obj({ polyline: [{ x: 0, y: 0 }, { x: 5, y: 0 }] }),
      obj({ ellipse: true, width: 10, height: 10 }), obj({ gid: 3, width: 16, height: 16 }),
    ]) expect(isLocation(other)).toBe(false);
  });

  it("read a turned rectangle's centre, facing and footprint (Tiled turns it about its top-left corner)", () => {
    const l = readLocation(obj({ type: 'bed', x: 100, y: 50, width: 20, height: 10, rotation: 90 }), 1);
    near(l, { x: 95, y: 60 });
    expect(l).toMatchObject({ facing: 90, footprint: { w: 20, l: 10 }, chance: 1, group: '', layerIndex: 1 });
    near(facingPoint(l, 10), { x: 105, y: 60 }); // facing 90: to the right (east)
    const corners = footprintCorners(l)!;
    near(corners[0], { x: 100, y: 50 }); // back left = Tiled's (x, y)
  });

  it('write back as Tiled stores them, and read the same', () => {
    const rect = applyLocation(obj({ point: true }), { x: 95, y: 60, facing: 90, footprint: { w: 20, l: 10 }, chance: 0.5, group: 'Beds' });
    expect(rect).toMatchObject({ x: 100, y: 50, width: 20, height: 10, rotation: 90 });
    expect(rect.point).toBeUndefined();
    expect(rect.properties).toEqual([{ name: 'chance', type: 'float', value: 0.5 }, { name: 'group', type: 'string', value: 'Beds' }]);
    expect(readLocation(rect, 0)).toMatchObject({ x: 95, y: 60, facing: 90, chance: 0.5, group: 'Beds' });
    // No footprint: a point. Facing 0, chance 1 and no group are left out; own properties stay
    const withOwn = { ...rect, properties: [...rect.properties!, { name: 'loot', type: 'string' as const, value: 'gold' }] };
    const point = applyLocation(withOwn, { footprint: null, facing: 360, chance: 1, group: ' ' });
    expect(point).toMatchObject({ x: 95, y: 60, width: 0, height: 0, point: true, properties: [{ name: 'loot', type: 'string', value: 'gold' }] });
    expect(point.rotation).toBeUndefined();
  });

  it('group rules: stored on the map, exactly one by default, damaged values ignored', () => {
    const map = room();
    expect(groupRule(readGroupRules(map), 'Chests')).toEqual(DEFAULT_GROUP_RULE);
    const props = withGroupRule(undefined, {}, 'Chests', { min: 1, max: 3 });
    expect(readGroupRules({ ...map, properties: props })).toEqual({ Chests: { min: 1, max: 3 } });
    expect(withGroupRule(props, { Chests: { min: 1, max: 3 } }, 'Chests', { min: 1, max: 1 })).toEqual([]); // the default isn't stored
    const bad = (value: string) => readGroupRules({ ...map, properties: [{ name: GROUPS_MAP_PROPERTY, type: 'string', value }] });
    expect(bad('not json')).toEqual({});
    expect(bad('{"A":{"min":3,"max":1},"B":{"min":0,"max":2}}')).toEqual({ B: { min: 0, max: 2 } });
  });

  it('a group used all together: stored even at 100%, starting from a chance its locations share', () => {
    const props = withGroupRule(undefined, {}, 'Secret', { together: 1 });
    expect(props).toEqual([{ name: GROUPS_MAP_PROPERTY, type: 'string', value: '{"Secret":{"together":1}}' }]);
    expect(withGroupRule(props, { Secret: { together: 1 } }, 'Secret', DEFAULT_GROUP_RULE)).toEqual([]);
    const at = (...chances: number[]) => chances.map((value, i) => readLocation(
      obj({ id: i + 1, point: true, properties: [{ name: 'chance', type: 'float', value }] }), 0));
    expect(startingTogether(at(0.5, 0.5))).toBe(0.5);
    expect(startingTogether(at(0.5, 0.9))).toBe(1);
  });

  it('the groups in use, with how many locations each has', () => {
    const locs = readLocations(room([
      obj({ id: 1, point: true, properties: [{ name: 'group', type: 'string', value: 'Beds' }] }),
      obj({ id: 2, point: true, properties: [{ name: 'group', type: 'string', value: 'Beds' }] }),
      obj({ id: 3, point: true, properties: [{ name: 'group', type: 'string', value: 'Altars' }] }),
      obj({ id: 4, point: true }),
    ]));
    expect([...groupsInUse(locs)]).toEqual([['Altars', 1], ['Beds', 2]]);
  });

  it("kinds: the world set's list replaces the built-in one; types match ignoring case", () => {
    expect(resolveLocationKinds(undefined)).toBe(BUILTIN_LOCATION_KINDS);
    const own = [{ id: 'Altar', name: 'Altar', icon: 'A', color: '#fff' }];
    expect(resolveLocationKinds(own)).toBe(own);
    expect(kindFor('altar', own)?.name).toBe('Altar');
    expect(kindFor('', own)).toBeNull();
    expect(kindFor('bed', own)).toBeNull();
  });

  it('built-in kinds: unique IDs, each under a category, listed category by category', () => {
    const ids = BUILTIN_LOCATION_KINDS.map((k) => k.id);
    expect(new Set(ids).size).toBe(ids.length);
    const groups = kindsByCategory(BUILTIN_LOCATION_KINDS);
    expect(groups.map((g) => g.category)).toEqual(['Openings', 'Furniture', 'Containers and loot', 'Fire and light', 'Features', 'Characters']);
    expect(groups.flatMap((g) => g.kinds)).toEqual(BUILTIN_LOCATION_KINDS); // already in menu order
  });

  it("a world set's kinds: categories in order of first use, uncategorised last", () => {
    const k = (id: string, category?: string) => ({ id, name: id, icon: id[0], color: '#fff', category });
    expect(kindsByCategory([k('a'), k('b', 'X'), k('c', 'Y'), k('d', 'X'), k('e', ' ')]).map((g) => [g.category, g.kinds.map((x) => x.id)]))
      .toEqual([['X', ['b', 'd']], ['Y', ['c']], [null, ['a', 'e']]]);
  });

  it('draw as locations when they have a kind, chance or group; else as before', () => {
    const k = BUILTIN_LOCATION_KINDS;
    expect(drawsAsLocation(obj({ point: true, name: 'Well' }), k)).toBe(false); // a plain point
    expect(drawsAsLocation(obj({ name: 'Market', width: 30, height: 20 }), k)).toBe(false); // a Tiled area
    expect(drawsAsLocation(obj({ point: true, rotation: 45 }), k)).toBe(true); // a point that faces somewhere
    expect(drawsAsLocation(obj({ width: 1600, height: 1600, rotation: 132 }), k)).toBe(true); // a turned plain footprint: drawn turned
    expect(drawsAsLocation(obj({ type: 'bed', width: 16, height: 32 }), k)).toBe(true);
    expect(drawsAsLocation(obj({ point: true, properties: [{ name: 'chance', type: 'float', value: 0.5 }] }), k)).toBe(true);
  });

  it('an area rectangle with a rotation is drawn turned about its top-left corner', () => {
    const calls: Array<[string, number[]]> = [];
    const ctx = new Proxy({}, {
      get: (_t, k) => (typeof k === 'string' && ['translate', 'rotate', 'fillRect', 'strokeRect'].includes(k)
        ? (...a: number[]) => calls.push([k, a]) : () => {}),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    drawObjectShape(ctx, obj({ x: 100, y: 50, width: 20, height: 10, rotation: 90 }), 4, 1);
    expect(calls.map(([k]) => k)).toEqual(['translate', 'rotate', 'fillRect', 'strokeRect']);
    expect(calls[0][1]).toEqual([100, 50]);
    expect(calls[1][1][0]).toBeCloseTo(Math.PI / 2, 6);
  });

  it('Inspect finds a turned rectangle where it is drawn', () => {
    const map = room([obj({ id: 5, type: 'bed', x: 100, y: 50, width: 20, height: 10, rotation: 90 })]);
    expect(inspectAt(map, 93, 65, 4)!.objects.map((o) => o.id)).toContain(5);
    expect(inspectAt(map, 115, 55, 4)!.objects.map((o) => o.id)).not.toContain(5);
  });
});

describe('locations in the store', () => {
  const s = () => useMapStore.getState();
  beforeEach(() => { s().loadMap(room(), 'm', 'ws'); });

  it('addLocation: a point, or a rectangle with a footprint, on an object layer only', () => {
    expect(s().addLocation(0, { x: 10, y: 10, type: 'bed', name: '' })).toBeNull(); // a tile layer
    const id = s().addLocation(1, { x: 40, y: 40, type: 'bed', name: '', footprint: { w: 16, l: 32 }, facing: 180 })!;
    expect(readLocations(s().mapData!)[0]).toMatchObject({ id, type: 'bed', x: 40, y: 40, facing: 180, footprint: { w: 16, l: 32 } });
    s().undo();
    expect(readLocations(s().mapData!)).toHaveLength(0);
  });

  it('a group rule is undone with the rest; renaming a group renames its locations and rule in one step', () => {
    const a = s().addLocation(1, { x: 10, y: 10, type: 'chest', name: '' })!;
    const b = s().addLocation(1, { x: 50, y: 10, type: 'chest', name: '' })!;
    s().updateLocation(a, { group: 'Loot' });
    s().updateLocation(b, { group: 'Loot' });
    s().setGroupRule('Loot', { min: 0, max: 2 }, 'v1');
    s().setGroupRule('Loot', { min: 1, max: 2 }, 'v1');
    const steps = s().past.length;
    expect(readGroupRules(s().mapData!)).toEqual({ Loot: { min: 1, max: 2 } });
    s().renameGroup('Loot', 'Treasure');
    expect(readLocations(s().mapData!).map((l) => l.group)).toEqual(['Treasure', 'Treasure']);
    expect(readGroupRules(s().mapData!)).toEqual({ Treasure: { min: 1, max: 2 } });
    expect(s().past.length).toBe(steps + 1);
    s().undo();
    expect(readGroupRules(s().mapData!)).toEqual({ Loot: { min: 1, max: 2 } });
    s().undo(); // the two rule edits were one step
    expect(readGroupRules(s().mapData!)).toEqual({});
    expect(s().mapData!.properties).toBeUndefined();
  });
});

describe('the Points tool with kinds', () => {
  const s = () => useMapStore.getState();
  const v = () => useViewStore.getState();
  const click = (x: number, y: number) => { pointTool.onPress(0, 0, s(), { x, y }); pointTool.onRelease(s()); };

  beforeEach(() => {
    s().loadMap(room(), 'm', 'ws');
    s().setActiveLayer(1);
    s().setZoom(1);
    v().setSelectedObjectId(null);
    v().setNewLocationKind('bed');
  });

  it("places the panel's kind with its footprint in map pixels (a bed: 1 × 2 m), selected", () => {
    click(100, 100);
    const [bed] = readLocations(s().mapData!);
    expect(bed).toMatchObject({ type: 'bed', name: '', x: 100, y: 100, facing: 0, footprint: { w: 16, l: 32 } });
    expect(v().selectedObjectId).toBe(bed.id);
    v().setNewLocationKind('');
    click(200, 200);
    expect(readLocations(s().mapData!)[1]).toMatchObject({ type: '', name: `Point ${bed.id + 1}`, footprint: null });
  });

  it('a click inside a footprint selects it; a drag moves it by its centre', () => {
    click(100, 100);
    const id = v().selectedObjectId!;
    v().setSelectedObjectId(null);
    expect(locationAt(s().mapData!, 105, 112, 10)?.id).toBe(id); // inside, away from the marker
    pointTool.onPress(0, 0, s(), { x: 105, y: 112 });
    pointTool.onDrag(0, 0, s(), { x: 125, y: 132 });
    pointTool.onRelease(s());
    expect(v().selectedObjectId).toBe(id);
    expect(readLocations(s().mapData!)[0]).toMatchObject({ x: 125, y: 132, footprint: { w: 16, l: 32 } });
  });

  it('the facing handle turns it (one undo step)', () => {
    click(100, 100);
    const steps = s().past.length;
    expect(facingTowards({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe(90);
    expect(facingTowards({ x: 0, y: 0 }, { x: 0, y: 10 })).toBe(180);
    pointTool.onPress(0, 0, s(), { x: 100, y: 100 - FACING_HANDLE_PX }); // the handle, straight up
    expect(v().pointDrag).toMatchObject({ facing: 0 });
    pointTool.onDrag(0, 0, s(), { x: 140, y: 100 }); // to the right
    expect(v().pointDrag).toMatchObject({ facing: 90 });
    pointTool.onRelease(s());
    expect(readLocations(s().mapData!)[0]).toMatchObject({ x: 100, y: 100, facing: 90 });
    expect(s().past.length).toBe(steps + 1);
    vi.restoreAllMocks();
  });
});
