/** Shapes of the maps above and below, and the copies that refine them (#82). */
import { beforeEach, describe, expect, it } from 'vitest';
import { acrossMaps, isVersionOf, mapExtent, relatedMaps, refinesOf } from '../utils/crossScale';
import type { MapSource } from '../utils/crossScale';
import { SHAPES, ghostShapeAt, ghostShapes } from '../utils/crossScaleShapes';
import { drawGhostShapes } from '../canvas/ghostRenderer';
import { drawObjectNames, drawObjectShape } from '../canvas/tileRenderer';
import { copyGhostShape, shapeKey, shapeTool, whyNotCopied } from '../tools/shapeTool';
import { ghostShapesNow, shapesAcrossNow } from '../store/acrossMaps';
import { useCrossScaleStore } from '../store/crossScaleStore';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { surfaceKey } from '../store/worldSurfaceStore';
import { ghostObjectsAt } from '../utils/inspect';
import { polygonPoints, readShapes } from '../utils/shapes';
import { copyCentre, planCopy } from '../utils/planCopies';
import type { FloorPlan } from '../types/floorPlan';
import type { TmjObject } from '../types/tmj';
import type { WorldSet, WorldSetNode } from '../types/worldSet';

const box = (id: number, type: string, x0: number, y0: number, x1: number, y1: number, extra: Partial<TmjObject> = {}): TmjObject => ({
  id, name: `${type} ${id}`, type, x: x0, y: y0, width: 0, height: 0, visible: true,
  polygon: [{ x: 0, y: 0 }, { x: x1 - x0, y: 0 }, { x: x1 - x0, y: y1 - y0 }, { x: 0, y: y1 - y0 }], ...extra,
});
const refines = (key: string) => ({ properties: [{ name: 'refines', type: 'string' as const, value: key }] });
const grid = (mpu: number, objects: TmjObject[], layerVisible = true): MapSource => ({
  mpu,
  map: {
    orientation: 'orthogonal', width: 20, height: 20, tilewidth: 10, tileheight: 10, nextlayerid: 3, nextobjectid: 50, tilesets: [], metersPerUnit: mpu,
    layers: [{ type: 'objectgroup', id: 2, name: 'Buildings', visible: layerVisible, opacity: 1, offsetx: 0, offsety: 0, color: '#fff', objects }],
  },
});
const node = (mapName: string, parentMapName: string | null): WorldSetNode => ({ mapName, parentMapName, parentAnchor: parentMapName ? { col: 5, row: 5 } : null, z: 0 });
// The town covers land px 40..60, the ward town px 40..60: ten times the detail each time
const nodes = [node('land', null), node('town', 'land'), node('ward', 'town')];
const both = { above: true, below: true };

function open(name: string, sources: Record<string, MapSource>, plans: FloorPlan[] = []) {
  const related = relatedMaps(name, nodes, (n) => sources[n]);
  const map = sources[name].map, rect = mapExtent(map);
  const ghosts = ghostShapes(related, rect, 0, plans);
  const across = (shown = both) => acrossMaps({ name, map, related, rect, turn: 0 }, SHAPES, ghosts, { here: true, ...shown });
  return { map, related, rect, ghosts, across, keys: (shown = both) => across(shown).ghosts.map((g) => g.ghost.key) };
}

describe('shapes from other maps', () => {
  const sources = {
    land: grid(100, [box(1, 'field', 0, 0, 45, 45), box(2, 'field', 100, 100, 120, 120), box(3, 'barn', 50, 50, 51, 51, { visible: false })]),
    town: grid(10, []),
    ward: grid(1, [box(4, 'house', 0, 0, 100, 50)], false),
  };

  it('are placed on the open map; those elsewhere and those hidden by themselves are left out', () => {
    const { ghosts, rect } = open('town', sources);
    expect(ghosts.map((g) => g.key)).toEqual(['land#1', 'ward#4']);
    expect(ghosts[0].copies[0].bounds.x1).toBeCloseTo(50);
    expect(ghosts[0].clipTo).toEqual(rect);
    expect(ghosts[1].copies[0].bounds.x0).toBeCloseTo(40);
    expect(ghosts[1].copies[0].bounds.x1).toBeCloseTo(50);
    expect(ghosts[1].clipTo.x1).toBeCloseTo(61); // its own map's area
  });

  it('one from above that covers the whole open map is listed and inspected, but not drawn or clicked', () => {
    const { map, ghosts, across } = open('town', { ...sources, land: grid(100, [box(1, 'field', 0, 0, 200, 200), box(2, 'field', 0, 0, 59, 200)]), ward: grid(1, []) });
    expect(ghosts.map((g) => [g.key, g.covers])).toEqual([['land#1', true], ['land#2', false]]);
    expect(ghostShapeAt(across().ghosts, { x: 195, y: 100 })).toBeNull();
    expect(ghostShapeAt(across().ghosts, { x: 100, y: 100 })?.ghost.key).toBe('land#2');
    expect(ghostObjectsAt(map, 195, 100, 4, across().ghosts, []).map((o) => [o.from, o.id, o.kind])).toEqual([['land', 1, 'polygon']]);
  });

  it('one whose bounds reach the open map but no part of it does is left out', () => {
    const corner = { ...box(1, 'field', 30, 30, 50, 50), polygon: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 20 }] };
    const at = (extra: Partial<TmjObject>) => open('town', { ...sources, land: grid(100, [{ ...corner, ...extra }]), ward: grid(1, []) }).keys();
    expect(at({ x: 38, y: 38 })).toEqual(['land#1']);
    expect(at({ x: 29, y: 29 })).toEqual([]); // its slanted side passes the town's corner at 40, 40
  });

  it('follow the groups', () => {
    const { keys } = open('town', sources);
    expect(keys({ above: false, below: true })).toEqual(['ward#4']);
    expect(keys({ above: true, below: false })).toEqual(['land#1']);
  });
});

describe('a shape refined on a more detailed map', () => {
  // The town's house 10 straddles the ward's west edge (px 40); the ward's 20 refines it
  const sources = {
    land: grid(100, []),
    town: grid(10, [box(10, 'house', 38, 44, 44, 48), box(11, 'house', 10, 10, 20, 20)]),
    ward: grid(1, [box(20, 'house', -20, 40, 40, 80, refines('town#10'))]),
  };

  it("on the original's map: hidden inside the refining map's area, where the refined one shows", () => {
    const { across } = open('town', sources);
    const { ghosts, hidden } = across();
    expect(ghosts.map((g) => g.ghost.key)).toEqual(['ward#20']);
    expect([...hidden.keys()]).toEqual([10]);
    // Up to one of the ward's squares (1 px here) past its edge, where a copy is cut off
    expect(hidden.get(10)![0].x0).toBeCloseTo(39);
    expect(hidden.get(10)![0].x1).toBeCloseTo(61);
    expect(ghosts[0].ghost.clipTo).toEqual(hidden.get(10)![0]);
  });

  it("with that map's shapes hidden, the original shows itself", () => {
    const { ghosts, hidden } = open('town', sources).across({ above: true, below: false });
    expect(ghosts).toEqual([]);
    expect(hidden.size).toBe(0);
  });

  it('on the refining map: its own shows, not the original', () => {
    expect(open('ward', sources).keys()).toEqual([]);
  });

  it('on a map further up: each version shows on its side of the line where a copy is cut off', () => {
    const { ghosts, hidden } = open('land', sources).across();
    expect(hidden.size).toBe(0);
    const town10 = ghosts.find((g) => g.ghost.key === 'town#10')!;
    expect(town10.exclude[0].x0).toBeCloseTo(43.9); // town px 39
    expect(ghosts.find((g) => g.ghost.key === 'ward#20')!.ghost.clipTo.x0).toBeCloseTo(43.9);
    expect(ghosts.find((g) => g.ghost.key === 'town#11')!.exclude).toEqual([]);
  });

  it('two maps side by side: past its edge, each version gives way to the other map\'s', () => {
    const s = { ...sources, park: grid(1, [box(30, 'house', -20, 40, 40, 80, refines('town#10')), box(31, 'house', -20, 0, 40, 20)]) };
    const map = s.town.map, rect = mapExtent(map);
    // The park's anchor column; the ward covers town px 40..60 both ways
    const excluded = (col: number, key: string) => {
      const related = relatedMaps('town', [...nodes, { ...node('park', 'town'), parentAnchor: { col, row: 5 } }], (n) => s[n as keyof typeof s]);
      const { ghosts } = acrossMaps({ name: 'town', map, related, rect, turn: 0 }, SHAPES, ghostShapes(related, rect), { here: true, ...both });
      return ghosts.find((g) => g.ghost.key === key)!.exclude.map((r) => [r.x0, r.x1, r.y0, r.y1].map(Math.round));
    };
    expect(excluded(7, 'ward#20')).toEqual([[60, 80, 40, 60]]);
    expect(excluded(7, 'park#30')).toEqual([[40, 60, 40, 60]]);
    expect(excluded(7, 'park#31')).toEqual([]); // not a version of anything
    // Where the maps overlap (50..60), both show
    expect(excluded(6, 'ward#20')).toEqual([[60, 70, 40, 60]]);
    expect(excluded(6, 'park#30')).toEqual([[40, 50, 40, 60]]);
  });

  it('a copy hidden by itself replaces nothing', () => {
    const s = { ...sources, ward: grid(1, [box(20, 'house', -20, 40, 40, 80, { ...refines('town#10'), visible: false })]) };
    expect(open('town', s).across().hidden.size).toBe(0);
  });

  it('a version of a version is one too', () => {
    const s = {
      land: grid(100, [box(1, 'field', 42, 42, 58, 58), box(2, 'field', 0, 0, 10, 10)]),
      town: grid(10, [box(10, 'field', 20, 20, 180, 180, refines('land#1'))]),
      ward: grid(1, [box(20, 'field', 0, 0, 200, 200, refines('town#10')), box(21, 'house', 5, 5, 50, 50)]),
    };
    const { keys, ghosts } = open('land', s);
    expect([...keys()].sort()).toEqual(['town#10', 'ward#20', 'ward#21']);
    expect(['town#10', 'ward#20', 'ward#21'].map((k) => isVersionOf(k, 'land#1', ghosts))).toEqual([true, true, false]);
    expect(isVersionOf('ward#20', 'land#2', ghosts)).toBe(false);
  });
});

describe('drawing', () => {
  function recorder() {
    const calls: string[] = [];
    const ctx = new Proxy({ canvas: { width: 500, height: 500 }, measureText: () => ({ width: 5 }) } as Record<string, unknown>, {
      get: (t, k: string) => t[k] ?? ((...a: unknown[]) => { calls.push(k === 'clip' || k === 'fillText' ? `${k}:${a[0] ?? ''}` : k); }),
      set: (t, k: string, v) => { t[k] = v; return true; },
    });
    return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, count: (k: string) => calls.filter((c) => c.startsWith(k)).length };
  }
  const sources = { land: grid(100, []), town: grid(10, []), ward: grid(1, [box(1, 'house', 0, 0, 100, 100), box(2, 'shed', 150, 150, 152, 152)]) };

  it('leaves out specks and what is out of view', () => {
    const { across } = open('town', sources);
    const at = (zoom: number, pan = { x: 0, y: 0 }) => { const r = recorder(); drawGhostShapes(r.ctx, across().ghosts, { zoom, pan }); return r.count('stroke') - r.count('strokeText'); };
    expect(at(1)).toBe(1);   // the shed is 0.2 px
    expect(at(8)).toBe(1);   // still under 3 px
    expect(at(20)).toBe(0);  // both beyond the canvas
    expect(at(20, { x: -800, y: -800 })).toBe(2);
    expect(at(0.2)).toBe(0);
  });

  it("the side where a copy was cut off isn't drawn", () => {
    const lines = (x0: number) => {
      const { across } = open('town', { ...sources, ward: grid(1, [box(1, 'house', x0, 20, 100, 100)]) });
      const r = recorder();
      drawGhostShapes(r.ctx, across().ghosts, { zoom: 1, pan: { x: 0, y: 0 } });
      return r.calls.slice(r.calls.lastIndexOf('beginPath'), r.calls.lastIndexOf('stroke')).filter((c) => /To$|closePath/.test(c));
    };
    expect(lines(0)).toEqual(['moveTo', 'lineTo', 'lineTo', 'lineTo', 'closePath']);
    expect(lines(-10)).toEqual(['moveTo', 'lineTo', 'lineTo', 'lineTo']); // cut off one square past the edge
  });

  it("an own shape's outline and name are kept out of the hidden area", () => {
    const o = box(1, 'house', 0, 0, 100, 100), area = { x0: 0, y0: 0, x1: 60, y1: 100 };
    const r = recorder();
    drawObjectShape(r.ctx, o, 4, 1, [area]);
    expect(r.calls).toContain('clip:evenodd');
    drawObjectNames(r.ctx, [o], 1, undefined, new Map([[1, [area]]]));
    expect(r.count('fillText')).toBe(0);
    drawObjectNames(r.ctx, [o], 1, undefined, new Map([[1, [{ ...area, x1: 40 }]]]));
    expect(r.count('fillText')).toBe(1);
  });
});

describe('copying a shape to the open map', () => {
  const plan: FloorPlan = { name: 'House A', type: 'house', outline: [{ outer: [[-5, -5], [15, -5], [15, 5], [-5, 5]], holes: [] }] } as unknown as FloorPlan;
  function load(sources: Record<string, MapSource>, name = 'ward') {
    const { map, related, rect } = open(name, sources);
    useMapStore.setState({ mapData: map, mapName: name, mapWorldSet: 'ws', activeLayerIndex: 0, past: [], future: [], selectedTool: 'shapes', zoom: 1 });
    useWorldSetStore.setState({ activeWorldSetName: 'ws', activeWorldSet: { name: 'ws', nodes } as unknown as WorldSet, floorPlans: [plan] });
    useCrossScaleStore.getState().setRelated(surfaceKey('ws', name), related, rect);
  }
  const store = () => useMapStore.getState();
  const click = (x: number, y: number) => { shapeTool.onPress(0, 0, store(), { x, y }); shapeTool.onRelease!(store()); };
  beforeEach(() => {
    const v = useViewStore.getState();
    v.selectShape(null); v.setShapeMode('select'); v.setShowAbove(true); v.setShowShapesAbove(true);
  });

  it('a click selects the faded shape; Copy to this map links the copy, in one undo step', () => {
    load({ land: grid(100, []), town: grid(10, [box(10, 'house', 38, 44, 48, 48, { properties: [{ name: 'stories', type: 'int', value: 2 }] })]), ward: grid(1, []) });
    expect(shapeTool.picks!(store(), { x: 20, y: 60 })).toBe(true);
    click(20, 60);
    expect(useViewStore.getState().selectedGhost).toBe('town#10');
    const id = copyGhostShape(store(), ghostShapesNow()[0])!;
    const [copy] = readShapes(store().mapData!);
    expect(copy.id).toBe(id);
    expect([copy.name, copy.type]).toEqual(['house 10', 'house']);
    expect(Math.min(...copy.points.map((p) => p.x))).toBeCloseTo(-10); // to one cell past the edge
    expect(copy.object.properties?.map((p) => p.name)).toEqual(['stories', 'refines']);
    expect(refinesOf(copy.object)).toEqual({ map: 'town', id: 10 });
    expect([useViewStore.getState().selectedShapeId, useViewStore.getState().selectedGhost]).toEqual([id, null]);
    store().undo();
    expect(readShapes(store().mapData!)).toEqual([]);
  });

  it('copies what is on the map and a cell past its edge: whole if no more sticks out, a piece for each part', () => {
    const copied = (shape: TmjObject) => {
      load({ land: grid(100, []), town: grid(10, [shape]), ward: grid(1, []) });
      copyGhostShape(store(), ghostShapesNow()[0]);
      const shapes = readShapes(store().mapData!);
      expect(store().past).toHaveLength(1); // one undo step
      expect(shapes.every((s) => refinesOf(s.object)?.id === 10)).toBe(true);
      return shapes.map((s) => [Math.min, Math.max].flatMap((f) => [f(...s.points.map((p) => p.x)), f(...s.points.map((p) => p.y))]).map(Math.round));
    };
    // The ward is town px 40..60, 0..200 of its own
    expect(copied(box(10, 'house', 39.5, 44, 48, 48))).toEqual([[-5, 40, 80, 80]]);
    expect(copied(box(10, 'field', 0, 0, 200, 200))).toEqual([[-10, -10, 210, 210]]);
    // Two arms on the ward, joined to its west; and an arm that only comes near it
    const arms = (x: number) => ({ ...box(10, 'wall', 0, 0, 1, 1), polygon: [[0, 42], [x, 42], [x, 45], [20, 45], [20, 50], [50, 50], [50, 53], [0, 53]].map(([px, py]) => ({ x: px, y: py })) });
    expect(copied(arms(50))).toEqual([[-10, 20, 100, 50], [-10, 100, 100, 130]]);
    expect(copied(arms(39.5))).toEqual([[-10, 100, 100, 130]]);
  });

  it('in a world that wraps, both sides of a shape are copied, and a floor plan copy on both', () => {
    // The town is nearly as wide as the land it's on: 18 of its 20 cells
    const wide = [node('land', null), { ...node('town', 'land'), parentAnchor: { col: 9, row: 9 } }];
    const spans = (shape: TmjObject, plans: FloorPlan[] = []) => {
      const sources: Record<string, MapSource> = { land: grid(100, [shape]), town: grid(90, []) };
      sources.land.map.properties = [{ name: 'wrapX', type: 'bool', value: true }];
      load({ ...sources, ward: grid(1, []) }, 'town');
      useWorldSetStore.setState({ floorPlans: plans });
      const map = sources.town.map, related = relatedMaps('town', wide, (n) => sources[n]);
      useCrossScaleStore.getState().setRelated(surfaceKey('ws', 'town'), related, mapExtent(map));
      copyGhostShape(store(), ghostShapesNow()[0]);
      expect(store().past).toHaveLength(1);
      return readShapes(store().mapData!).map((s) => [Math.min(...s.points.map((p) => p.x)), Math.max(...s.points.map((p) => p.x))].map(Math.round)).sort((p, q) => p[0] - q[0]);
    };
    const [west, east] = spans(box(10, 'sea', 170, 50, 230, 80));
    expect([west[0], east[1]]).toEqual([-10, 210]);
    expect(west[1]).toBeLessThan(east[0]);
    // 600 m long, over the seam: whole on both sides, a turn (200 land px) apart
    const long = { ...plan, outline: [{ outer: [[-300, -50], [300, -50], [300, 50], [-300, 50]], holes: [] }] } as unknown as FloorPlan;
    const inn = { id: 10, name: 'Inn', type: 'house', x: 0, y: 0, width: 0, height: 0, visible: true, ...planCopy(long, 0.1, { x: 197, y: 60 }, { plan: 'House A', mirror: false, rotation: 0 })! };
    const both = spans(inn, [long]);
    expect(both).toHaveLength(2);
    for (const [x0, x1] of both) expect(Math.abs(x1 - x0 - 60 / 0.9)).toBeLessThan(2);
    expect(Math.abs(both[1][0] - both[0][0] - 200 / 0.9)).toBeLessThan(2);
  });

  it('a copy of a floor plan stays one, in the same place', () => {
    const town = grid(10, [{ id: 10, name: 'Mill', type: 'house', x: 0, y: 0, width: 0, height: 0, visible: true, ...planCopy(plan, 1, { x: 50, y: 50 }, { plan: 'House A', mirror: true, rotation: 90 })! }]);
    load({ land: grid(100, []), town, ward: grid(1, []) });
    const [ghost] = ghostShapesNow();
    expect(whyNotCopied(store(), ghost)).toBeNull();
    copyGhostShape(store(), ghost);
    const [copy] = readShapes(store().mapData!);
    expect(copy.name).toBe('Mill');
    expect(copy.object.rotation).toBe(90);
    expect(copyCentre(copy.object).x).toBeCloseTo(100);
    expect(copy.object.properties!.map((p) => p.name)).toEqual(['floorplan', 'mirror', 'refines']);
    // Turned a quarter, it's 10 m wide: at this map's ten pixels per meter
    const xs = polygonPoints(copy.object).map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(100);
    useWorldSetStore.setState({ floorPlans: [] });
    expect(whyNotCopied(store(), ghost)).toMatch(/isn't in the library/);
  });

  it("a click means this map's shape when both are about the same size, the other map's when it's much smaller", () => {
    load({ land: grid(100, []), town: grid(10, [box(10, 'house', 44, 44, 48, 48)]), ward: grid(1, [box(20, 'house', 38, 38, 82, 82)]) });
    click(60, 60);
    expect(useViewStore.getState().selectedShapeId).toBe(20);
    useViewStore.getState().selectShape(null);
    load({ land: grid(100, []), town: grid(10, [box(10, 'house', 44, 44, 48, 48)]), ward: grid(1, [box(20, 'field', 0, 0, 200, 200)]) });
    click(60, 60);
    expect([useViewStore.getState().selectedShapeId, useViewStore.getState().selectedGhost]).toEqual([null, 'town#10']);
    expect(shapeKey('Escape', store())).toBe(true);
    expect(useViewStore.getState().selectedGhost).toBeNull();
  });

  it("in the Shapes tool, the open map's shape shows whole along with its refined version, and a click means the open map's", () => {
    // The ward's version is a small part of the town's field
    load({ land: grid(100, []), town: grid(10, [box(10, 'field', 0, 0, 55, 100)]), ward: grid(1, [box(20, 'field', 0, 50, 100, 100, refines('town#10'))]) }, 'town');
    expect(shapesAcrossNow().ghosts.map((g) => g.ghost.key)).toEqual(['ward#20']);
    expect(shapesAcrossNow().hidden.size).toBe(0);
    click(45, 48);
    expect([useViewStore.getState().selectedShapeId, useViewStore.getState().selectedGhost]).toEqual([10, null]);
    useMapStore.setState({ selectedTool: 'inspect' });
    expect(shapesAcrossNow().ghosts).toHaveLength(1);
    expect([...shapesAcrossNow().hidden.keys()]).toEqual([10]);
  });

  it("hidden shapes aren't clicked", () => {
    load({ land: grid(100, []), town: grid(10, [box(10, 'house', 44, 44, 48, 48)]), ward: grid(1, []) });
    useViewStore.getState().setShowShapesAbove(false);
    expect(shapeTool.picks!(store(), { x: 60, y: 60 })).toBe(false);
  });

  it('a courtyard is not part of the building', () => {
    const { across } = open('ward', { land: grid(100, []), town: grid(10, [box(10, 'house', 42, 42, 58, 58)]), ward: grid(1, []) });
    const [g] = across().ghosts;
    const ring = [{ x: 90, y: 90 }, { x: 110, y: 90 }, { x: 110, y: 110 }, { x: 90, y: 110 }];
    const holed = { ...g, ghost: { ...g.ghost, copies: [{ ...g.ghost.copies[0], paths: [g.ghost.copies[0].paths[0], ring] }] } };
    expect(ghostShapeAt([holed], { x: 100, y: 100 })).toBeNull();
    expect(ghostShapeAt([holed], { x: 40, y: 40 })?.ghost.key).toBe('town#10');
  });
});
