/**
 * Kinds of prop location (#85): a door, a chest, a bed, a spawn point… A kind sets how a
 * location is drawn (icon, colour) and the footprint a new one gets. A location stores its
 * kind's ID as its Tiled object type, as lines store their class.
 *
 * The built-in set covers rooms, buildings and encounters. A world set can replace it with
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
}

export const BUILTIN_LOCATION_KINDS: LocationKind[] = [
  { id: 'door', name: 'Door', icon: '🚪', color: '#b07a45', footprintM: { w: 1, l: 0.2 } },
  { id: 'chest', name: 'Chest', icon: '🧰', color: '#c9a227', footprintM: { w: 1, l: 0.6 } },
  { id: 'bed', name: 'Bed', icon: '🛏', color: '#8f7fd1', footprintM: { w: 1, l: 2 } },
  { id: 'table', name: 'Table', icon: '🍽', color: '#a0703c', footprintM: { w: 1.5, l: 1 } },
  { id: 'chair', name: 'Chair', icon: '🪑', color: '#a0703c', footprintM: { w: 0.5, l: 0.5 } },
  { id: 'shelf', name: 'Shelf', icon: '📚', color: '#8a6d4a', footprintM: { w: 1.5, l: 0.4 } },
  { id: 'barrel', name: 'Barrel', icon: '🛢', color: '#7a5a3a', footprintM: { w: 0.7, l: 0.7 } },
  { id: 'crate', name: 'Crate', icon: '📦', color: '#b8925a', footprintM: { w: 1, l: 1 } },
  { id: 'hearth', name: 'Hearth', icon: '🔥', color: '#e0622b', footprintM: { w: 1.5, l: 1 } },
  { id: 'light', name: 'Light', icon: '🕯', color: '#f2c94c' },
  { id: 'stall', name: 'Market stall', icon: '🏪', color: '#d9714e', footprintM: { w: 3, l: 2 } },
  { id: 'spawn', name: 'Spawn point', icon: '✳', color: '#e05fa8' },
  { id: 'npc', name: 'Person', icon: '🙂', color: '#e8c547' },
  { id: 'enemy', name: 'Enemy', icon: '⚔', color: '#e05050' },
  { id: 'exit', name: 'Exit', icon: '🚩', color: '#4fc27a' },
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
