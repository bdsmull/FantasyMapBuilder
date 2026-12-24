/**
 * Editor view settings that aren't part of the map: whether the tool panel is shown,
 * the tools' modes, selections, and the point the Inspect tool last picked.
 */

import type { CopyFields } from '../utils/planCopies';
import { create } from 'zustand';
import type { MapPoint } from '../tools/baseTool';
import type { LineKind } from '../data/lineClasses';
import type { LinesShown } from '../utils/crossScaleLines';
import type { OpenTarget } from '../utils/navigation';
import { parseLevelMapName } from '../utils/floorPlans';

/** What the Terrain tool does with a press: paint the selected tile, flood-fill, or erase. */
export type TerrainMode = 'paint' | 'fill' | 'erase';
/** What the Water tool works on: lakes and the sea, or drawn rivers. */
export type WaterToolMode = 'lakes' | 'rivers';

const _PALETTE_KEY = 'showTilePalette';

const _LINES_KEY = 'showRoadsRivers';

const _SYMBOLS_KEY = 'showTerrainSymbols';

const _TERRAIN_CHECKS_KEY = 'showTerrainMismatches';

const _TOOLBAR_KEY = 'showToolbar';

const _LEFT_PANEL_KEY = 'showLeftPanel';

const _STATUS_BAR_KEY = 'showStatusBar';

/** Remember an on/off setting in this browser. */
function _store(key: string, show: boolean): void {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, String(show)); } catch { /* not stored */ }
}

const _REGIONS_KEY = 'showRegions';

/** A remembered on/off setting (on unless stored as off). */
/** A shape being moved, turned or reshaped: its corners now, and for a copy of a floor plan its fields. */
export interface ShapeDrag { id: number; points: MapPoint[]; copy?: CopyFields }

/** What a click does in the Shapes tool: select and edit shapes, draw a new one, or place a copy of a floor plan. */
export type ShapeMode = 'select' | 'polygon' | 'rectangle' | 'floorplan';

const _SHAPE_TYPE_KEY = 'newShapeType';
const _LOCATION_KIND_KEY = 'newLocationKind';
const _ROLL_SEED_KEY = 'sampleRollSeed';

/** A remembered text setting, or `fallback` when none is stored. */
function _storedText(key: string, fallback: string): string {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function _stored(key: string): boolean {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(key) !== 'false';
  } catch {
    return true;
  }
}

/**
 * A remembered on/off setting that replaced an older one: until it's set, it follows the
 * older setting (#82: someone who hid all roads and rivers still sees none from other maps).
 */
function _storedOr(key: string, olderKey: string): boolean {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(key) === null) return _stored(olderKey);
  } catch { /* fall through */ }
  return _stored(key);
}

// The Show panel's groups (#82): what's drawn from the maps above and below the open one
const _ABOVE_KEY = 'showMapsAbove';
const _BELOW_KEY = 'showMapsBelow';
const _LINES_ABOVE_KEY = 'showRoadsRiversAbove';
const _LINES_BELOW_KEY = 'showRoadsRiversBelow';
const _REGIONS_ABOVE_KEY = 'showRegionsAbove';
const _REGIONS_BELOW_KEY = 'showRegionsBelow';
const _SHAPES_ABOVE_KEY = 'showShapesAbove';
const _SHAPES_BELOW_KEY = 'showShapesBelow';
const _FOOTPRINTS_KEY = 'showFootprints';
const _CHILD_HEIGHTS_KEY = 'showChildHeights';

function _storedPalette(): boolean {
  return _stored(_PALETTE_KEY);
}

export interface ViewStore {
  /** The tool panel (right) visible (remembered in this browser). */
  showPalette: boolean;
  setShowPalette: (show: boolean) => void;
  /** The toolbar (top) visible (remembered in this browser). */
  showToolbar: boolean;
  setShowToolbar: (show: boolean) => void;
  /** The left panel visible on a wide screen (remembered in this browser); narrow screens open it from ☰. */
  showLeftPanel: boolean;
  setShowLeftPanel: (show: boolean) => void;
  /** The status bar (bottom) visible (remembered in this browser). */
  showStatusBar: boolean;
  setShowStatusBar: (show: boolean) => void;
  terrainMode: TerrainMode;
  setTerrainMode: (mode: TerrainMode) => void;
  waterMode: WaterToolMode;
  setWaterMode: (mode: WaterToolMode) => void;
  /** Map-pixel point shown in the inspector, or null when it's closed. */
  inspected: MapPoint | null;
  setInspected: (pos: MapPoint | null) => void;
  /** Object ID of the water body being edited in the Water tool's Lakes mode. */
  selectedWaterId: number | null;
  setSelectedWaterId: (id: number | null) => void;
  /** Water tool, Rivers mode, "Convert to River": the next click on a Flow stream makes it a drawn river. */
  convertingStream: boolean;
  setConvertingStream: (on: boolean) => void;
  /** What the last Convert to River click did (shown in the Water panel), '' for nothing. */
  streamNote: string;
  setStreamNote: (note: string) => void;
  /** Object ID of the spot height being edited in the Height tool's Spot mode. */
  selectedSpotId: number | null;
  setSelectedSpotId: (id: number | null) => void;
  /** Object ID of the point selected with the Points tool. */
  selectedObjectId: number | null;
  setSelectedObjectId: (id: number | null) => void;
  /** Points tool: the world origin (#9) where it is being dragged to, before it's committed. */
  originDrag: MapPoint | null;
  setOriginDrag: (pos: MapPoint | null) => void;
  /**
   * Points tool: the point being dragged and where it is now (map pixels; a location's
   * centre), or being turned (its facing, degrees), or null.
   */
  pointDrag: { id: number; x: number; y: number; facing?: number } | null;
  setPointDrag: (drag: { id: number; x: number; y: number; facing?: number } | null) => void;
  /** Points tool (#85): the kind new points get ('' for a plain point). Remembered in this browser. */
  newLocationKind: string;
  setNewLocationKind: (kind: string) => void;
  /**
   * Points tool (#85): a sample roll, one possible furnishing by the default chooser. When on,
   * the locations it doesn't use are drawn faded. `roll`: which roll of the seed (1 = the
   * first); turning it on or changing the seed starts again at 1. The seed is remembered in
   * this browser.
   */
  sampleRoll: { on: boolean; seed: string; roll: number };
  setSampleRoll: (change: Partial<{ on: boolean; seed: string; roll: number }>) => void;
  /**
   * Height tool, Contour mode: the selected contour (its point is `selectedPoint`). The
   * contour being drawn and a point being dragged use `draftLine` and `dragPoints`.
   */
  selectedContourId: number | null;
  selectContour: (id: number | null, point?: number | null) => void;
  /** Height tool, Ceiling mode: the selected ceiling object (its point is `selectedPoint`). Drawing uses `draftLine` and `dragPoints`. */
  selectedCeilingId: number | null;
  selectCeiling: (id: number | null, point?: number | null) => void;
  /** Regions tool (#10): the selected region (its point is `selectedPoint`). Drawing uses `draftLine` and `dragPoints`. */
  selectedRegionId: number | null;
  selectRegion: (id: number | null, point?: number | null) => void;
  /**
   * Shapes tool (#63): the selected shape (its corner is `selectedPoint`), what a click
   * does (select and edit, or draw a polygon or rectangle), and the type new shapes get
   * (remembered in this browser). Drawing a polygon uses `draftLine`.
   */
  selectedShapeId: number | null;
  selectShape: (id: number | null, point?: number | null) => void;
  shapeMode: ShapeMode;
  setShapeMode: (mode: ShapeMode) => void;
  newShapeType: string;
  setNewShapeType: (type: string) => void;
  /** Shapes tool: a shape being moved, turned or reshaped, as it is now (map pixels), or null. */
  shapeDrag: ShapeDrag | null;
  setShapeDrag: (drag: ShapeDrag | null) => void;
  /** Shapes tool, Floor plan mode (#86): the plan a click places ('' or a plan that's gone: the first). */
  placingPlan: string;
  setPlacingPlan: (plan: string) => void;
  /** The map the open floor plan level was opened from, for the way back (status bar). */
  levelOpenedFrom: { map: string; worldSet: string } | null;
  setLevelOpenedFrom: (from: { map: string; worldSet: string } | null) => void;
  /**
   * The open floor plan level is shown mirrored (#108). Set as maps are opened, to match the copy
   * a plan was opened from (utils/navigation.ts), and by the Shapes panel's switch. It means
   * nothing on other maps: ask `planShownMirrored`.
   */
  planMirrored: boolean;
  setPlanMirrored: (mirrored: boolean) => void;
  /** The "Regions" toggle: region outlines and names (always shown in the Regions tool). Remembered in this browser. */
  showRegions: boolean;
  setShowRegions: (show: boolean) => void;
  /** Line drawing (Roads, Water → Rivers): the selected line and point (index), the line being drawn, and the class for new lines. */
  selectedLineId: number | null;
  selectedPoint: number | null;
  selectLine: (id: number | null, point?: number | null) => void;
  draftLine: MapPoint[] | null;
  setDraftLine: (points: MapPoint[] | null) => void;
  /** While a point is dragged: the line's points as they'd be, before the change is committed. */
  dragPoints: MapPoint[] | null;
  setDragPoints: (points: MapPoint[] | null) => void;
  /** The class for new lines, per kind: roads (Roads tool) and waterways (Water tool). */
  newLineClass: Record<LineKind, string>;
  setNewLineClass: (kind: LineKind, id: string) => void;
  /** A line or shape from another map, selected in the tool for it: "<map>#<id>". Selecting a shape of this map clears it. */
  selectedGhost: string | null;
  setSelectedGhost: (key: string | null) => void;
  /** Show → This map → Roads & rivers: this map's lines (those on shown layers). Remembered in this browser. */
  showLines: boolean;
  setShowLines: (show: boolean) => void;
  /**
   * Show → Maps above and Maps below: each group's checkbox (#82). Off hides the group's
   * rows without changing them. Remembered in this browser, like each row.
   */
  showAbove: boolean;
  setShowAbove: (show: boolean) => void;
  showBelow: boolean;
  setShowBelow: (show: boolean) => void;
  /** Maps above → Roads & rivers: ancestors' lines, faded. */
  showLinesAbove: boolean;
  setShowLinesAbove: (show: boolean) => void;
  /** Maps above / Maps below → Regions: those maps' named regions. Start from `showRegions`. */
  showRegionsAbove: boolean;
  setShowRegionsAbove: (show: boolean) => void;
  showRegionsBelow: boolean;
  setShowRegionsBelow: (show: boolean) => void;
  /** Maps above / Maps below → Shapes: those maps' buildings, fields and other shapes. */
  showShapesAbove: boolean;
  setShowShapesAbove: (show: boolean) => void;
  showShapesBelow: boolean;
  setShowShapesBelow: (show: boolean) => void;
  /** Maps below → Roads & rivers: descendants' lines, faded. */
  showLinesBelow: boolean;
  setShowLinesBelow: (show: boolean) => void;
  /** Maps below → Footprints: child maps' outlines; off, they're neither drawn nor clicked (#69). */
  showFootprints: boolean;
  setShowFootprints: (show: boolean) => void;
  /** Maps below → Elevation: child maps' heights inside their footprints. */
  showChildHeights: boolean;
  setShowChildHeights: (show: boolean) => void;
  /** The "Terrain symbols" toggle: symbols on color-only terrain tiles. Remembered in this browser. */
  showSymbols: boolean;
  setShowSymbols: (show: boolean) => void;
  /** The "Terrain vs. child maps" toggle: outlines on cells that disagree with child maps. Remembered in this browser. */
  showTerrainChecks: boolean;
  setShowTerrainChecks: (show: boolean) => void;
  /** A map to open, asked for by a panel (the canvas handles unsaved changes first). */
  openMapRequest: OpenTarget | null;
  /**
   * A panel asked to centre the map on this map-pixel point (e.g. an item picked from a
   * list); the canvas pans there, keeping the zoom, and clears it.
   */
  centreRequest: MapPoint | null;
  requestCentre: (pos: MapPoint | null) => void;
  requestOpenMap: (name: string | null, mirrored?: boolean) => void;
  /** The road and river classes dialog is open. */
  lineClassesOpen: boolean;
  setLineClassesOpen: (open: boolean) => void;
  /** The prop kinds dialog is open (#85). */
  propKindsOpen: boolean;
  setPropKindsOpen: (open: boolean) => void;
}

export const useViewStore = create<ViewStore>((set) => ({
  showPalette: _storedPalette(),
  setShowPalette: (show) => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(_PALETTE_KEY, String(show)); } catch { /* not stored */ }
    set({ showPalette: show });
  },
  showToolbar: _stored(_TOOLBAR_KEY),
  setShowToolbar: (show) => { _store(_TOOLBAR_KEY, show); set({ showToolbar: show }); },
  showLeftPanel: _stored(_LEFT_PANEL_KEY),
  setShowLeftPanel: (show) => { _store(_LEFT_PANEL_KEY, show); set({ showLeftPanel: show }); },
  showStatusBar: _stored(_STATUS_BAR_KEY),
  setShowStatusBar: (show) => { _store(_STATUS_BAR_KEY, show); set({ showStatusBar: show }); },
  terrainMode: 'paint',
  setTerrainMode: (mode) => set({ terrainMode: mode }),
  waterMode: 'lakes',
  setWaterMode: (mode) => set({ waterMode: mode }),
  inspected: null,
  setInspected: (pos) => set({ inspected: pos }),
  selectedWaterId: null,
  setSelectedWaterId: (id) => set({ selectedWaterId: id }),
  convertingStream: false,
  setConvertingStream: (on) => set({ convertingStream: on }),
  streamNote: '',
  setStreamNote: (note) => set({ streamNote: note }),
  selectedSpotId: null,
  setSelectedSpotId: (id) => set({ selectedSpotId: id }),
  selectedObjectId: null,
  setSelectedObjectId: (id) => set({ selectedObjectId: id }),
  originDrag: null,
  setOriginDrag: (pos) => set({ originDrag: pos }),
  pointDrag: null,
  setPointDrag: (drag) => set({ pointDrag: drag }),
  newLocationKind: _storedText(_LOCATION_KIND_KEY, ''),
  sampleRoll: { on: false, seed: _storedText(_ROLL_SEED_KEY, '1'), roll: 1 },
  setSampleRoll: (change) => {
    if (change.seed !== undefined) {
      try { if (typeof localStorage !== 'undefined') localStorage.setItem(_ROLL_SEED_KEY, change.seed); } catch { /* not stored */ }
    }
    set((s) => {
      const next = { ...s.sampleRoll, ...change };
      // Turning it on, or a new seed, starts the seed's rolls again
      if (change.on === true || (change.seed !== undefined && change.seed !== s.sampleRoll.seed)) next.roll = 1;
      next.roll = Math.max(1, Math.floor(next.roll));
      return { sampleRoll: next };
    });
  },
  setNewLocationKind: (kind) => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(_LOCATION_KIND_KEY, kind); } catch { /* not stored */ }
    set({ newLocationKind: kind });
  },
  selectedContourId: null,
  selectContour: (id, point = null) => set({ selectedContourId: id, selectedPoint: id === null ? null : point }),
  selectedCeilingId: null,
  selectCeiling: (id, point = null) => set({ selectedCeilingId: id, selectedPoint: id === null ? null : point }),
  selectedRegionId: null,
  selectRegion: (id, point = null) => set({ selectedRegionId: id, selectedPoint: id === null ? null : point }),
  selectedShapeId: null,
  selectShape: (id, point = null) => set({ selectedGhost: null, selectedShapeId: id, selectedPoint: id === null ? null : point }),
  shapeMode: 'select',
  setShapeMode: (mode) => set({ shapeMode: mode }),
  newShapeType: _storedText(_SHAPE_TYPE_KEY, 'house'),
  setNewShapeType: (type) => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(_SHAPE_TYPE_KEY, type); } catch { /* not stored */ }
    set({ newShapeType: type });
  },
  shapeDrag: null,
  setShapeDrag: (drag) => set({ shapeDrag: drag }),
  placingPlan: '',
  setPlacingPlan: (plan) => set({ placingPlan: plan }),
  levelOpenedFrom: null,
  setLevelOpenedFrom: (from) => set({ levelOpenedFrom: from }),
  planMirrored: false,
  setPlanMirrored: (mirrored) => set({ planMirrored: mirrored }),
  showRegions: _stored(_REGIONS_KEY),
  setShowRegions: (show) => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(_REGIONS_KEY, String(show)); } catch { /* not stored */ }
    set({ showRegions: show });
  },
  selectedLineId: null,
  selectedPoint: null,
  selectLine: (id, point = null) => set({ selectedLineId: id, selectedPoint: id === null ? null : point }),
  draftLine: null,
  setDraftLine: (points) => set({ draftLine: points }),
  dragPoints: null,
  setDragPoints: (points) => set({ dragPoints: points }),
  newLineClass: { road: 'minor-road', water: 'river' },
  setNewLineClass: (kind, id) => set((s) => ({ newLineClass: { ...s.newLineClass, [kind]: id } })),
  selectedGhost: null,
  setSelectedGhost: (key) => set({ selectedGhost: key }),
  showLines: _stored(_LINES_KEY),
  setShowLines: (show) => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(_LINES_KEY, String(show)); } catch { /* not stored */ }
    set({ showLines: show });
  },
  showAbove: _stored(_ABOVE_KEY),
  setShowAbove: (show) => { _store(_ABOVE_KEY, show); set({ showAbove: show }); },
  showBelow: _stored(_BELOW_KEY),
  setShowBelow: (show) => { _store(_BELOW_KEY, show); set({ showBelow: show }); },
  showLinesAbove: _storedOr(_LINES_ABOVE_KEY, _LINES_KEY),
  setShowLinesAbove: (show) => { _store(_LINES_ABOVE_KEY, show); set({ showLinesAbove: show }); },
  showRegionsAbove: _storedOr(_REGIONS_ABOVE_KEY, _REGIONS_KEY),
  setShowRegionsAbove: (show) => { _store(_REGIONS_ABOVE_KEY, show); set({ showRegionsAbove: show }); },
  showRegionsBelow: _storedOr(_REGIONS_BELOW_KEY, _REGIONS_KEY),
  setShowRegionsBelow: (show) => { _store(_REGIONS_BELOW_KEY, show); set({ showRegionsBelow: show }); },
  showShapesAbove: _stored(_SHAPES_ABOVE_KEY),
  setShowShapesAbove: (show) => { _store(_SHAPES_ABOVE_KEY, show); set({ showShapesAbove: show }); },
  showShapesBelow: _stored(_SHAPES_BELOW_KEY),
  setShowShapesBelow: (show) => { _store(_SHAPES_BELOW_KEY, show); set({ showShapesBelow: show }); },
  showLinesBelow: _storedOr(_LINES_BELOW_KEY, _LINES_KEY),
  setShowLinesBelow: (show) => { _store(_LINES_BELOW_KEY, show); set({ showLinesBelow: show }); },
  showFootprints: _stored(_FOOTPRINTS_KEY),
  setShowFootprints: (show) => { _store(_FOOTPRINTS_KEY, show); set({ showFootprints: show }); },
  showChildHeights: _stored(_CHILD_HEIGHTS_KEY),
  setShowChildHeights: (show) => { _store(_CHILD_HEIGHTS_KEY, show); set({ showChildHeights: show }); },
  showSymbols: _stored(_SYMBOLS_KEY),
  setShowSymbols: (show) => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(_SYMBOLS_KEY, String(show)); } catch { /* not stored */ }
    set({ showSymbols: show });
  },
  showTerrainChecks: _stored(_TERRAIN_CHECKS_KEY),
  setShowTerrainChecks: (show) => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(_TERRAIN_CHECKS_KEY, String(show)); } catch { /* not stored */ }
    set({ showTerrainChecks: show });
  },
  openMapRequest: null,
  centreRequest: null,
  requestCentre: (pos) => set({ centreRequest: pos }),
  requestOpenMap: (name, mirrored) => set({ openMapRequest: name === null ? null : { name, mirrored } }),
  lineClassesOpen: false,
  setLineClassesOpen: (open) => set({ lineClassesOpen: open }),
  propKindsOpen: false,
  setPropKindsOpen: (open) => set({ propKindsOpen: open }),
}));

/** Whether the open map `mapName` is shown mirrored, which only floor plan levels are (#108). */
export function planShownMirrored(s: Pick<ViewStore, 'planMirrored'>, mapName: string): boolean {
  return s.planMirrored && parseLevelMapName(mapName) !== null;
}

/** What the Show panel's settings draw from other maps, after its group checkboxes (#82). */
export interface ShownOverlays {
  lines: LinesShown;
  /** Regions of the maps above and below. */
  regions: { above: boolean; below: boolean };
  /** Shapes of the maps above and below. */
  shapes: { above: boolean; below: boolean };
  footprints: boolean;
  childHeights: boolean;
  terrainChecks: boolean;
}

/** The overlays shown: a row of Maps above or Maps below counts only while its group is on. */
export function shownOverlays(s: Pick<ViewStore,
  'showRegionsAbove' | 'showRegionsBelow' | 'showShapesAbove' | 'showShapesBelow' | 'showLines' | 'showAbove' | 'showBelow' | 'showLinesAbove' | 'showLinesBelow' | 'showFootprints' | 'showChildHeights' | 'showTerrainChecks'>,
): ShownOverlays {
  return {
    lines: { here: s.showLines, above: s.showAbove && s.showLinesAbove, below: s.showBelow && s.showLinesBelow },
    regions: { above: s.showAbove && s.showRegionsAbove, below: s.showBelow && s.showRegionsBelow },
    shapes: { above: s.showAbove && s.showShapesAbove, below: s.showBelow && s.showShapesBelow },
    footprints: s.showBelow && s.showFootprints,
    childHeights: s.showBelow && s.showChildHeights,
    terrainChecks: s.showBelow && s.showTerrainChecks,
  };
}
