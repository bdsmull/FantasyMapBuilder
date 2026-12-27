/**
 * Zustand store — the single source of truth for the ACTIVE world set.
 *
 * Store holds at most one active world set at a time. Mutation actions
 * (addNode, removeNode, updateNode) update in-memory state only;
 * callers must explicitly call saveWorldSet() to persist.
 *
 * This store does NOT import mapStore. Cross-store behavior (dirty-map guard,
 * navigation) lives in `frontend/src/utils/navigation.ts` — see Plan 03-02.
 */

import { create } from 'zustand';
import type { WorldSet, WorldSetNode } from '../types/worldSet';
import type { LineClass } from '../data/lineClasses';
import type { LocationKind } from '../data/locationKinds';
import {
  getWorldSet as apiGetWorldSet,
  saveWorldSet as apiSaveWorldSet,
  listFloorPlans,
  listFloorPlanUses,
} from '../api/client';
import type { FloorPlan } from '../types/floorPlan';
import type { PlanUses } from '../utils/planCopies';

// ---------------------------------------------------------------------------
// Action result types
// ---------------------------------------------------------------------------

/** Result of addNode / moveNode — distinguishes hard errors from soft warnings. */
export type AddNodeResult =
  | { ok: true; warnings: string[] }
  | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Store interface
// ---------------------------------------------------------------------------

export interface WorldSetStore {
  // ---- State ----
  activeWorldSetName: string | null;
  activeWorldSet: WorldSet | null;
  /** The active world set's floor plan library (#86), by name. */
  floorPlans: FloorPlan[];
  /** Where the plans are used: copies on each saved map (utils/planCopies.ts, planUses). */
  floorPlanUses: PlanUses;
  /** Reload the library and its use counts from the server. */
  loadFloorPlans: () => Promise<void>;

  // ---- Lifecycle ----
  setActiveWorldSet: (name: string | null) => Promise<void>;
  saveWorldSet: () => Promise<void>;

  // ---- Mutations (in-memory only — must call saveWorldSet to persist) ----
  addNode: (node: WorldSetNode) => AddNodeResult;
  /** Place a map somewhere else, under another parent too. The maps below it stay below it, as they are. */
  moveNode: (node: WorldSetNode) => AddNodeResult;
  /** Take a map out of the world set, with every map below it. To change its parent, use moveNode. */
  removeNode: (mapName: string) => void;
  updateNode: (
    mapName: string,
    changes: Partial<Pick<WorldSetNode, 'parentAnchor' | 'parentOffset' | 'z' | 'zLabel'>>,
  ) => void;
  /** Set the default unit system for maps in this world set that don't set their own. */
  setUnits: (units: 'metric' | 'imperial') => void;
  /** Set the floor thickness between Z levels, in meters (null = back to the default). */
  setFloorSlab: (meters: number | null) => void;
  /** Set the world set's height generation seed and feature size. */
  setGeneration: (generation: { seed: number; featureSizeM: number; roughness?: number }) => void;
  /** Set the world set's road and river classes (null = back to the built-in set). */
  setLineClasses: (classes: LineClass[] | null) => void;
  /** Set the world set's prop location kinds (#85); null: none of its own, use the built-in ones. In memory: call saveWorldSet. */
  setLocationKinds: (kinds: LocationKind[] | null) => void;

  // ---- Computed helpers ----
  childrenOf: (mapName: string) => WorldSetNode[];
  parentOf: (mapName: string) => WorldSetNode | null;
  rootNodes: () => WorldSetNode[];
}

// ---------------------------------------------------------------------------
// Invariant helpers (pure — used by addNode / moveNode)
// ---------------------------------------------------------------------------

/** Walk parent links starting from `startMapName`; returns true if `targetMapName` appears. */
function _createsCycle(
  nodes: WorldSetNode[],
  startMapName: string | null,
  targetMapName: string,
): boolean {
  const byName = new Map(nodes.map((n) => [n.mapName, n]));
  let current = startMapName;
  const seen = new Set<string>();
  while (current) {
    if (current === targetMapName) return true;
    if (seen.has(current)) return false; // malformed existing graph — bail
    seen.add(current);
    const node = byName.get(current);
    current = node ? node.parentMapName : null;
  }
  return false;
}

/** parentMapName and parentAnchor must both be null or both be non-null. */
function _parentLinkConsistent(node: WorldSetNode): boolean {
  const hasParent = node.parentMapName !== null;
  const hasAnchor = node.parentAnchor !== null;
  return hasParent === hasAnchor;
}

/** Checks a node against the others before it's added or moved: errors for a bad parent link, warnings for an overlap. */
function _checkPlacement(nodes: WorldSetNode[], node: WorldSetNode): AddNodeResult {
  // Hard block 1: parent link consistency
  if (!_parentLinkConsistent(node)) {
    return {
      ok: false,
      error: 'parentMapName and parentAnchor must both be set or both be null',
    };
  }

  // Hard block 2: cycle detection — walk parent chain from candidate.parentMapName
  // If we encounter node.mapName anywhere, the candidate creates a cycle.
  if (
    node.parentMapName !== null &&
    _createsCycle(nodes, node.parentMapName, node.mapName)
  ) {
    return {
      ok: false,
      error: `Placing '${node.mapName}' under '${node.parentMapName}' would create a cycle`,
    };
  }

  // Soft warnings — insert but flag
  const warnings: string[] = [];

  // Same-Z overlap: compare candidate footprint to existing siblings at same parent+z.
  // The store has no access to per-map cell size / dimensions; it treats every
  // node as a 1x1 anchor footprint for the purposes of this warning. Higher-level
  // callers (management dialog in Phase 4) may supply richer data using
  // computeFootprint directly before calling addNode.
  if (node.parentMapName !== null && node.parentAnchor !== null) {
    const siblings = nodes.filter(
      (n) => n.mapName !== node.mapName && n.parentMapName === node.parentMapName && n.z === node.z && n.parentAnchor !== null,
    );
    const sameCell = siblings.find(
      (n) =>
        n.parentAnchor!.col === node.parentAnchor!.col &&
        n.parentAnchor!.row === node.parentAnchor!.row,
    );
    if (sameCell) {
      warnings.push(
        `Node '${node.mapName}' overlaps '${sameCell.mapName}' at same parent, z=${node.z}, and anchor cell`,
      );
    }
  }

  return { ok: true, warnings };
}

// ---------------------------------------------------------------------------
// Store implementation
// ---------------------------------------------------------------------------

export const useWorldSetStore = create<WorldSetStore>((set, get) => ({
  activeWorldSetName: null,
  activeWorldSet: null,
  floorPlans: [],
  floorPlanUses: {},

  loadFloorPlans: async () => {
    const name = get().activeWorldSetName;
    if (!name) { set({ floorPlans: [], floorPlanUses: {} }); return; }
    const [plans, uses] = await Promise.all([
      listFloorPlans(name).catch(() => [] as FloorPlan[]),
      listFloorPlanUses(name).catch(() => ({} as PlanUses)),
    ]);
    if (get().activeWorldSetName === name) set({ floorPlans: plans, floorPlanUses: uses });
  },

  // ---- Lifecycle ----

  setActiveWorldSet: async (name) => {
    if (name === null) {
      if (typeof localStorage !== 'undefined') localStorage.removeItem('activeWorldSetName');
      set({ activeWorldSetName: null, activeWorldSet: null, floorPlans: [], floorPlanUses: {} });
      return;
    }
    const data = await apiGetWorldSet(name);
    const switched = get().activeWorldSetName !== name;
    set({ activeWorldSetName: name, activeWorldSet: data, ...(switched ? { floorPlans: [], floorPlanUses: {} } : {}) });
    void get().loadFloorPlans();
    if (typeof localStorage !== 'undefined') localStorage.setItem('activeWorldSetName', name);
  },

  saveWorldSet: async () => {
    const { activeWorldSetName, activeWorldSet } = get();
    if (!activeWorldSetName || !activeWorldSet) {
      throw new Error('No active world set to save');
    }
    await apiSaveWorldSet(activeWorldSetName, activeWorldSet);
  },

  // ---- Mutations ----

  addNode: (node) => {
    const { activeWorldSet } = get();
    if (!activeWorldSet) {
      return { ok: false, error: 'No active world set' };
    }

    if (activeWorldSet.nodes.some((n) => n.mapName === node.mapName)) {
      return { ok: false, error: `Node for map '${node.mapName}' already exists` };
    }
    const result = _checkPlacement(activeWorldSet.nodes, node);
    if (!result.ok) return result;

    // Insert via immutable update (do NOT push to the existing array)
    set({
      activeWorldSet: {
        ...activeWorldSet,
        nodes: [...activeWorldSet.nodes, node],
      },
    });

    return result;
  },

  moveNode: (node) => {
    const { activeWorldSet } = get();
    if (!activeWorldSet) return { ok: false, error: 'No active world set' };
    if (!activeWorldSet.nodes.some((n) => n.mapName === node.mapName)) {
      return { ok: false, error: `Node '${node.mapName}' no longer exists` };
    }
    const result = _checkPlacement(activeWorldSet.nodes, node);
    if (!result.ok) return result;
    set({ activeWorldSet: { ...activeWorldSet, nodes: activeWorldSet.nodes.map((n) => (n.mapName === node.mapName ? node : n)) } });
    return result;
  },

  removeNode: (mapName) => {
    const { activeWorldSet } = get();
    if (!activeWorldSet) return;
    if (!activeWorldSet.nodes.some((n) => n.mapName === mapName)) return;

    // BFS from mapName: collect the target plus every descendant (parentMapName chain).
    const toRemove = new Set<string>([mapName]);
    const queue: string[] = [mapName];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const n of activeWorldSet.nodes) {
        if (n.parentMapName === current && !toRemove.has(n.mapName)) {
          toRemove.add(n.mapName);
          queue.push(n.mapName);
        }
      }
    }

    set({
      activeWorldSet: {
        ...activeWorldSet,
        nodes: activeWorldSet.nodes.filter((n) => !toRemove.has(n.mapName)),
      },
    });
  },

  updateNode: (mapName, changes) => {
    const { activeWorldSet } = get();
    if (!activeWorldSet) return;
    const idx = activeWorldSet.nodes.findIndex((n) => n.mapName === mapName);
    if (idx === -1) return;

    const current = activeWorldSet.nodes[idx];
    // Moving to a different anchor cell without a new offset means "centred on that
    // cell": the old fine position no longer applies. The same anchor keeps it.
    const { parentOffset: _oldOffset, ...rest } = current;
    const a = changes.parentAnchor, b = current.parentAnchor;
    const anchorMoved = a !== undefined && !(a && b && a.col === b.col && a.row === b.row);
    const offset = changes.parentOffset !== undefined ? changes.parentOffset : anchorMoved ? null : current.parentOffset;
    const patched: WorldSetNode = {
      ...rest,
      ...(offset ? { parentOffset: offset } : {}),
      ...(changes.parentAnchor !== undefined ? { parentAnchor: changes.parentAnchor } : {}),
      ...(changes.z !== undefined ? { z: changes.z } : {}),
      ...(changes.zLabel !== undefined ? { zLabel: changes.zLabel } : {}),
    };

    const newNodes = [...activeWorldSet.nodes];
    newNodes[idx] = patched;
    set({ activeWorldSet: { ...activeWorldSet, nodes: newNodes } });
  },

  setLineClasses: (classes) => {
    const { activeWorldSet } = get();
    if (!activeWorldSet) return;
    const { lineClasses: _old, ...rest } = activeWorldSet;
    set({ activeWorldSet: classes ? { ...rest, lineClasses: classes } : rest });
  },

  setLocationKinds: (kinds) => {
    const { activeWorldSet } = get();
    if (!activeWorldSet) return;
    const { locationKinds: _old, ...rest } = activeWorldSet;
    set({ activeWorldSet: kinds ? { ...rest, locationKinds: kinds } : rest });
  },

  setGeneration: (generation) => {
    const { activeWorldSet } = get();
    if (!activeWorldSet) return;
    set({ activeWorldSet: { ...activeWorldSet, generation } });
  },

  setUnits: (units) => {
    const { activeWorldSet } = get();
    if (!activeWorldSet) return;
    set({ activeWorldSet: { ...activeWorldSet, units } });
  },

  setFloorSlab: (meters) => {
    const { activeWorldSet } = get();
    if (!activeWorldSet) return;
    const { floorSlabM: _old, ...rest } = activeWorldSet;
    set({ activeWorldSet: meters === null ? rest : { ...rest, floorSlabM: meters } });
  },

  // ---- Computed helpers ----

  childrenOf: (mapName) => {
    const ws = get().activeWorldSet;
    if (!ws) return [];
    return ws.nodes.filter((n) => n.parentMapName === mapName);
  },

  parentOf: (mapName) => {
    const ws = get().activeWorldSet;
    if (!ws) return null;
    const node = ws.nodes.find((n) => n.mapName === mapName);
    if (!node || node.parentMapName === null) return null;
    return ws.nodes.find((n) => n.mapName === node.parentMapName) ?? null;
  },

  rootNodes: () => {
    const ws = get().activeWorldSet;
    if (!ws) return [];
    return ws.nodes.filter((n) => n.parentMapName === null);
  },
}));

// Restore active world set from previous session (LAN persistence fix — SMOKE-01)
// Guard against non-browser environments (e.g. Vitest running in node mode)
if (typeof localStorage !== 'undefined') {
  const _storedName = localStorage.getItem('activeWorldSetName');
  if (_storedName) {
    useWorldSetStore.getState().setActiveWorldSet(_storedName).catch(() => {
      // If the stored name no longer exists on disk, silently clear it
      localStorage.removeItem('activeWorldSetName');
    });
  }
}
