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
 *    chance above 0. If its rule is all together: one draw; all of them are used if the draw is
 *    below the rule's chance, else none. Otherwise, with its rule (min, max), each capped at the number of candidates, one
 *    draw sets how many are used: min + floor(draw × (max − min + 1)). Then, for each one used,
 *    one draw picks among the candidates left, weighted by chance: the first whose running
 *    total of chances (in ID order) is above draw × the total.
 *
 * 5. Rolling again from the same seed (a roller): the next roll of a map carries on drawing
 *    from that map's numbers, so it comes out differently; each map has its own numbers.
 *
 * Games are free to choose differently: this is the default, and what the editor's sample
 * roll shows.
 */

import type { TmjMap } from '../types/tmj';
import { groupRule, isTogether, readGroupRules, readLocations } from './locations';
import type { GroupRule, Location } from './locations';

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

/** One roll: the IDs of the locations used, in ID order, drawing from `rnd` (steps 2-4 above). */
function rollWith(rnd: Mulberry32, locations: Location[], rules: Record<string, GroupRule>): number[] {
  const ordered = [...locations].sort((a, b) => a.id - b.id);
  const used = new Set<number>();
  const groups = new Map<string, Location[]>();
  for (const l of ordered) {
    if (l.group) { groups.set(l.group, [...(groups.get(l.group) ?? []), l]); continue; }
    if (rnd.next() < l.chance) used.add(l.id);
  }
  for (const [group, members] of groups) {
    const left = members.filter((l) => l.chance > 0);
    const rule = groupRule(rules, group);
    if (isTogether(rule)) {
      if (rnd.next() < rule.together) for (const l of left) used.add(l.id);
      continue;
    }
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
  return ordered.filter((l) => used.has(l.id)).map((l) => l.id);
}

/**
 * Rolls from one seed (5. above): each map has its own random numbers, seeded once, and each
 * roll for a map carries on from where its last one stopped. So successive rolls of one map
 * differ (thirty houses on one floor plan, thirty furnishings), while rolls of other maps in
 * between change nothing. A roller's first roll of a map is chooseLocations(map, name, seed).
 */
export class LocationRoller {
  private readonly streams = new Map<string, Mulberry32>();
  constructor(readonly seed: string) {}
  /** The next roll of map `mapName`, over `locations` (any list: e.g. one a game filtered). */
  rollAmong(locations: Location[], rules: Record<string, GroupRule>, mapName: string): number[] {
    let rnd = this.streams.get(mapName);
    if (!rnd) { rnd = locationRandom(this.seed, mapName); this.streams.set(mapName, rnd); }
    return rollWith(rnd, locations, rules);
  }
  /** The next roll of a map: the IDs of its locations used, in ID order. */
  roll(map: TmjMap, mapName: string): number[] {
    return this.rollAmong(readLocations(map, false), readGroupRules(map), mapName);
  }
}

/** Roll number `roll` (1 = the first) of a map from a seed: the IDs of the locations used, in ID order. */
export function chooseLocations(map: TmjMap, mapName: string, seed: string, roll = 1): number[] {
  const roller = new LocationRoller(seed);
  let used: number[] = [];
  for (let n = 0; n < Math.max(1, roll); n++) used = roller.roll(map, mapName);
  return used;
}

/** The locations a roll doesn't use (IDs): for the editor's sample roll, which fades them. */
export function unusedLocations(map: TmjMap, mapName: string, seed: string, roll = 1): Set<number> {
  const used = new Set(chooseLocations(map, mapName, seed, roll));
  return new Set(readLocations(map, false).map((l) => l.id).filter((id) => !used.has(id)));
}
