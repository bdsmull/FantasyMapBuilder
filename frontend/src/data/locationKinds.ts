/**
 * Kinds of prop location (#85): a door, a chest, a bed, a spawn point… A kind sets how a
 * location is drawn (icon, colour) and the footprint a new one gets. A location stores its
 * kind's ID as its Tiled object type, as lines store their class.
 *
 * The built-in set covers rooms, buildings and the characters in them. A world set can replace it with
 * its own list (world set file, `locationKinds`). IDs are stable; names, icons, colours and
 * footprints can change without touching the maps (a location keeps the footprint it has).
 */

import type { TmjProperty } from '../types/tmj';

export interface LocationKind {
  /** Stable ID, stored as the location's Tiled object type. */
  id: string;
  name: string;
  /** A short symbol drawn on the map: an emoji or one or two letters. */
  icon: string;
  /** CSS colour. */
  color: string;
  /**
   * The footprint a new location of this kind gets, meters: `w` across its facing, `l`
   * along it (a bed is 1 × 2). None for spots without an area (a spawn point).
   */
  footprintM?: { w: number; l: number };
  /** Properties a new location of this kind starts with. */
  properties?: TmjProperty[];
  /** The heading menus list it under, e.g. "Furniture"; kinds without one come last. */
  category?: string;
}

/** The built-in kinds, in the order menus show them, by category. */
export const BUILTIN_LOCATION_KINDS: LocationKind[] = [
  // Openings
  { id: 'door', name: 'Door', icon: '🚪', color: '#b07a45', category: 'Openings', footprintM: { w: 1, l: 0.2 } },
  { id: 'window', name: 'Window', icon: '🪟', color: '#7fb3d5', category: 'Openings', footprintM: { w: 1, l: 0.2 } },
  // Furniture
  { id: 'bed', name: 'Bed', icon: '🛏', color: '#8f7fd1', category: 'Furniture', footprintM: { w: 1, l: 2 } },
  { id: 'table', name: 'Table', icon: '🍽', color: '#a0703c', category: 'Furniture', footprintM: { w: 1.5, l: 1 } },
  { id: 'chair', name: 'Chair', icon: '🪑', color: '#a0703c', category: 'Furniture', footprintM: { w: 0.5, l: 0.5 } },
  { id: 'shelf', name: 'Shelf', icon: '📚', color: '#8a6d4a', category: 'Furniture', footprintM: { w: 1.5, l: 0.4 } },
  { id: 'cabinet', name: 'Cabinet', icon: '🗄', color: '#8a6d4a', category: 'Furniture', footprintM: { w: 1, l: 0.5 } },
  // Containers and loot
  { id: 'chest', name: 'Chest', icon: '🧰', color: '#c9a227', category: 'Containers and loot', footprintM: { w: 1, l: 0.6 } },
  { id: 'barrel', name: 'Barrel', icon: '🛢', color: '#7a5a3a', category: 'Containers and loot', footprintM: { w: 0.7, l: 0.7 } },
  { id: 'crate', name: 'Crate', icon: '📦', color: '#b8925a', category: 'Containers and loot', footprintM: { w: 1, l: 1 } },
  { id: 'loot', name: 'Loot', icon: '💰', color: '#e8c547', category: 'Containers and loot' },
  // Fire and light
  { id: 'fireplace', name: 'Fireplace', icon: '🔥', color: '#e0622b', category: 'Fire and light', footprintM: { w: 1.5, l: 1 } },
  { id: 'campfire', name: 'Campfire', icon: '🏕', color: '#f08a3c', category: 'Fire and light', footprintM: { w: 1, l: 1 } },
  { id: 'light', name: 'Light source', icon: '🕯', color: '#f2c94c', category: 'Fire and light' },
  // Features
  { id: 'well', name: 'Well', icon: '🪣', color: '#5b8fc7', category: 'Features', footprintM: { w: 1.5, l: 1.5 } },
  { id: 'statue', name: 'Statue', icon: '🗿', color: '#9a9a9a', category: 'Features', footprintM: { w: 1, l: 1 } },
  { id: 'sign', name: 'Sign', icon: '🪧', color: '#b8925a', category: 'Features' },
  { id: 'lever', name: 'Lever', icon: '🎚', color: '#a8a8b8', category: 'Features' },
  // Characters
  { id: 'spawn', name: 'Spawn point', icon: '✳', color: '#e05fa8', category: 'Characters' },
  { id: 'npc', name: 'NPC', icon: '🧑', color: '#e8a547', category: 'Characters' },
];

/** The kinds in force: the world set's own list, else the built-in one. */
export function resolveLocationKinds(worldSetKinds: LocationKind[] | undefined): LocationKind[] {
  return worldSetKinds && worldSetKinds.length > 0 ? worldSetKinds : BUILTIN_LOCATION_KINDS;
}

/** The kind for a location's type (ignoring case), or null: a plain point, or a type no kind has. */
export function kindFor(type: string, kinds: LocationKind[]): LocationKind | null {
  const t = type.trim().toLowerCase();
  return t ? kinds.find((k) => k.id.toLowerCase() === t) ?? null : null;
}

/**
 * Kinds under their categories, for menus: categories in the order they first appear,
 * each with its kinds in list order; kinds without a category last, under null.
 */
export function kindsByCategory(kinds: LocationKind[]): Array<{ category: string | null; kinds: LocationKind[] }> {
  const groups = new Map<string | null, LocationKind[]>();
  for (const k of kinds) {
    const c = k.category?.trim() || null;
    groups.set(c, [...(groups.get(c) ?? []), k]);
  }
  const named = [...groups].filter(([c]) => c !== null);
  const rest = groups.get(null);
  return [...named, ...(rest ? [[null, rest] as const] : [])].map(([category, ks]) => ({ category, kinds: ks }));
}

/** A new kind's ID from its name ("Weapon rack" → `weapon-rack`), unique among `kinds` ignoring case. */
export function newKindId(name: string, kinds: LocationKind[]): string {
  const base = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'kind';
  const taken = new Set(kinds.map((k) => k.id.toLowerCase()));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** The kinds of `from` whose IDs `kinds` lacks (ignoring case), in `from`'s order. */
export function kindsMissing(kinds: LocationKind[], from: LocationKind[]): LocationKind[] {
  const have = new Set(kinds.map((k) => k.id.toLowerCase()));
  return from.filter((k) => !have.has(k.id.toLowerCase()));
}

/**
 * `kinds` with `added` put in: each after the last kind of its category (so menus keep it with
 * its own), or at the end when the list has no kind of that category.
 */
export function withKindsAdded(kinds: LocationKind[], added: LocationKind[]): LocationKind[] {
  const out = [...kinds];
  for (const k of added) {
    const c = k.category?.trim().toLowerCase();
    let at = -1;
    if (c) out.forEach((o, i) => { if (o.category?.trim().toLowerCase() === c) at = i; });
    out.splice(at >= 0 ? at + 1 : out.length, 0, k);
  }
  return out;
}

/** Whether two kind lists are the same (order included): a world set whose list equals the built-ins stores none. */
export function sameKinds(a: LocationKind[], b: LocationKind[]): boolean {
  const norm = (ks: LocationKind[]) => JSON.stringify(ks.map((k) => ({
    id: k.id, name: k.name, icon: k.icon, color: k.color.toLowerCase(), category: k.category?.trim() || undefined,
    footprintM: k.footprintM, properties: k.properties?.length ? k.properties : undefined,
  })));
  return norm(a) === norm(b);
}
