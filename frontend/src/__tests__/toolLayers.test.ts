import { describe, it, expect, beforeEach } from 'vitest';
import { layerForTool, layerSuitsTool } from '../utils/toolLayers';
import { useMapStore } from '../store/mapStore';
import type { TmjLayer, TmjMap, TmjObject } from '../types/tmj';

const tiles = (id: number, name: string, visible = true): TmjLayer => ({
  type: 'tilelayer', id, name, visible, opacity: 1, offsetx: 0, offsety: 0, width: 4, height: 4, data: new Array(16).fill(0),
});
const objects = (id: number, name: string, objs: Partial<TmjObject>[] = []): TmjLayer => ({
  type: 'objectgroup', id, name, visible: true, opacity: 1, offsetx: 0, offsety: 0, color: '#fff',
  objects: objs.map((o, i) => ({ id: id * 100 + i, name: '', type: '', x: 0, y: 0, width: 0, height: 0, visible: true, ...o })),
});
const line = { polyline: [{ x: 0, y: 0 }, { x: 10, y: 0 }], type: 'river' };
const shape = { polygon: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], type: 'house' };
const map = (layers: TmjLayer[]): TmjMap => ({
  orientation: 'orthogonal', width: 4, height: 4, tilewidth: 16, tileheight: 16, nextlayerid: 20, nextobjectid: 5000, tilesets: [], layers,
});
//            0 Ground   1 Detail   2 Buildings (shapes)        3 Roads and rivers   4 Places   5 Regions
const town = map([tiles(1, 'Ground'), tiles(2, 'Detail'), objects(3, 'Buildings', [shape]), objects(4, 'Roads and rivers'), objects(5, 'Places'), objects(6, 'Regions')]);

describe('the layer a tool picks', () => {
  it('keeps the active layer when it suits the tool', () => {
    expect(layerForTool(town, 'terrain', 1)).toBeNull(); // Detail: a tile layer
    expect(layerForTool(town, 'point', 2)).toBeNull(); // any object layer of the user's
    expect(layerForTool(town, 'shapes', 2)).toBeNull();
  });

  it("otherwise picks the tool's own layer, or one by name", () => {
    expect(layerForTool(town, 'terrain', 4)).toBe(0); // Ground
    expect(layerForTool(town, 'point', 0)).toBe(4); // Places
    expect(layerForTool(town, 'point', 5)).toBe(4); // Regions is the Regions tool's
    expect(layerForTool(town, 'roads', 4)).toBe(3);
    expect(layerForTool(town, 'regions', 0)).toBe(5);
    expect(layerForTool(town, 'shapes', 0)).toBe(2); // Buildings holds shapes
  });

  it('prefers the layer last used with the tool', () => {
    expect(layerForTool(town, 'terrain', 4, 2)).toBe(1); // Detail, by ID
    expect(layerForTool(town, 'terrain', 4, 3)).toBe(0); // remembered layer no longer suits: Ground
  });

  it('falls back to the bottom tile layer, or the top shown object layer; else leaves it', () => {
    const plain = map([tiles(1, 'Base'), tiles(2, 'Top'), objects(3, 'Notes'), objects(4, 'Hidden')]);
    (plain.layers[3] as { visible: boolean }).visible = false;
    expect(layerForTool(plain, 'terrain', 2)).toBe(0);
    expect(layerForTool(plain, 'point', 0)).toBe(2);
    expect(layerForTool(plain, 'regions', 0)).toBeNull(); // made when the first region is drawn
    expect(layerForTool(plain, 'water', 0)).toBeNull();
    expect(layerForTool(map([tiles(1, 'Ground')]), 'point', 0)).toBeNull(); // the panel says to add one
  });

  it("Inspect and Height don't use the active layer", () => {
    expect(layerSuitsTool('inspect', town.layers[0])).toBeNull();
    expect(layerForTool(town, 'height', 4)).toBeNull();
  });

  it('roads suit layers holding lines', () => {
    const roads = map([tiles(1, 'Ground'), objects(2, 'Highways', [line]), objects(3, 'Places')]);
    expect(layerForTool(roads, 'roads', 2)).toBe(1);
    expect(layerForTool(roads, 'roads', 1)).toBeNull();
  });
});

describe('picking a tool', () => {
  const s = () => useMapStore.getState();
  beforeEach(() => { s().loadMap(structuredClone(town), 'town', 'ws'); s().setTool('terrain'); s().setActiveLayer(1); });

  it('moves to a fitting layer and comes back to the one last used', () => {
    s().setTool('point');
    expect(s().activeLayerIndex).toBe(4);
    s().setTool('terrain');
    expect(s().activeLayerIndex).toBe(1); // Detail, where Terrain was last used
    s().setTool('inspect');
    expect(s().activeLayerIndex).toBe(1);
  });

  it("opening a map selects a layer for the tool in use, or the one it was last on in that map", () => {
    const local = map([tiles(1, 'Ground'), objects(2, 'Regions'), objects(3, 'Notes')]);
    s().setTool('regions');
    expect(s().activeLayerIndex).toBe(5);
    s().loadMap(structuredClone(local), 'local', 'ws');
    expect(s().activeLayerIndex).toBe(1); // its Regions layer, not Ground
    s().setTool('point');
    expect(s().activeLayerIndex).toBe(2);
    s().loadMap(structuredClone(town), 'town', 'ws');
    expect(s().activeLayerIndex).toBe(4); // Places
    s().setActiveLayer(2); // Buildings, by hand
    s().loadMap(structuredClone(local), 'local', 'ws');
    s().loadMap(structuredClone(town), 'town', 'ws');
    expect(s().activeLayerIndex).toBe(2); // back where Points was in this map
    s().setTool('inspect');
    s().loadMap(structuredClone(local), 'local', 'ws');
    expect(s().activeLayerIndex).toBe(0); // Inspect uses no layer: the first, as before
  });
});
