/**
 * Maps and heights read to show with the open map (its parents, children and levels). Several
 * parts of the editor need the same ones, so each is fetched once and shared, until a map is
 * opened (which reads them again, to show what was saved elsewhere) or one is changed on the
 * server from here. What's returned is shared: don't change it.
 */
import { getHeights, getMap, mapWrites } from '../api/client';
import type { TmjMap } from '../types/tmj';
import type { HeightPatch } from '../utils/heightGrid';
import { useMapStore } from './mapStore';

let _since = '';
const _reads = new Map<string, Promise<unknown>>();

function _shared<T>(key: string, fetch: () => Promise<T>): Promise<T> {
  // The first map opened shares what was read just before it: the hierarchy reads every map as the page loads
  const now = `${Math.max(1, useMapStore.getState().mapLoads)}/${mapWrites()}`;
  if (now !== _since) { _reads.clear(); _since = now; }
  const known = _reads.get(key) as Promise<T> | undefined;
  if (known) return known;
  const read = fetch();
  _reads.set(key, read);
  read.catch(() => { if (_reads.get(key) === read) _reads.delete(key); }); // so it can be tried again
  return read;
}

export const readMap = (worldSet: string, name: string): Promise<TmjMap> =>
  _shared(JSON.stringify([worldSet, name]), () => getMap(worldSet, name));

/** A map's heights; null if it has none. */
export const readHeights = (worldSet: string, name: string): Promise<HeightPatch | null> =>
  _shared(JSON.stringify([worldSet, name, 'heights']), () => getHeights(worldSet, name));

/** Several maps by name, without those that are missing or can't be read. */
export async function readMaps(worldSet: string, names: string[]): Promise<Map<string, TmjMap>> {
  const read = await Promise.all(names.map((name) => readMap(worldSet, name).then((map) => [name, map] as const, () => null)));
  return new Map(read.filter((r) => r !== null));
}
