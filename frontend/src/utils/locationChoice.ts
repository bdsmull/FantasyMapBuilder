/**
 * The default chooser for prop locations (#85): which of a map's locations a game uses, from
 * a seed. The same seed and map give the same choice in the editor and in every client
 * library (clients/), so it's specified exactly (docs/file-format.md, "The default chooser")
 * and checked by the shared tests (clients/conformance/expected_locations.json).
 *
 * 1. The map's random numbers come from Mulberry32, seeded with the 32-bit FNV-1a hash of the
 *    UTF-8 text `<seed>/<map name>`. Each draw is a number in [0, 1).
 * 2. Locations are taken in order of object ID.
 * 3. Each location not in a group: one draw; it's used if the draw is below its chance.
 * 4. Each group, in order of its first location: its candidates are its locations with a
 *    chance above 0. With its rule (min, max), each capped at the number of candidates, one
 *    draw sets how many are used: min + floor(draw × (max − min + 1)). Then, for each one used,
 *    one draw picks among the candidates left, weighted by chance: the first whose running
 *    total of chances (in ID order) is above draw × the total.
 *
 * Games are free to choose differently: this is the default, and what the editor's sample
 * roll shows.
 */

import type { TmjMap } from '../types/tmj';
import { groupRule, readGroupRules, readLocations } from './locations';
import type { Location } from './locations';

/** 32-bit FNV-1a hash of a text's UTF-8 bytes. */
export function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Mulberry32: a small generator every client can repeat exactly. `next()` is in [0, 1). */
export class Mulberry32 {
  private state: number;
  constructor(seed: number) { this.state = seed >>> 0; }
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

/** The generator for one map's choice: seeded from `<seed>/<map name>`. */
export function locationRandom(seed: string, mapName: string): Mulberry32 {
  return new Mulberry32(fnv1a32(`${seed}/${mapName}`));
}

/** The IDs of the locations used, in ID order. */
export function chooseLocations(map: TmjMap, mapName: string, seed: string): number[] {
  const locations = readLocations(map, false).sort((a, b) => a.id - b.id);
  const rules = readGroupRules(map);
  const rnd = locationRandom(seed, mapName);
  const used = new Set<number>();
  const groups = new Map<string, Location[]>();
  for (const l of locations) {
    if (l.group) { groups.set(l.group, [...(groups.get(l.group) ?? []), l]); continue; }
    if (rnd.next() < l.chance) used.add(l.id);
  }
  for (const [group, members] of groups) {
    const left = members.filter((l) => l.chance > 0);
    const rule = groupRule(rules, group);
    const lo = Math.min(rule.min, left.length), hi = Math.min(rule.max, left.length);
    const count = lo + Math.floor(rnd.next() * (hi - lo + 1));
    for (let n = 0; n < count; n++) {
      const total = left.reduce((sum, l) => sum + l.chance, 0);
      const target = rnd.next() * total;
      let run = 0, pick = left.length - 1;
      for (let i = 0; i < left.length; i++) {
        run += left[i].chance;
        if (target < run) { pick = i; break; }
      }
      used.add(left[pick].id);
      left.splice(pick, 1);
    }
  }
  return locations.filter((l) => used.has(l.id)).map((l) => l.id);
}

/** The locations a roll doesn't use (IDs): for the editor's sample roll, which fades them. */
export function unusedLocations(map: TmjMap, mapName: string, seed: string): Set<number> {
  const used = new Set(chooseLocations(map, mapName, seed));
  return new Set(readLocations(map, false).map((l) => l.id).filter((id) => !used.has(id)));
}
