/**
 * What the open map's ceilings depend on outside it (#45): the levels above it and,
 * below ground, the parent's ground; and the levels of the floor plans it needs (#86).
 * Filled by useCeilings; read by the canvas
 * (headroom overlay), the status bar and the inspector.
 */

import { create } from 'zustand';
import type { CeilingContext } from '../utils/ceilings';
import { NO_CEILING_CONTEXT } from '../utils/ceilings';
import type { FloorPlan } from '../types/floorPlan';
import type { PlanLevel } from '../utils/planCeilings';

/** Floor plans by name, with their levels' maps. */
export type PlansWithLevels = Map<string, { plan: FloorPlan; levels: PlanLevel[] }>;

export interface CeilingStore {
  /** "<world set>/<map>" the context belongs to, or null. */
  key: string | null;
  context: CeilingContext;
  setContext: (key: string | null, context: CeilingContext) => void;
  /** The plans of the open map's buildings, or of the open level. */
  plans: PlansWithLevels;
  setPlans: (plans: PlansWithLevels) => void;
}

export const useCeilingStore = create<CeilingStore>((set) => ({
  key: null,
  context: NO_CEILING_CONTEXT,
  setContext: (key, context) => set({ key, context }),
  plans: new Map(),
  setPlans: (plans) => set({ plans }),
}));
