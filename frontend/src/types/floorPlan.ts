/**
 * Floor plans (#86): a library of buildings in the world set, stored as
 * <world set>/floorplans/<plan>/<plan>.floorplan.json plus one map per level
 * (see server/floorplans.py and docs/file-format.md).
 */

/** One level of a floor plan: z 0 is the ground floor, +1 … above, −1 … below. */
export interface FloorPlanLevel {
  z: number;
  label?: string;
  /** From this level's floor to the next one's, meters. Absent = the plan's story height. */
  heightM?: number;
  /** The thickness of this level's floor, meters. Absent = the world set's. */
  slabM?: number;
}

/** A point in plan meters, from the centre of level 0: x east, y north. */
export type PlanPoint = [number, number];

/** One piece of an outline: its outer ring and any holes (courtyards), counter-clockwise and clockwise. */
export interface OutlinePiece {
  outer: PlanPoint[];
  holes: PlanPoint[][];
}

/** A floor plan's manifest. */
export interface FloorPlan {
  name: string;
  version?: number;
  /** A shape type (house, shop…): tints its copies. */
  type?: string;
  /** From one level's floor to the next, meters, for levels without a height of their own. Absent = 3 m (utils/planCeilings.ts). */
  storyM?: number;
  /** Kept by the server: every level with a map, by z. */
  levels: FloorPlanLevel[];
  /** Level 0's filled cells, largest piece first; traced by the server when level 0 is saved. */
  outline?: OutlinePiece[];
}
