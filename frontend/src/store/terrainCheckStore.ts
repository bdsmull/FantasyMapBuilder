/**
 * The open map's terrain checked against the maps above and below it (#11). Filled by
 * useTerrainChecks; read by the canvas (outlines), the hierarchy panel (warnings), the
 * Terrain tool (Update from child maps) and the Inspect card.
 */

import { create } from 'zustand';
import type { TerrainMismatch } from '../utils/terrainMismatch';

export interface TerrainCheckStore {
  /** "<world set>/<map>" the checks belong to, or null. */
  key: string | null;
  /** The open map's cells that disagree with its child maps. */
  cells: TerrainMismatch[];
  /** Child maps that were compared, with how many of the open map's cells disagree with each. */
  children: Record<string, number>;
  /** The open map's parent, with how many of its cells disagree with the open map. */
  parent: { name: string; count: number } | null;
  set: (key: string | null, cells: TerrainMismatch[], children: Record<string, number>, parent: { name: string; count: number } | null) => void;
}

export const useTerrainCheckStore = create<TerrainCheckStore>((set) => ({
  key: null,
  cells: [],
  children: {},
  parent: null,
  set: (key, cells, children, parent) => set({ key, cells, children, parent }),
}));
