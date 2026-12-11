import { describe, it, expect, beforeEach } from 'vitest';
import {
  inRegion, isRegion, labelPoint, newRegionName, readRegions, regionHue, regionKey, regionsAt, regionsHolding, shapeArea, REGION_TYPE,
} from '../utils/regions';
import { mapFrame } from '../utils/worldCoords';
import { withWrap, wrapsX } from '../utils/worldWrap';
import type { WorldMapSource } from '../utils/worldCoords';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { regionTool, regionKey as regionToolKey, removeRegionCorner } from '../tools/regionTool';
import { cornerRemovable } from '../utils/lines';
import type { TmjMap, TmjObject } from '../types/tmj';
import type { WorldSetNode } from '../types/worldSet';

const square = (w = 10, h = 10, extra: Partial<TmjMap> = {}): TmjMap => ({
  orientation: 'orthogonal', width: w, height: h, tilewidth: 16, tileheight: 16,
  nextlayerid: 2, nextobjectid: 100, tilesets: [], layers: [], ...extra,
});

let _id = 1;
/** A region object: a rectangle from (x0, y0) to (x1, y1), map pixels. */
const rect = (name: string, x0: number, y0: number, x1: number, y1: number, type = REGION_TYPE): TmjObject => ({
  id: _id++, name, type, x: x0, y: y0, width: 0, height: 0, visible: true,
  polygon: [{ x: 0, y: 0 }, { x: x1 - x0, y: 0 }, { x: x1 - x0, y: y1 - y0 }, { x: 0, y: y1 - y0 }],
});
const withObjects = (map: TmjMap, objects: TmjObject[]): TmjMap => ({
  ...map,
  layers: [{ type: 'objectgroup', id: 1, name: 'Regions', visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#3fa07a', objects }],
});

describe('regions on a map', () => {
  const map = withObjects(square(), [
    rect('Continent', 0, 0, 160, 160),
    rect('Kingdom of Andra', 16, 16, 120, 120),
    rect('The Bowl', 32, 32, 64, 64),
    rect('', 100, 100, 110, 110),
    { ...rect('Not a region', 0, 0, 160, 160, 'zone') },
  ]);

  it('reads polygons of type "region" (in any case), from every object layer', () => {
    expect(readRegions(map).map((r) => r.name)).toEqual(['Continent', 'Kingdom of Andra', 'The Bowl', '']);
    expect(isRegion(rect('x', 0, 0, 10, 10, 'Region'))).toBe(true);
    expect(isRegion({ ...rect('x', 0, 0, 10, 10), polygon: [{ x: 0, y: 0 }, { x: 5, y: 0 }] })).toBe(false);
  });

  it('a spot is in every named region holding it, innermost first', () => {
    const at = (x: number, y: number) => regionsHolding(map, readRegions(map), x, y).map((r) => r.name);
    expect(at(40, 40)).toEqual(['The Bowl', 'Kingdom of Andra', 'Continent']);
    expect(at(100, 40)).toEqual(['Kingdom of Andra', 'Continent']);
    expect(at(105, 105)).toEqual(['Kingdom of Andra', 'Continent']); // the unnamed shape doesn't count
    expect(at(150, 150)).toEqual(['Continent']);
    expect(at(170, 40)).toEqual([]);
  });

  it('on a map that wraps east-west, a region by one edge holds spots by the other', () => {
    const wrapped = withObjects(square(10, 10, { properties: withWrap([], true) }), [
      rect('Strait', 150, 0, 170, 40),
    ]);
    expect(wrapsX(wrapped)).toBe(true);
    expect(regionsHolding(wrapped, readRegions(wrapped), 5, 20).map((r) => r.name)).toEqual(['Strait']);
  });

  it('names match without regard to case', () => {
    expect(regionKey('  The Bowl ')).toBe('the bowl');
    expect(inRegion(['Kingdom of Andra', 'The Bowl'], 'the BOWL')).toBe(true);
    expect(inRegion(['Kingdom of Andra'], 'Bowl')).toBe(false);
    expect(regionHue('The Bowl')).toBe(regionHue('THE BOWL'));
  });

  it('new regions get the first free name', () => {
    expect(newRegionName(square())).toBe('Region 1');
    expect(newRegionName(withObjects(square(), [rect('region 1', 0, 0, 10, 10), rect('Region 3', 0, 0, 10, 10)]))).toBe('Region 2');
  });

  it('area and label point', () => {
    const pts = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }];
    expect(shapeArea(pts)).toBe(800);
    expect(labelPoint(pts)).toEqual({ x: 20, y: 10 });
    expect(labelPoint([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }])).toEqual({ x: 10, y: 0 });
  });
});

describe('regions inherited from the maps above', () => {
  // A 10 km world (1 km cells), a 1 km valley (100 m cells) on its cell (5, 5), and a
  // village (10 m cells) in the valley's middle
  const world = withObjects(square(), [
    rect('Continent', 0, 0, 160, 160),
    rect('The Bowl', 64, 64, 112, 112), // world cells 4..7
    rect('Far Isles', 0, 0, 16, 16),
  ]);
  const valley = withObjects(square(), [
    rect('the bowl', 0, 0, 160, 160), // the same region, drawn again
    rect('Green Vale', 0, 0, 80, 160), // the west half
  ]);
  const village = square();
  const maps: Record<string, WorldMapSource> = {
    world: { map: world, mpu: 1000 },
    valley: { map: valley, mpu: 100 },
    village: { map: village, mpu: 10 },
  };
  const nodes: WorldSetNode[] = [
    { mapName: 'world', parentMapName: null, parentAnchor: null, z: 0 },
    { mapName: 'valley', parentMapName: 'world', parentAnchor: { col: 5, row: 5 }, z: 0 },
    { mapName: 'village', parentMapName: 'valley', parentAnchor: { col: 2, row: 5 }, z: 0 },
  ];
  const source = (name: string) => ({ name, map: maps[name].map, frame: mapFrame(name, nodes, (n) => maps[n]) });

  it('a spot on a child map reports its own regions, then those above it, without repeating a name', () => {
    const hits = regionsAt(source('valley'), [source('world')], 40, 80);
    expect(hits.map((h) => [h.name, h.mapName, h.inherited])).toEqual([
      ['Green Vale', 'valley', false],
      ['the bowl', 'valley', false],
      ['Continent', 'world', true],
    ]);
    expect(regionsAt(source('valley'), [source('world')], 120, 80).map((h) => h.name)).toEqual(['the bowl', 'Continent']);
  });

  it('labels are looked up through every level, not copied down', () => {
    const hits = regionsAt(source('village'), [source('valley'), source('world')], 80, 80);
    expect(hits.map((h) => [h.name, h.mapName])).toEqual([
      ['Green Vale', 'valley'],
      ['the bowl', 'valley'],
      ['Continent', 'world'],
    ]);
    // Only the maps above
    expect(regionsAt(source('village'), [source('valley')], 80, 80, false).map((h) => h.name)).toEqual(['Green Vale', 'the bowl']);
  });

  it('an unplaced map has only its own regions', () => {
    expect(regionsAt({ name: 'valley', map: valley, frame: null }, [source('world')], 40, 80).map((h) => h.name))
      .toEqual(['Green Vale', 'the bowl']);
  });
});

describe('the Regions tool', () => {
  const s = () => useMapStore.getState();
  const v = () => useViewStore.getState();
  let clock = 0;
  const click = (x: number, y: number) => {
    clock += 1000; // far apart in time: not a double-click
    const now = Date.now;
    Date.now = () => clock;
    regionTool.onPress(0, 0, s(), { x, y });
    regionTool.onRelease(s());
    Date.now = now;
  };
  beforeEach(() => {
    s().loadMap(square(), 'm', 'ws');
    s().setZoom(1);
    v().setDraftLine(null);
    v().selectRegion(null);
  });

  it('draws a named region on the Regions layer (one undo step) and selects it', () => {
    click(10, 10); click(100, 10); click(100, 100);
    click(12, 11); // on the first corner
    const [region] = readRegions(s().mapData!);
    expect(region).toMatchObject({ name: 'Region 1' });
    expect(region.points).toHaveLength(3);
    expect(v().selectedRegionId).toBe(region.id);
    expect(s().mapData!.layers.find((l) => l.name === 'Regions')).toBeTruthy();
    expect(s().isDirty).toBe(true);
    s().undo();
    expect(readRegions(s().mapData!)).toHaveLength(0);
  });

  it('a click inside a region starts one within it; its outline selects it', () => {
    const id = s().addRegion([{ x: 0, y: 0 }, { x: 160, y: 0 }, { x: 160, y: 160 }, { x: 0, y: 160 }], 'Kingdom')!;
    click(80, 80);
    expect(v().draftLine).toHaveLength(1);
    click(120, 80); click(120, 120);
    regionToolKey('Enter', s());
    expect(readRegions(s().mapData!).map((r) => r.name)).toEqual(['Kingdom', 'Region 1']);
    v().selectRegion(null);
    click(80, 2);
    expect(v().selectedRegionId).toBe(id);
  });

  it('rename, move a corner, delete a corner, then the region', () => {
    const id = s().addRegion([{ x: 10, y: 10 }, { x: 100, y: 10 }, { x: 100, y: 100 }, { x: 10, y: 100 }], 'Bowl')!;
    s().updateRegion(id, { name: '  The Bowl ' });
    s().updateRegion(id, { name: '   ' }); // a region keeps a name
    expect(readRegions(s().mapData!)[0].name).toBe('The Bowl');
    v().selectRegion(id);
    regionTool.onPress(0, 0, s(), { x: 100, y: 100 });
    regionTool.onDrag(0, 0, s(), { x: 120, y: 120 });
    regionTool.onRelease(s());
    expect(readRegions(s().mapData!)[0].points[2]).toEqual({ x: 120, y: 120 });
    v().selectRegion(id, 0);
    regionToolKey('Delete', s());
    expect(readRegions(s().mapData!)[0].points).toHaveLength(3);
    regionToolKey('Delete', s()); // no corner selected: the whole region
    expect(readRegions(s().mapData!)).toHaveLength(0);
  });

  it('Delete corner: only with a corner selected and more than three corners', () => {
    const square4 = [{ x: 10, y: 10 }, { x: 100, y: 10 }, { x: 100, y: 100 }, { x: 10, y: 100 }];
    expect(cornerRemovable(square4, null, 3)).toBe(false);
    expect(cornerRemovable(square4, 1, 3)).toBe(true);
    expect(cornerRemovable(square4, 4, 3)).toBe(false);
    expect(cornerRemovable(square4.slice(0, 3), 1, 3)).toBe(false);

    const id = s().addRegion(square4, 'Bowl')!;
    v().selectRegion(id);
    expect(removeRegionCorner(s())).toBe(false); // no corner selected: nothing happens
    expect(readRegions(s().mapData!)[0].points).toHaveLength(4);
    v().selectRegion(id, 1);
    expect(removeRegionCorner(s())).toBe(true);
    expect(readRegions(s().mapData!)[0].points).toEqual([{ x: 10, y: 10 }, { x: 100, y: 100 }, { x: 10, y: 100 }]);
    expect(v().selectedRegionId).toBe(id);
    expect(v().selectedPoint).toBeNull();
    v().selectRegion(id, 0);
    expect(removeRegionCorner(s())).toBe(false); // three corners left: the region stays whole
    expect(readRegions(s().mapData!)[0].points).toHaveLength(3);
    s().undo();
    expect(readRegions(s().mapData!)[0].points).toHaveLength(4);
  });
});
