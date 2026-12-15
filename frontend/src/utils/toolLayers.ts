/**
 * The layer a tool works on when it's picked (toolbar or keys): Terrain paints a tile layer,
 * Points places on an object layer, Roads, Regions, Water and Shapes have layers of their own.
 * If the active layer already suits the tool it stays; else the layer last used with the tool
 * on this map, else a default by name or content. Inspect and Height don't use the active
 * layer, so they leave it.
 */
import { isObjectLayer, isTileLayer } from '../types/tmj';
import type { TmjLayer, TmjMap } from '../types/tmj';
import type { ToolName } from '../store/mapStore';
import { LINE_LAYER, isLine } from './lines';
import { SHAPE_LAYER, isFreeShape } from './shapes';
import { REGION_LAYER } from './regions';
import { WATER_LAYER } from './water';
import { SPOT_LAYER } from './spotHeights';
import { CONTOUR_LAYER } from './contours';
import { CEILING_LAYER } from './ceilings';
import { WORLD_ORIGIN_LAYER } from './worldCoords';

/** Layers the editor keeps for one kind of object: not a home for points. */
const _OWN_LAYERS = new Set([LINE_LAYER, REGION_LAYER, WATER_LAYER, SPOT_LAYER, CONTOUR_LAYER, CEILING_LAYER, WORLD_ORIGIN_LAYER]);
const _named = (l: TmjLayer, name: string) => l.name.trim().toLowerCase() === name.toLowerCase();

/** Whether a tool can sensibly work on a layer, so picking the tool keeps it. Null: the tool doesn't use the active layer. */
export function layerSuitsTool(tool: ToolName, layer: TmjLayer): boolean | null {
  switch (tool) {
    case 'terrain': return isTileLayer(layer);
    case 'point': return isObjectLayer(layer) && ![..._OWN_LAYERS].some((n) => _named(layer, n));
    case 'roads': return isObjectLayer(layer) && (_named(layer, LINE_LAYER) || layer.objects.some(isLine));
    case 'shapes': return isObjectLayer(layer) && (_named(layer, SHAPE_LAYER) || layer.objects.some(isFreeShape));
    case 'regions': return _named(layer, REGION_LAYER) && isObjectLayer(layer);
    case 'water': return _named(layer, WATER_LAYER) && isObjectLayer(layer);
    default: return null;
  }
}

/** Names tried, in order, when neither the active nor the remembered layer suits the tool. */
const _DEFAULT_NAMES: Partial<Record<ToolName, string[]>> = {
  terrain: ['Ground', 'Terrain'],
  point: ['Objects', 'Places', 'Points'],
  roads: [LINE_LAYER, 'Roads', 'Rivers'],
  shapes: [SHAPE_LAYER, 'Buildings'],
  regions: [REGION_LAYER],
  water: [WATER_LAYER],
};

/**
 * The layer to make active when a tool is picked, or null to leave the active one.
 * `rememberedId`: the layer (by ID) last used with this tool on this map.
 */
export function layerForTool(map: TmjMap, tool: ToolName, active: number, rememberedId?: number): number | null {
  const suits = (l: TmjLayer | undefined) => !!l && layerSuitsTool(tool, l) === true;
  const current = map.layers[active];
  if (current && layerSuitsTool(tool, current) !== false) return null;
  const remembered = map.layers.findIndex((l) => l.id === rememberedId);
  if (remembered >= 0 && suits(map.layers[remembered])) return remembered;
  for (const name of _DEFAULT_NAMES[tool] ?? []) {
    const i = map.layers.findIndex((l) => _named(l, name) && suits(l));
    if (i >= 0) return i;
  }
  // Else the first suitable layer, preferring shown ones: for Terrain the bottom tile layer (the
  // ground under the rest), for the others the top one (drawn over the rest).
  const order = map.layers.map((_, i) => i);
  if (tool !== 'terrain') order.reverse();
  return order.find((i) => suits(map.layers[i]) && map.layers[i].visible) ?? order.find((i) => suits(map.layers[i])) ?? null;
}
