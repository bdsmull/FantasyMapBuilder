/**
 * Prop locations (#85): typed spots a client (a game) may fill with a prop, a person or an
 * encounter: doors, chests, beds, spawn points… The map says what *could* go where and the
 * rules for choosing; the client chooses.
 *
 * Stored as standard Tiled objects, so maps stay Tiled-compatible:
 * - **Kind:** the object's type (see data/locationKinds.ts); empty for a plain point.
 * - **Position and facing:** a location without a footprint is a point object; one with a
 *   footprint is a rectangle. Facing is the object's `rotation`: degrees clockwise, 0 facing
 *   up the map. Tiled turns a rectangle about its top-left corner, so its centre (the
 *   location's position) is worked out here.
 * - **Footprint:** the rectangle's size: `w` across the facing (its width), `l` along it
 *   (its height).
 * - **Chance** (property `chance`, 0–1, left out when 1) and **group** (property `group`).
 * - **Group rules:** on the map, property `locationGroups`: JSON `{ "<group>": { "min": n, "max": n } }`,
 *   or `{ "<group>": { "together": chance } }` for all of them or none. A group with no rule uses
 *   exactly one of its locations.
 */

import type { TmjMap, TmjObject, TmjProperty } from '../types/tmj';
import { isObjectLayer } from '../types/tmj';
import { isPointObject } from '../canvas/canvasUtils';
import { SPOT_TYPE } from './spotHeights';
import { WATER_TYPE } from './water';
import { WORLD_ORIGIN_TYPE } from './worldCoords';
import { CONTOUR_TYPE } from './lines';
import { CEILING_TYPE, OPEN_CEILING_TYPE } from './ceilings';
import { isRegion } from './regions';

export const CHANCE_PROPERTY = 'chance';
export const GROUP_PROPERTY = 'group';
export const GROUPS_MAP_PROPERTY = 'locationGroups';

/** A location as the editor works with it: its centre, facing and footprint in map pixels. */
export interface Location {
  id: number;
  layerIndex: number;
  name: string;
  /** The kind's ID ('' for a plain point). */
  type: string;
  /** The centre, map pixels. */
  x: number;
  y: number;
  /** Degrees clockwise from facing up the map, 0–360. */
  facing: number;
  /** Map pixels: `w` across the facing, `l` along it; null for a point. */
  footprint: { w: number; l: number } | null;
  /** How likely it is used, 0–1. */
  chance: number;
  /** The group's name, '' for none. */
  group: string;
  object: TmjObject;
}

/** A group rule: how many of the group's locations are used. */
export interface CountRule { min: number; max: number }
/** A group rule: all of the group's locations are used, with this chance (0–1), or none. */
export interface TogetherRule { together: number }
export type GroupRule = CountRule | TogetherRule;

/** The rule for a group that has none stored: exactly one of its locations. */
export const DEFAULT_GROUP_RULE: CountRule = { min: 1, max: 1 };

export function isTogether(rule: GroupRule): rule is TogetherRule {
  return 'together' in rule;
}

const _OTHER_TYPES = new Set([SPOT_TYPE, WATER_TYPE, WORLD_ORIGIN_TYPE, CONTOUR_TYPE, CEILING_TYPE, OPEN_CEILING_TYPE]);

/**
 * Whether an object is a location: a point or a rectangle that the editor gives no other
 * meaning (not a spot height, water body, world origin, line, polygon, ellipse or tile).
 */
export function isLocation(o: TmjObject): boolean {
  if (_OTHER_TYPES.has(o.type) || isRegion(o) || o.polygon || o.polyline || o.ellipse || o.gid !== undefined) return false;
  if ((o as { text?: unknown }).text !== undefined) return false; // a Tiled text label
  return isPointObject(o) || (o.width > 0 && o.height > 0);
}

const _prop = (o: TmjObject, name: string) => o.properties?.find((p) => p.name === name)?.value;

/** Turns (dx, dy) by `deg` degrees clockwise (y points down the map). */
function _turn(dx: number, dy: number, deg: number): { x: number; y: number } {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/** Normalised to 0–360. */
export const normalFacing = (deg: number) => ((deg % 360) + 360) % 360;

/** An object read as a location (call isLocation first). */
export function readLocation(o: TmjObject, layerIndex: number): Location {
  const facing = normalFacing(o.rotation ?? 0);
  const rect = !isPointObject(o);
  const centre = rect ? _turn(o.width / 2, o.height / 2, facing) : { x: 0, y: 0 };
  // Only a number counts (as clients read it): anything else, e.g. text, is "always"
  const raw = _prop(o, CHANCE_PROPERTY);
  const chance = typeof raw === 'number' ? raw : NaN;
  const group = _prop(o, GROUP_PROPERTY);
  return {
    id: o.id, layerIndex, name: o.name ?? '', type: o.type ?? '',
    x: o.x + centre.x, y: o.y + centre.y, facing,
    footprint: rect ? { w: o.width, l: o.height } : null,
    chance: Number.isFinite(chance) ? Math.min(1, Math.max(0, chance)) : 1,
    group: typeof group === 'string' ? group.trim() : '',
    object: o,
  };
}

/** The map's locations, in layer order. By default only those that show (visible, on visible layers). */
export function readLocations(map: TmjMap, shownOnly = true): Location[] {
  const out: Location[] = [];
  map.layers.forEach((layer, layerIndex) => {
    if (!isObjectLayer(layer) || (shownOnly && !layer.visible)) return;
    for (const o of layer.objects) {
      if (!isLocation(o) || (shownOnly && o.visible === false)) continue;
      out.push(readLocation(o, layerIndex));
    }
  });
  return out;
}

/** The footprint's corners, map pixels, clockwise from the back left (null without a footprint). */
export function footprintCorners(loc: Pick<Location, 'x' | 'y' | 'facing' | 'footprint'>): Array<{ x: number; y: number }> | null {
  if (!loc.footprint) return null;
  const { w, l } = loc.footprint;
  return [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([dx, dy]) => {
    const p = _turn(dx, dy, loc.facing);
    return { x: loc.x + p.x, y: loc.y + p.y };
  });
}

/** The point `dist` map pixels from the location's centre, in the direction it faces. */
export function facingPoint(loc: Pick<Location, 'x' | 'y' | 'facing'>, dist: number): { x: number; y: number } {
  const p = _turn(0, -dist, loc.facing);
  return { x: loc.x + p.x, y: loc.y + p.y };
}

/** A location's custom properties, without the ones the editor keeps in fields of their own (chance, group). */
export function ownProperties(o: TmjObject): TmjProperty[] {
  return (o.properties ?? []).filter((p) => p.name !== CHANCE_PROPERTY && p.name !== GROUP_PROPERTY);
}

/** What can change about a location. */
export interface LocationChanges {
  x?: number;
  y?: number;
  facing?: number;
  footprint?: { w: number; l: number } | null;
  type?: string;
  name?: string;
  chance?: number;
  group?: string;
  /** Its own custom properties (see ownProperties), replacing them all. */
  properties?: TmjProperty[];
}

const _r = (v: number) => Math.round(v * 100) / 100;

/**
 * The object with a location's changes applied: a point without a footprint, else a
 * rectangle turned by its facing about its top-left corner, as Tiled stores it.
 */
export function applyLocation(o: TmjObject, changes: LocationChanges): TmjObject {
  const loc = readLocation(o, 0);
  const x = changes.x ?? loc.x, y = changes.y ?? loc.y;
  const facing = normalFacing(changes.facing ?? loc.facing);
  const footprint = changes.footprint !== undefined ? changes.footprint : loc.footprint;
  const chance = Math.min(1, Math.max(0, changes.chance ?? loc.chance));
  const group = (changes.group ?? loc.group).trim();
  const props = [
    ...(changes.properties ?? ownProperties(o)),
    ...(chance < 1 ? [{ name: CHANCE_PROPERTY, type: 'float' as const, value: _r(chance * 100) / 100 }] : []),
    ...(group ? [{ name: GROUP_PROPERTY, type: 'string' as const, value: group }] : []),
  ];
  const next: TmjObject = { ...o, name: changes.name !== undefined ? changes.name.trim() : o.name, type: changes.type !== undefined ? changes.type.trim() : o.type };
  delete next.point;
  delete next.rotation;
  delete next.properties;
  if (props.length) next.properties = props;
  if (facing) next.rotation = _r(facing);
  if (footprint && footprint.w > 0 && footprint.l > 0) {
    const off = _turn(footprint.w / 2, footprint.l / 2, facing);
    return { ...next, x: _r(x - off.x), y: _r(y - off.y), width: _r(footprint.w), height: _r(footprint.l) };
  }
  return { ...next, x: _r(x), y: _r(y), width: 0, height: 0, point: true };
}

/** The map with one location changed (e.g. while it's dragged); the same map when there's no such location. */
export function withLocation(map: TmjMap, id: number, changes: LocationChanges): TmjMap {
  let found = false;
  const layers = map.layers.map((layer) => {
    if (!isObjectLayer(layer) || !layer.objects.some((o) => o.id === id && isLocation(o))) return layer;
    found = true;
    return { ...layer, objects: layer.objects.map((o) => (o.id === id ? applyLocation(o, changes) : o)) };
  });
  return found ? { ...map, layers } : map;
}

/** The map's group rules (stored ones; see groupRule for any group). Damaged values are ignored. */
export function readGroupRules(map: TmjMap): Record<string, GroupRule> {
  const raw = map.properties?.find((p) => p.name === GROUPS_MAP_PROPERTY)?.value;
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, GroupRule> = {};
    for (const [name, r] of Object.entries(parsed as Record<string, unknown>)) {
      const rule = r as { min?: unknown; max?: unknown; together?: unknown };
      if (typeof rule?.together === 'number' && Number.isFinite(rule.together)) {
        out[name] = { together: Math.min(1, Math.max(0, rule.together)) };
      } else if (typeof rule?.min === 'number' && typeof rule?.max === 'number' && Number.isFinite(rule.max) && rule.min >= 0 && rule.max >= rule.min) {
        out[name] = { min: Math.floor(rule.min), max: Math.floor(rule.max) };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** A group's rule: its stored one, else exactly one. */
export function groupRule(rules: Record<string, GroupRule>, group: string): GroupRule {
  return rules[group] ?? DEFAULT_GROUP_RULE;
}

/**
 * The chance a location is shown with: in a group used all together, the group's, unless its own
 * is 0% (switched off: never used); otherwise its own.
 */
export function shownChance(loc: Location, rules: Record<string, GroupRule>): number {
  const rule = loc.group ? groupRule(rules, loc.group) : null;
  return rule && isTogether(rule) && loc.chance > 0 ? rule.together : loc.chance;
}

/** Map properties with one group's rule set (null: back to the default, exactly one). */
export function withGroupRule(properties: TmjProperty[] | undefined, rules: Record<string, GroupRule>, group: string, rule: GroupRule | null): TmjProperty[] {
  const next = { ...rules };
  if (rule && (isTogether(rule) || rule.min !== DEFAULT_GROUP_RULE.min || rule.max !== DEFAULT_GROUP_RULE.max)) next[group] = rule;
  else delete next[group];
  const rest = (properties ?? []).filter((p) => p.name !== GROUPS_MAP_PROPERTY);
  return Object.keys(next).length ? [...rest, { name: GROUPS_MAP_PROPERTY, type: 'string', value: JSON.stringify(next) }] : rest;
}

/**
 * The chance a group starts with when its locations are set to be used all together: theirs, if
 * they share one (a trapdoor and a lever both at 50%), else always.
 */
export function startingTogether(members: Location[]): number {
  const chances = new Set(members.map((l) => l.chance));
  return chances.size === 1 ? [...chances][0] : 1;
}

/** The map's groups in use: name → how many locations are in it, by name. */
export function groupsInUse(locations: Location[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of locations) if (l.group) out.set(l.group, (out.get(l.group) ?? 0) + 1);
  return new Map([...out.entries()].sort(([a], [b]) => a.localeCompare(b)));
}
