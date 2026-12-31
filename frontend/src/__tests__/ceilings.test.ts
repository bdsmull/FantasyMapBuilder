import { describe, it, expect, beforeEach } from 'vitest';
import {
  ceilingAt, ceilingAtPixel, hasHeadroom, headroomGrid, headroomDifference, readCeilings, slabCm, mapHeadroomCm, mapLevelHeightCm, nextFloorUp,
  ceilingShape, ceilingProperties, withLengthProperty, NO_CEILING_CONTEXT, OPEN_SKY, DEFAULT_SLAB_CM, CEILING_TYPE, describeCeiling,
} from '../utils/ceilings';
import type { CeilingContext, CeilingArea } from '../utils/ceilings';
import { placeChild } from '../utils/worldSurface';
import { createPatch } from '../utils/heightGrid';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { heightTool } from '../tools/heightTool';
import { removeShapeCorner, shapeKey, shapeTool } from '../tools/shapeTool';
import { readShapes, readToolShapes } from '../utils/shapes';
import type { TmjMap, TmjObjectLayer } from '../types/tmj';

const square = (w = 10, h = 10, extra: Partial<TmjMap> = {}): TmjMap => ({
  orientation: 'orthogonal', width: w, height: h, tilewidth: 16, tileheight: 16,
  nextlayerid: 1, nextobjectid: 1, tilesets: [], layers: [], ...extra,
});
const withProps = (map: TmjMap, headroomM?: number, slabM?: number): TmjMap => ({
  ...map,
  properties: [
    ...(headroomM !== undefined ? [{ name: 'headroom', type: 'float' as const, value: headroomM }] : []),
    ...(slabM !== undefined ? [{ name: 'slab', type: 'float' as const, value: slabM }] : []),
  ],
});
/** A ceiling shape covering cells (c0, r0) to (c1, r1) of a 16 px map. */
const area = (c0: number, r0: number, c1: number, r1: number, headroomCm: number, name = ''): CeilingArea => ({
  id: 1, layerIndex: 0, name, headroomCm,
  points: [{ x: c0 * 16, y: r0 * 16 }, { x: c1 * 16, y: r0 * 16 }, { x: c1 * 16, y: r1 * 16 }, { x: c0 * 16, y: r1 * 16 }],
});

/**
 * A ground floor (Z 0) and an upper floor (Z +1), both 10x10 cells of 1 m, on the same
 * anchor of a parent with 10 m cells. The upper floor's own floor is at `upperCm`.
 */
function building(upperCm: number, upperSlabCm = DEFAULT_SLAB_CM, upperWidth = 10) {
  const ground = square();
  const upper = square(upperWidth, 10);
  const ctx: CeilingContext = {
    z: 0,
    place: placeChild(10, 10, 1, 10, { col: 5, row: 5 }),
    above: [{
      name: 'upper', z: 1, map: upper, patch: createPatch(upper, upperCm), slabCm: upperSlabCm,
      place: placeChild(upperWidth, 10, 1, 10, { col: 5, row: 5 }),
    }],
    ground: null,
  };
  return { ground, ctx };
}

describe('map settings', () => {
  it('reads headroom and slab, with the world set and built-in defaults', () => {
    expect(mapHeadroomCm(square(), NO_CEILING_CONTEXT)).toBeNull();
    expect(mapHeadroomCm(withProps(square(), 2.5), NO_CEILING_CONTEXT)).toBe(250);
    expect(slabCm(square())).toBe(DEFAULT_SLAB_CM);
    expect(slabCm(square(), 0.5)).toBe(50);
    expect(slabCm(withProps(square(), undefined, 0), 0.5)).toBe(0); // the map's own wins, even 0
  });

  it('has a level height that takes in the floor above', () => {
    const map = (name: string, value: number) => ({ ...square(), properties: [{ name, type: 'float', value }] }) as TmjMap;
    const under = { ...NO_CEILING_CONTEXT, floorAbove: { cm: 50, name: 'upper' } };
    expect(mapHeadroomCm(map('levelHeight', 3), NO_CEILING_CONTEXT)).toBe(270); // the default floor
    expect(mapHeadroomCm(map('levelHeight', 3), under)).toBe(250);
    expect(mapHeadroomCm(map('levelHeight', 0.4), under)).toBe(1); // thinner than the floor
    // A headroom from before stays as it is, and shows as the height that gives it
    expect([mapHeadroomCm(map('headroom', 3), under), mapLevelHeightCm(map('headroom', 3), under)]).toEqual([300, 350]);
    expect(mapLevelHeightCm(square(), under)).toBeNull();
  });

  it('finds the floor above: the next level up over the map', () => {
    const at = (name: string, z: number, left: number, slabCm: number) => ({ name, z, slabCm, place: { left, top: 0, width: 2, height: 2, scale: 1, band: 0 } });
    const own = at('own', 0, 0, 0).place;
    expect(nextFloorUp(own, [at('top', 2, 0, 90), at('beside', 1, 2, 80), at('thin', 1, 1, 20), at('thick', 1, -1, 40)])).toEqual({ cm: 40, name: 'thick' });
    expect(nextFloorUp(own, [at('beside', 1, 2, 80)])).toBeUndefined();
  });

  it('length properties are set in meters and removed with null', () => {
    const props = withLengthProperty([{ name: 'sea', type: 'bool', value: false }], 'headroom', 320);
    expect(props).toEqual([{ name: 'sea', type: 'bool', value: false }, { name: 'headroom', type: 'float', value: 3.2 }]);
    expect(withLengthProperty(props, 'headroom', null)).toEqual([{ name: 'sea', type: 'bool', value: false }]);
  });

  it('reads ceiling objects from object layers, ignoring shapes without a headroom', () => {
    const layer: TmjObjectLayer = {
      type: 'objectgroup', id: 1, name: 'Ceilings', visible: true, opacity: 1, offsetx: 0, offsety: 0, draworder: 'topdown', color: '#9b6bd1',
      objects: [
        { id: 4, name: 'Hall', type: CEILING_TYPE, width: 0, height: 0, visible: true,
          ...ceilingShape([{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 32 }]), properties: ceilingProperties([], 600) },
        { id: 5, name: '', type: CEILING_TYPE, width: 0, height: 0, visible: true,
          ...ceilingShape([{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 32 }]) },
      ],
    };
    const [hall, ...rest] = readCeilings(square(10, 10, { layers: [layer] }));
    expect(rest).toHaveLength(0);
    expect(hall).toMatchObject({ id: 4, name: 'Hall', headroomCm: 600 });
    expect(hall.points[1]).toEqual({ x: 32, y: 0 });
  });
});

describe('ceilingAt', () => {
  it('open sky with nothing above, no headroom and no shapes', () => {
    expect(ceilingAt(square(), 0, NO_CEILING_CONTEXT, [], null, 80, 80)).toBeNull();
  });

  it('the floor above, less its slab', () => {
    const { ground, ctx } = building(400);
    expect(ceilingAt(ground, 100, ctx, [], null, 80, 80)).toEqual({ cm: 370, headroomCm: 270, source: 'level', name: 'upper' });
    expect(ceilingAt(ground, 100, { ...ctx, above: [{ ...ctx.above[0], slabCm: 0 }] }, [], null, 80, 80)!.cm).toBe(400);
  });

  it('only where the level above covers the spot', () => {
    const { ground, ctx } = building(400, DEFAULT_SLAB_CM, 4); // the upper floor covers the middle 4 m
    expect(ceilingAt(ground, 100, ctx, [], null, 80, 80)?.source).toBe('level');
    expect(ceilingAt(ground, 100, ctx, [], null, 8, 80)).toBeNull();
  });

  it('the map\'s headroom applies under a higher floor above, but not over a lower one', () => {
    const { ground, ctx } = building(400);
    expect(ceilingAt(ground, 100, ctx, [], 200, 80, 80)).toMatchObject({ headroomCm: 200, source: 'map' });
    expect(ceilingAt(ground, 100, ctx, [], 500, 80, 80)).toMatchObject({ headroomCm: 270, source: 'level' });
  });

  it('inside a shape its headroom replaces the map\'s, higher or lower, but stays under the floor above', () => {
    const map = square();
    const hall = area(2, 2, 6, 6, 600, 'Hall'), passage = area(7, 2, 9, 6, 120);
    expect(ceilingAt(map, 0, NO_CEILING_CONTEXT, [hall, passage], 300, 64, 64)).toMatchObject({ headroomCm: 600, source: 'object', name: 'Hall' });
    expect(ceilingAt(map, 0, NO_CEILING_CONTEXT, [hall, passage], 300, 128, 64)).toMatchObject({ headroomCm: 120, source: 'object' });
    expect(ceilingAt(map, 0, NO_CEILING_CONTEXT, [hall, passage], 300, 8, 8)).toMatchObject({ headroomCm: 300, source: 'map' });
    const { ground, ctx } = building(400);
    expect(ceilingAt(ground, 0, ctx, [hall], 300, 64, 64)).toMatchObject({ cm: 370, source: 'level' });
  });

  it('below ground: the next level up, else the parent\'s ground', () => {
    const parent = square();
    const cave = square();
    const ctx: CeilingContext = {
      z: -1, place: placeChild(10, 10, 1, 10, { col: 5, row: 5 }), above: [],
      ground: { name: 'region', map: parent, patch: createPatch(parent, 5_000) },
    };
    expect(ceilingAt(cave, 1_000, ctx, [], null, 80, 80)).toEqual({ cm: 5_000, headroomCm: 4_000, source: 'ground', name: 'region' });
    expect(ceilingAt(cave, 1_000, ctx, [], 400, 80, 80)).toMatchObject({ headroomCm: 400, source: 'map' });
    // On the ground (Z 0) the parent's heights are not a ceiling
    expect(ceilingAt(cave, 1_000, { ...ctx, z: 0 }, [], null, 80, 80)).toBeNull();
  });

  it('takes the floor of the nearest level above, not one further up', () => {
    const { ground, ctx } = building(400);
    const top = square();
    const higher = { ...ctx.above[0], name: 'roof', z: 2, map: top, patch: createPatch(top, 200) };
    expect(ceilingAt(ground, 100, { ...ctx, above: [...ctx.above, higher] }, [], null, 80, 80)?.name).toBe('upper');
  });
});

describe('headroom grid and differences', () => {
  it('per cell, with the floor from the map\'s heights', () => {
    const map = withProps(square(), 3);
    const patch = createPatch(map, 0);
    const grid = headroomGrid(map, patch, NO_CEILING_CONTEXT, [area(0, 0, 2, 2, 150)]);
    expect(grid[0]).toBe(150);
    expect(grid[5 * 10 + 5]).toBe(300);
    expect(ceilingAtPixel(map, patch, NO_CEILING_CONTEXT, [], 80, 80)?.headroomCm).toBe(300);
    expect(headroomGrid(square(), patch, NO_CEILING_CONTEXT, [])[0]).toBe(OPEN_SKY);
  });

  it('compares with the map\'s own headroom, or open sky when it has none', () => {
    expect(headroomDifference(300, 300)).toBe(0);
    expect(headroomDifference(300.5, 300)).toBe(0);
    expect(headroomDifference(120, 300)).toBe(-1);
    expect(headroomDifference(600, 300)).toBe(1);
    expect(headroomDifference(OPEN_SKY, null)).toBe(0);
    expect(headroomDifference(250, null)).toBe(-1);
  });
});

describe('ceilings without heights', () => {
  const area: CeilingArea = { id: 1, layerIndex: 0, name: '', points: [{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 32 }, { x: 0, y: 32 }], headroomCm: 150 };

  it('count on their own: how the floor lies to other maps is not known', () => {
    const m = square();
    expect(ceilingAtPixel(m, null, NO_CEILING_CONTEXT, [area], 16, 16)).toEqual({ cm: 150, headroomCm: 150, source: 'object', name: '' });
    expect(ceilingAtPixel(m, null, NO_CEILING_CONTEXT, [area], 80, 80)).toBeNull();
    const own = { ...m, properties: withLengthProperty(undefined, 'headroom', 300) };
    expect(ceilingAtPixel(own, null, NO_CEILING_CONTEXT, [area], 80, 80)).toMatchObject({ headroomCm: 300, source: 'map' });
  });

  it('are enough for a map to have headroom to show', () => {
    const m = square();
    expect(hasHeadroom(m, null, NO_CEILING_CONTEXT)).toBe(false);
    expect(hasHeadroom(m, createPatch(m, 0), NO_CEILING_CONTEXT)).toBe(true);
    expect(hasHeadroom({ ...m, properties: withLengthProperty(undefined, 'headroom', 300) }, null, NO_CEILING_CONTEXT)).toBe(true);
  });
});

describe('open ceilings', () => {
  it('take away the map’s headroom, but not a level above or a ceiling shape', () => {
    const { ground, ctx } = building(300, DEFAULT_SLAB_CM, 4); // the upper floor covers columns 3 to 6
    const map = withProps(ground, 2);
    const patch = createPatch(map, 0);
    const open = area(0, 0, 10, 10, OPEN_SKY, 'Yard');
    const at = (areas: CeilingArea[], col: number) => ceilingAtPixel(map, patch, ctx, areas, (col + 0.5) * 16, 24)!;
    expect(at([open], 0)).toEqual({ cm: OPEN_SKY, headroomCm: OPEN_SKY, source: 'open', name: 'Yard' });
    expect(describeCeiling(at([open], 0))).toBe("open ceiling 'Yard'");
    expect(at([open], 5)).toMatchObject({ headroomCm: 270, source: 'level' });
    // A pergola in the yard, whichever was drawn first
    const pergola = area(0, 0, 2, 2, 220);
    for (const areas of [[open, pergola], [pergola, open]]) expect(at(areas, 0)).toMatchObject({ headroomCm: 220, source: 'object' });
  });

  it('below ground, open a pit to the sky', () => {
    const map = square(), parent = square();
    const ctx: CeilingContext = { z: -1, place: placeChild(10, 10, 1, 10, { col: 5, row: 5 }), above: [], ground: { name: 'town', map: parent, patch: createPatch(parent, 0) } };
    const patch = createPatch(map, -400);
    expect(ceilingAtPixel(map, patch, ctx, [], 24, 24)).toMatchObject({ headroomCm: 400, source: 'ground' });
    expect(ceilingAtPixel(map, patch, ctx, [area(0, 0, 3, 3, OPEN_SKY)], 24, 24)).toMatchObject({ source: 'open' });
  });
});

describe('ceilings in the Shapes tool', () => {
  const s = () => useMapStore.getState();
  const v = () => useViewStore.getState();
  let clock = 0;
  const click = (x: number, y: number) => {
    clock += 1000; // far apart in time: not a double-click
    const now = Date.now;
    Date.now = () => clock;
    shapeTool.onPress(0, 0, s(), { x, y });
    shapeTool.onRelease(s());
    Date.now = now;
  };
  const drag = (from: [number, number], to: [number, number]) => {
    shapeTool.onPress(0, 0, s(), { x: from[0], y: from[1] });
    shapeTool.onDrag(0, 0, s(), { x: to[0], y: to[1] });
    shapeTool.onRelease(s());
  };
  const box = [{ x: 10, y: 10 }, { x: 100, y: 10 }, { x: 100, y: 100 }, { x: 10, y: 100 }];
  const ceilings = () => readCeilings(s().mapData!);
  const object = (id: number) => readToolShapes(s().mapData!, false).find((c) => c.id === id)!.object;
  beforeEach(() => {
    const ground = { type: 'tilelayer' as const, id: 1, name: 'Ground', visible: true, opacity: 1, offsetx: 0, offsety: 0, width: 10, height: 10, data: Array<number>(100).fill(0) };
    s().loadMap(square(10, 10, { nextlayerid: 2, layers: [ground] }), 'm', 'ws'); // without heights: none are needed
    s().setZoom(1);
    v().setNewShapeType('ceiling');
    v().setNewCeilingHeadroomCm(180);
    v().setShapeMode('select');
    v().setDraftLine(null);
    v().selectShape(null);
  });

  it('are drawn as rectangles or polygons, on their own layer, with the panel\'s headroom', () => {
    v().setShapeMode('rectangle');
    drag([10, 10], [100, 60]);
    expect(ceilings()).toHaveLength(1);
    expect(ceilings()[0]).toMatchObject({ headroomCm: 180, points: [{ x: 10, y: 10 }, { x: 100, y: 10 }, { x: 100, y: 60 }, { x: 10, y: 60 }] });
    expect(v().selectedShapeId).toBe(ceilings()[0].id);
    expect(s().mapData!.layers.filter((l) => l.name === 'Ceilings')).toHaveLength(1);
    s().undo();
    expect(ceilings()).toHaveLength(0);

    v().setShapeMode('polygon');
    click(10, 10); click(100, 10); click(100, 100);
    click(12, 11); // on the first corner
    expect(ceilings()[0].points).toHaveLength(3);
    expect(s().mapData!.layers.some((l) => l.name === 'Shapes')).toBe(false);
  });

  it('are selected, moved, reshaped and deleted like other shapes', () => {
    const id = s().addCeiling(box, 300)!;
    click(50, 50); // anywhere inside
    expect(v().selectedShapeId).toBe(id);
    drag([50, 50], [60, 70]);
    expect(ceilings()[0]).toMatchObject({ headroomCm: 300, points: box.map((p) => ({ x: p.x + 10, y: p.y + 20 })) });
    drag([110, 120], [120, 130]); // a corner
    expect(ceilings()[0].points[2]).toEqual({ x: 120, y: 130 });
    v().selectShape(id, 0);
    expect(removeShapeCorner(s())).toBe(true);
    expect(ceilings()[0].points).toHaveLength(3);
    v().selectShape(id, 0);
    expect(removeShapeCorner(s())).toBe(false); // three corners: it stays whole
    v().selectShape(id, null);
    shapeKey('Delete', s());
    expect(ceilings()).toHaveLength(0);
  });

  it('take a new headroom, keeping other properties', () => {
    const id = s().addCeiling(box, 300)!;
    s().updateShape(id, { properties: [...object(id).properties!, { name: 'beams', type: 'string', value: 'oak' }] });
    s().updateShape(id, { headroomCm: 150, name: 'Treasury' });
    expect(ceilings()[0]).toMatchObject({ headroomCm: 150, name: 'Treasury' });
    expect(object(id).properties).toContainEqual({ name: 'beams', type: 'string', value: 'oak' });
    s().updateShape(id, { headroomCm: 0 }); // not a headroom
    expect(ceilings()[0].headroomCm).toBe(150);
  });

  it('a shape becomes one with its type, and back', () => {
    const id = s().addShape(box, { name: 'Nook', type: 'house' })!;
    s().updateShape(id, { type: ' Ceiling ' }); // however it's typed
    expect(ceilings()).toMatchObject([{ id, name: 'Nook', headroomCm: 200 }]);
    expect(readShapes(s().mapData!)).toHaveLength(0);
    s().updateShape(id, { type: 'house' });
    expect(ceilings()).toHaveLength(0);
    expect(object(id)).toMatchObject({ type: 'house' });
    expect(object(id).properties).toBeUndefined();
  });

  it('open ones are drawn, and changed to a ceiling and back, without a headroom of their own', () => {
    v().setNewShapeType('Ceiling (Open)');
    v().setShapeMode('rectangle');
    drag([10, 10], [100, 60]);
    const { id } = ceilings()[0];
    expect(ceilings()[0].headroomCm).toBe(OPEN_SKY);
    expect(object(id)).toMatchObject({ type: 'ceiling (open)' });
    expect(object(id).properties).toBeUndefined();
    expect(s().mapData!.layers.some((l) => l.name === 'Ceilings')).toBe(true);
    expect(readShapes(s().mapData!)).toHaveLength(0);
    s().updateShape(id, { type: 'ceiling' });
    expect(ceilings()[0].headroomCm).toBe(200);
    s().updateShape(id, { type: 'ceiling (open)' });
    expect(object(id).properties).toBeUndefined();
    expect(JSON.parse(JSON.stringify(object(id)))).toEqual(object(id)); // nothing a file can't hold
  });

  it('one without a headroom (from Tiled) has no effect, but can be selected and given one', () => {
    const id = s().addCeiling(box, 300)!;
    s().updateShape(id, { properties: [] });
    expect(ceilings()).toHaveLength(0);
    v().selectShape(null);
    click(50, 50);
    expect(v().selectedShapeId).toBe(id);
    s().updateShape(id, { headroomCm: 250 });
    expect(ceilings()[0].headroomCm).toBe(250);
  });

  it('one turned in Tiled covers what it shows', () => {
    const id = s().addCeiling([{ x: 50, y: 50 }, { x: 90, y: 50 }, { x: 90, y: 60 }, { x: 50, y: 60 }], 300)!;
    const m = s().mapData!;
    const turned = { ...m, layers: m.layers.map((l) => (l.type === 'objectgroup' ? { ...l, objects: l.objects.map((o) => (o.id === id ? { ...o, rotation: 90 } : o)) } : l)) } as TmjMap;
    const at = (x: number, y: number) => ceilingAt(turned, 0, NO_CEILING_CONTEXT, readCeilings(turned), null, x, y)?.headroomCm ?? null;
    expect([at(45, 80), at(80, 55)]).toEqual([300, null]);
  });

  it('the Height tool\'s Ceiling mode only has the map\'s own settings', () => {
    s().setHeights(createPatch(square(), 0));
    s().setHeightBrush({ mode: 'ceiling' });
    const before = s().mapData, heights = s().heights;
    heightTool.onPress(0, 0, s(), { x: 50, y: 50 });
    heightTool.onRelease(s());
    expect(s().mapData).toBe(before);
    expect(s().heights).toBe(heights);
    expect(v().draftLine).toBeNull();
  });

  it('the map\'s level height and slab are map properties, the height in place of an old headroom', () => {
    useMapStore.setState({ mapData: withProps(s().mapData!, 2.5) }); // from before level heights
    s().setMapLength('levelHeight', 320);
    s().setMapLength('slab', 0);
    expect(s().mapData!.properties).toEqual([{ name: 'levelHeight', type: 'float', value: 3.2 }, { name: 'slab', type: 'float', value: 0 }]);
    expect(slabCm(s().mapData!, 0.5)).toBe(0);
    s().setMapLength('levelHeight', null);
    expect(mapHeadroomCm(s().mapData!, NO_CEILING_CONTEXT)).toBeNull();
    expect(s().isDirty).toBe(true);
  });
});
