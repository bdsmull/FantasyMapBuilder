import React, { useState, useEffect, useRef } from 'react';
import { useWorldSetStore } from '../../store/worldSetStore';
import { useMapStore } from '../../store/mapStore';
import { activateWorldSet, navigateToMap, openWorldSet } from '../../utils/navigation';
import { ImportDialog } from './ImportDialog';
import { NewMapDialog } from './NewMapDialog';
import { ZLevelRows } from '../ZLevelRows';
import { removeFromWorldSet } from '../../utils/removeMap';
import { placeOnNewParent, withMapsAbove } from '../../utils/newParent';
import type { NewParentPlace } from '../../utils/newParent';
import {
  listWorldSets,
  saveWorldSet as apiSaveWorldSet,
  deleteWorldSet,
  getMap,
  listMaps,
  saveMap,
  importMapset,
  mapsetDownloadUrl,
} from '../../api/client';
import {
  MAP_SCALE_BY_ID, MAP_SCALES, DEFAULT_UNIT_SYSTEM,
  scaleLabel, resolveUnits, resolveMetersPerUnit, defaultScaleForShape,
} from '../../data/mapScales';
import type { UnitSystem } from '../../data/mapScales';
import { childRect, detectRectOverlaps, mapsBelow } from '../../utils/worldSetUtils';
import type { RectNode } from '../../utils/worldSetUtils';
import { wrapsX } from '../../utils/worldWrap';
import { applyFill, fillFromParent, isBlank } from '../../utils/terrainFill';
import type { TerrainFill } from '../../utils/terrainFill';
import { readMaps } from '../../store/mapReads';
import { childToParent } from '../../utils/crossScale';
import type { WorldSet, WorldSetNode } from '../../types/worldSet';
import { WORLD_SET_VERSION } from '../../types/worldSet';
import type { TmjMap } from '../../types/tmj';
import { ValueField } from '../SpotHeightControls';
import { formatHeight, parseHeightToCm } from '../../utils/heightGrid';
import { DEFAULT_SLAB_CM } from '../../utils/ceilings';
import { closeOnBackdrop } from '../../utils/backdrop';

interface Props {
  onClose: () => void;
  /** Initial view to open the dialog at. Default: 'list'. */
  initialView?: 'list' | 'nodes' | 'configure';
  /** When opening in configure view, pre-select this parent map. */
  initialParentMapName?: string | null;
  /**
   * When set, configure view operates in EDIT mode for the named existing node:
   * the form pre-populates from the node's current values, the Map select is
   * disabled (identity is fixed), and submit calls updateNode() instead of addNode().
   */
  initialMapName?: string;
  /** Pre-seed anchor col/row from a canvas right-click cell (Plan 7-02). */
  initialAnchor?: { col: number; row: number };
  /** When true, hides (not disables) the Parent field in configure view (Plan 7-02). */
  hideParent?: boolean;
  /** After a new world set is created: close and start a new map in it. */
  onNewMap?: () => void;
}

export const WorldSetDialog: React.FC<Props> = ({
  onClose, initialView, initialParentMapName, initialMapName,
  initialAnchor, hideParent, onNewMap,
}) => {
  type View = 'list' | 'nodes' | 'configure';
  const [view, setView] = useState<View>(initialView ?? 'list');
  const [worldSets, setWorldSets] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // .mapset import waiting for a new name because its world set name is taken
  const [importConflict, setImportConflict] = useState<{ file: File; message: string } | null>(null);
  const [importName, setImportName] = useState('');
  const [notice, setNotice] = useState('');
  const [showImportMap, setShowImportMap] = useState(false);
  // "Create new map…" in configure view. The New Map dialog opens on top of this one; the new
  // map is then placed with this form's settings and opened (see handleMapCreated).
  const [showNewMap, setShowNewMap] = useState(false);

  // Cached TmjMap data for any map referenced by the active world set.
  // Keyed by mapName. Loaded lazily when entering nodes view.
  const [mapDataCache, setMapDataCache] = useState<Record<string, TmjMap>>({});

  // Configure-view state
  const [allMaps, setAllMaps] = useState<string[]>([]);
  const [selectedMap, setSelectedMap] = useState('');
  const [selectedMapData, setSelectedMapData] = useState<TmjMap | null>(null);
  const [parentMapName, setParentMapName] = useState<string | null>(
    initialParentMapName ?? null,
  );
  const [anchorCol, setAnchorCol] = useState(initialAnchor?.col ?? 0);
  const [anchorRow, setAnchorRow] = useState(initialAnchor?.row ?? 0);
  const [z, setZ] = useState(0);
  const [zLabel, setZLabel] = useState('');
  const [chosenScale, setChosenScale] = useState(defaultScaleForShape('tile'));
  const [warnings, setWarnings] = useState<string[]>([]);
  // Edit mode, with another parent chosen: where the map is on it now, or why that isn't known
  const [newPlace, setNewPlace] = useState<NewParentPlace | null>(null);
  const [placing, setPlacing] = useState(false);
  const parentPick = useRef(0);

  const {
    activeWorldSetName,
    activeWorldSet,
    addNode,
    moveNode,
    updateNode,
    setUnits,
    setFloorSlab,
    saveWorldSet,
  } = useWorldSetStore();
  const worldSetUnits: UnitSystem = activeWorldSet?.units ?? DEFAULT_UNIT_SYSTEM;

  useEffect(() => {
    listWorldSets().then(setWorldSets).catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    if (view !== 'nodes' || !activeWorldSet) return;
    const namesToFetch = activeWorldSet.nodes
      .map((n) => n.mapName)
      .filter((name) => !(name in mapDataCache));
    if (namesToFetch.length === 0) return;
    readMaps(activeWorldSetName ?? '', namesToFetch).then((maps) => setMapDataCache((prev) => ({ ...prev, ...Object.fromEntries(maps) })));
  }, [view, activeWorldSet]);

  useEffect(() => {
    if (view !== 'configure') return;
    if (allMaps.length > 0 || !activeWorldSetName) return;
    // Every map in the world set's folder, placed or not
    listMaps(activeWorldSetName).then(setAllMaps).catch((e) => setError(String(e)));
  }, [view]);

  // Edit-mode pre-population: when initialMapName is set on mount, fetch its
  // TmjMap and seed all configure form fields from the existing node.
  useEffect(() => {
    if (!initialMapName || !activeWorldSet) return;
    const existing = activeWorldSet.nodes.find((n) => n.mapName === initialMapName);
    if (!existing) return;
    setSelectedMap(initialMapName);
    setParentMapName(existing.parentMapName);
    setAnchorCol(existing.parentAnchor?.col ?? 0);
    setAnchorRow(existing.parentAnchor?.row ?? 0);
    setZ(existing.z);
    setZLabel(existing.zLabel ?? '');
    // Fetch TmjMap for needsScale derivation and any future scale UI
    getMap(activeWorldSetName ?? '', initialMapName)
      .then((data) => setSelectedMapData(data))
      .catch((e) => setError(String(e)));
    // Intentionally only on initial mount per dialog instance — Pitfall 5 requires
    // callers to pass a `key` prop to remount when reopening for a different node.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Choose a parent. A placed map given another one starts at the same place in the world on it. */
  const handleParentChange = async (to: string | null) => {
    const pick = ++parentPick.current;
    setParentMapName(to);
    setNewPlace(null);
    setPlacing(false);
    const nodes = activeWorldSet?.nodes ?? [];
    const node = nodes.find((n) => n.mapName === initialMapName);
    if (!node?.parentMapName || !to) return;
    if (to === node.parentMapName) {
      setAnchorCol(node.parentAnchor?.col ?? 0);
      setAnchorRow(node.parentAnchor?.row ?? 0);
      return;
    }
    setPlacing(true);
    const maps = await readMaps(activeWorldSetName ?? '', withMapsAbove(nodes, [node.mapName, to]));
    if (pick !== parentPick.current) return; // another parent was chosen meanwhile
    const place = placeOnNewParent(node.mapName, to, nodes, (name) => {
      const map = maps.get(name), mpu = map && resolveMetersPerUnit(map, worldSetUnits);
      return map && mpu ? { map, mpu } : undefined;
    });
    const parent = maps.get(to);
    const anchor = 'anchor' in place ? place.anchor : { col: Math.floor((parent?.width ?? 0) / 2), row: Math.floor((parent?.height ?? 0) / 2) };
    setAnchorCol(anchor.col);
    setAnchorRow(anchor.row);
    setNewPlace(place);
    setPlacing(false);
  };

  /** The fine position that goes with the form's anchor cell: the map's own on its parent, or the one worked out for a new one. */
  const offsetOnParent = () => {
    const existing = activeWorldSet?.nodes.find((n) => n.mapName === initialMapName);
    const [anchor, offset] = existing?.parentMapName === parentMapName ? [existing.parentAnchor, existing.parentOffset]
      : newPlace && 'anchor' in newPlace ? [newPlace.anchor, newPlace.offset] : [null, null];
    return anchor?.col === anchorCol && anchor.row === anchorRow ? offset ?? null : null;
  };

  /** Open a world set (its top map) and close the dialog. */
  const handleSelect = async (name: string) => {
    try {
      await openWorldSet(name);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  /** Manage a world set's maps and settings (opening it too). */
  const handleManage = async (name: string) => {
    try {
      await openWorldSet(name);
      // Cached map data and map lists belong to the previous world set
      setMapDataCache({});
      setAllMaps([]);
      setError('');
      setView('nodes');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) { setError('Name is required'); return; }
    if (worldSets.includes(name)) { setError('A world set with that name already exists'); return; }
    setLoading(true);
    setError('');
    try {
      const ws: WorldSet = { name, version: WORLD_SET_VERSION, units: DEFAULT_UNIT_SYSTEM, nodes: [] };
      await apiSaveWorldSet(name, ws);
      const updated = await listWorldSets();
      setWorldSets(updated);
      await activateWorldSet(name);
      setNewName('');
      // A new world set has no maps: go straight on to making its first one
      if (onNewMap) onNewMap();
      else onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteClick = (name: string) => {
    setConfirmDelete(name);
  };

  const handleConfirmDelete = async () => {
    if (confirmDelete === null) return;
    const { mapData, mapName, mapWorldSet, isDirty } = useMapStore.getState();
    if (mapData && mapWorldSet === confirmDelete && isDirty) {
      setError(`"${mapName}" in this world set has unsaved changes. Save or close it first.`);
      return;
    }
    setLoading(true);
    setError('');
    try {
      await deleteWorldSet(confirmDelete);
      const updated = await listWorldSets();
      setWorldSets(updated);
      if (confirmDelete === activeWorldSetName) await activateWorldSet(null);
      // Its maps are gone (moved to .trash), so a map open from it can't stay open
      if (mapData && mapWorldSet === confirmDelete) useMapStore.getState().closeMap();
      setConfirmDelete(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  const handleCancelDelete = () => {
    setConfirmDelete(null);
  };

  const runImport = async (file: File, name?: string) => {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const result = await importMapset(file, name);
      if (!result.ok) {
        setImportConflict({ file, message: result.conflict });
        setImportName(`${name || file.name.replace(/.mapset$/i, '')} copy`);
        return;
      }
      setImportConflict(null);
      setWorldSets(await listWorldSets());
      const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
      const plans = result.floorPlans?.length ?? 0;
      setNotice(`Imported "${result.imported}" (${count(result.maps.length, 'map')}${plans ? `, ${count(plans, 'floor plan')}` : ''}).`);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    if (file) runImport(file);
  };

  const nodeScaleLabel = (mapName: string): string => {
    const data = mapDataCache[mapName];
    if (!data) return '(loading…)';
    if (data.scale && MAP_SCALE_BY_ID[data.scale]) {
      return scaleLabel(data.scale, resolveUnits(data, worldSetUnits));
    }
    return data.metersPerUnit ? `${data.metersPerUnit} m/unit` : 'no scale';
  };

  const handleUnitsChange = async (units: UnitSystem) => {
    setLoading(true);
    setError('');
    try {
      setUnits(units);
      await saveWorldSet();
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  // The floor thickness applies as you type: each change is saved after the one before, so
  // the last value typed is the one saved
  const slabSaves = useRef<Promise<void>>(Promise.resolve());
  const handleFloorSlabChange = (meters: number | null) => {
    setError('');
    setFloorSlab(meters);
    slabSaves.current = slabSaves.current.then(() => saveWorldSet()).catch((e) => setError(String(e)));
  };

  const handleRemoveNode = async (mapName: string) => {
    setLoading(true);
    setError('');
    await removeFromWorldSet(mapName);
    setLoading(false);
  };

  const resetConfigureForm = () => {
    setSelectedMap('');
    setSelectedMapData(null);
    setParentMapName(null);
    setAnchorCol(0);
    setAnchorRow(0);
    setZ(0);
    setZLabel('');
    setChosenScale(defaultScaleForShape('tile'));
    setWarnings([]);
    setError('');
  };

  const handleMapSelect = async (mapName: string) => {
    setSelectedMap(mapName);
    setError('');
    if (!mapName) {
      setSelectedMapData(null);
      return;
    }
    try {
      const data = await getMap(activeWorldSetName ?? '', mapName);
      setSelectedMapData(data);
      setChosenScale(defaultScaleForShape(data.orientation === 'hexagonal' ? 'hex' : 'tile'));
    } catch (e) {
      setError(String(e));
      setSelectedMapData(null);
    }
  };

  // Derived state — declared right above the return statement
  /** The maps below the one being edited: none of them can be its parent. */
  const below = initialMapName ? mapsBelow(activeWorldSet?.nodes ?? [], initialMapName) : [];
  const needsScale =
    !!selectedMapData && resolveMetersPerUnit(selectedMapData, worldSetUnits) == null;

  /**
   * Add `mapName` to the world set (or save its changed placement in edit mode) with the
   * form's parent, anchor and Z. True when it's done; otherwise the form shows the error.
   */
  const addNodeFor = async (mapName: string, mapData: TmjMap): Promise<boolean> => {
    const needsScale = resolveMetersPerUnit(mapData, worldSetUnits) == null;
    setLoading(true);
    setError('');
    setWarnings([]);
    try {
      // Step 1 — write the scale back to the map file BEFORE adding node (D-03 sequence).
      // Units are left unset so the map inherits the world set's units.
      let finalMapData = mapData;
      if (needsScale) {
        if (!MAP_SCALE_BY_ID[chosenScale]) {
          setError(`Unknown scale id '${chosenScale}'`);
          return false;
        }
        const { metersPerUnit: _mpu, ...rest } = mapData;
        finalMapData = { ...rest, scale: chosenScale };
        await saveMap(activeWorldSetName ?? '', mapName, finalMapData);
      }

      // Step 2 — client-side warnings (scale inversion + footprint overlap).
      const localWarnings: string[] = [];
      const childMPU = resolveMetersPerUnit(finalMapData, worldSetUnits);
      let parentData: TmjMap | null = null;
      let parentMPU: number | null | undefined = null;

      if (parentMapName !== null && childMPU) {
        // Get parent's TmjMap from cache or fetch.
        let fetched = mapDataCache[parentMapName];
        if (!fetched) {
          fetched = await getMap(activeWorldSetName ?? '', parentMapName);
          const got = fetched;
          setMapDataCache((prev) => ({ ...prev, [parentMapName]: got }));
        }
        parentData = fetched;
        parentMPU = resolveMetersPerUnit(parentData, worldSetUnits);

        if (parentMPU && childMPU >= parentMPU) {
          localWarnings.push(
            `Scale inversion: this map is the same size or larger than its parent.`,
          );
        }

        // Overlap of real areas against existing siblings at same parent + same z.
        if (parentMPU && activeWorldSet) {
          const candidate: RectNode = {
            mapName: mapName,
            z,
            rect: childRect(
              finalMapData.width, finalMapData.height,
              childMPU, parentMPU,
              { col: anchorCol, row: anchorRow },
              offsetOnParent(),
            ),
          };
          const siblings = activeWorldSet.nodes.filter(
            (n) => n.parentMapName === parentMapName && n.z === z && n.parentAnchor !== null,
          );
          const siblingFootprints: RectNode[] = [];
          for (const sib of siblings) {
            const sibData = mapDataCache[sib.mapName];
            if (!sibData) continue;
            const sibMPU = resolveMetersPerUnit(sibData, worldSetUnits);
            if (!sibMPU) continue;
            if (sib.mapName === mapName) continue;
            siblingFootprints.push({
              mapName: sib.mapName,
              z: sib.z,
              rect: childRect(sibData.width, sibData.height, sibMPU, parentMPU, sib.parentAnchor!, sib.parentOffset),
            });
          }
          const overlaps = detectRectOverlaps([candidate, ...siblingFootprints], wrapsX(parentData) ? parentData.width : undefined);
          for (const [a, b] of overlaps) {
            const other = a === mapName ? b : a;
            localWarnings.push(`Footprint overlaps with '${other}' at the same Z level.`);
          }
        }
      }

      // Step 3 — submit: addNode for new nodes, updateNode for edit mode
      if (initialMapName) {
        // Edit mode — updateNode keeps the parent; another parent goes through moveNode, which checks it
        const existing = activeWorldSet?.nodes.find((n) => n.mapName === initialMapName);
        if (!existing) {
          setError(`Node '${initialMapName}' no longer exists`);
          return false;
        }
        const parentChanged = existing.parentMapName !== parentMapName;
        if (parentChanged) {
          const offset = parentMapName ? offsetOnParent() : null;
          const result = moveNode({
            mapName: initialMapName,
            parentMapName,
            parentAnchor: parentMapName ? { col: anchorCol, row: anchorRow } : null,
            ...(offset ? { parentOffset: offset } : {}),
            z,
            zLabel: zLabel.trim() || null,
          });
          if (!result.ok) {
            setError(result.error);
            setWarnings(localWarnings);
            return false;
          }
          const allWarnings = [...localWarnings, ...result.warnings];
          if (allWarnings.length > 0) setWarnings(allWarnings);
        } else {
          updateNode(initialMapName, {
            parentAnchor: parentMapName ? { col: anchorCol, row: anchorRow } : null,
            z,
            zLabel: zLabel.trim() || null,
          });
          if (localWarnings.length > 0) setWarnings(localWarnings);
        }
      } else {
        // Create mode (existing behavior)
        const node: WorldSetNode = {
          mapName: mapName,
          parentMapName,
          parentAnchor: parentMapName ? { col: anchorCol, row: anchorRow } : null,
          z,
          zLabel: zLabel.trim() || null,
        };
        // A blank map added on the ground under a parent starts with the parent's terrain (the open
        // map as the editor has it, unsaved strokes included)
        const editor = useMapStore.getState();
        const isOpen = editor.mapName === mapName && editor.mapWorldSet === activeWorldSetName && !!editor.mapData;
        const target = isOpen ? editor.mapData! : finalMapData;
        let fill: TerrainFill['changes'] = [];
        if (parentData && parentMPU && childMPU && node.parentAnchor && z === 0 && isBlank(target)) {
          fill = fillFromParent(
            parentData, target,
            childToParent(target, childMPU, parentData, parentMPU, node.parentAnchor, null),
          ).changes;
        }
        // Saved before the node is added, so the views that refetch on it see the terrain
        if (fill.length > 0 && !isOpen) {
          await saveMap(activeWorldSetName ?? '', mapName, applyFill(finalMapData, fill));
        }
        const result = addNode(node);
        if (!result.ok) {
          if (fill.length > 0 && !isOpen) await saveMap(activeWorldSetName ?? '', mapName, finalMapData);
          setError(result.error);
          setWarnings(localWarnings); // still surface soft warnings even on hard fail
          return false;
        }
        // The open map: one undo step, saved with it
        if (fill.length > 0 && isOpen) editor.applyTileChanges(fill);
        const allWarnings = [...localWarnings, ...result.warnings];
        if (allWarnings.length > 0) setWarnings(allWarnings);
      }

      // Step 4 — persist.
      await saveWorldSet();
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      setLoading(false);
    }
  };

  /** Add or Save: place the selected map, then close (the hierarchy panel shows the result). */
  const handleAddNode = async () => {
    if (!selectedMap || !selectedMapData) {
      setError('Select a map first');
      return;
    }
    if (await addNodeFor(selectedMap, selectedMapData)) onClose();
  };

  /**
   * A map made with "Create new map…": place it with the form's settings, open it and
   * close the dialogs. If it can't be placed, it stays selected in the form with the error.
   */
  const handleMapCreated = async (name: string) => {
    setAllMaps((prev) => (prev.includes(name) ? prev : [...prev, name].sort()));
    setSelectedMap(name);
    try {
      const data = await getMap(activeWorldSetName ?? '', name);
      setSelectedMapData(data);
      if (!(await addNodeFor(name, data))) return;
      await navigateToMap(name, { saveFirst: false }); // NewMapDialog already asked about unsaved changes
      onClose();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="dialog-backdrop" {...closeOnBackdrop(onClose)}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        {view === 'list' && (
          <>
            <div className="dialog-title">World Sets</div>
            <div className="dialog-section-label">World Sets</div>
            {worldSets.length === 0 ? (
              <p style={{ color: '#888', margin: '8px 0' }}>No world sets found.</p>
            ) : (
              <ul className="map-list">
                {worldSets.map((name) => (
                  <li
                    key={name}
                    className="map-list-item"
                    onClick={() => handleSelect(name)}
                  >
                    <span>{name}</span>
                    <button
                      className="btn-secondary"
                      onClick={(e) => { e.stopPropagation(); handleManage(name); }}
                      disabled={loading}
                      title="Units, floor thickness, and the maps in it: add, import, remove"
                      style={{ marginLeft: 'auto', marginRight: 8 }}
                    >
                      Manage…
                    </button>
                    <a
                      href={mapsetDownloadUrl(name)}
                      download={`${name}.mapset`}
                      onClick={(e) => e.stopPropagation()}
                      className="download-link"
                      title="Export as .mapset"
                      style={{ marginRight: 8 }}
                    >
                      Export
                    </a>
                    <button
                      className="btn-danger"
                      onClick={(e) => { e.stopPropagation(); handleDeleteClick(name); }}
                      disabled={loading}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="dialog-row" style={{ marginTop: 16 }}>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="new-world-set"
                disabled={loading}
              />
              <button
                className="btn-primary"
                onClick={handleCreate}
                disabled={!newName.trim() || loading}
              >
                {loading ? 'Creating…' : 'Create'}
              </button>
            </div>
            <div className="dialog-row">
              <label className="btn-secondary" style={{ cursor: loading ? 'default' : 'pointer' }}>
                Import .mapset…
                <input
                  type="file"
                  accept=".mapset,.zip"
                  onChange={handleImportFile}
                  disabled={loading}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
            {importConflict && (
              <div className="dialog-warn">
                <p>{importConflict.message}. Import it under another name:</p>
                <div className="dialog-row">
                  <input
                    type="text"
                    value={importName}
                    onChange={(e) => setImportName(e.target.value)}
                    disabled={loading}
                  />
                </div>
                <div className="dialog-buttons">
                  <button onClick={() => setImportConflict(null)} disabled={loading}>Cancel</button>
                  <button
                    className="btn-primary"
                    onClick={() => runImport(importConflict.file, importName.trim())}
                    disabled={!importName.trim() || loading}
                  >
                    {loading ? 'Importing…' : 'Import'}
                  </button>
                </div>
              </div>
            )}
            {notice && <div style={{ color: '#8c8', margin: '8px 0' }}>{notice}</div>}
            {confirmDelete && (
              <div className="dialog-warn">
                <p>Delete '{confirmDelete}' and all of its maps? The folder is moved to the data folder's .trash, where it can be recovered by hand.</p>
                <div className="dialog-buttons">
                  <button onClick={handleCancelDelete}>Cancel</button>
                  <button className="btn-danger" onClick={handleConfirmDelete} disabled={loading}>
                    {loading ? 'Deleting…' : 'Yes, delete'}
                  </button>
                </div>
              </div>
            )}
            {error && <div className="dialog-error">{error}</div>}
            <div className="dialog-buttons">
              <button onClick={onClose}>Close</button>
            </div>
          </>
        )}
        {view === 'nodes' && (
          <>
            <div className="dialog-title">World Set: {activeWorldSetName}</div>
            <div className="dialog-row">
              <label>Default units</label>
              <select
                value={worldSetUnits}
                onChange={(e) => handleUnitsChange(e.target.value as UnitSystem)}
                disabled={loading || !activeWorldSet}
                title="Used by maps in this world set that don't set their own units"
              >
                <option value="metric">Metric (m / km)</option>
                <option value="imperial">Imperial (ft / mi)</option>
              </select>
            </div>
            <div className="dialog-row">
              <label>Floor thickness ({worldSetUnits === 'imperial' ? 'ft' : 'm'})</label>
              <ValueField<number | 'unset'>
                value={activeWorldSet?.floorSlabM !== undefined ? Math.round(activeWorldSet.floorSlabM * 100) : 'unset'}
                format={(v) => (v === 'unset' ? '' : formatHeight(v, worldSetUnits).replace(/ (m|ft)$/, '').replace(/,/g, ''))}
                parse={(t) => {
                  if (t.trim() === '') return 'unset';
                  const v = parseHeightToCm(t, worldSetUnits);
                  return v !== null && v >= 0 ? v : null;
                }}
                commit="change"
                width={60}
                title={`Between Z levels: a level's ceiling is the floor above less this. Maps and floor plan levels can set their own (Height tool, Ceiling). Blank: ${formatHeight(DEFAULT_SLAB_CM, worldSetUnits)}.`}
                onChange={(v) => handleFloorSlabChange(v === 'unset' ? null : v / 100)}
              />
              {activeWorldSet?.floorSlabM === undefined && (
                <span style={{ color: '#888', marginLeft: 6 }}>{formatHeight(DEFAULT_SLAB_CM, worldSetUnits)}</span>
              )}
            </div>
            <div className="dialog-section-label">Maps in this world set</div>
            {!activeWorldSet || activeWorldSet.nodes.length === 0 ? (
              <p style={{ color: '#888', margin: '8px 0' }}>No maps added yet.</p>
            ) : (
              <ul className="map-list">
                {activeWorldSet.nodes.map((node) => (
                  <li key={node.mapName} className="map-list-item">
                    <span>
                      {node.mapName}
                      <span style={{ color: '#888', marginLeft: 8, fontSize: 12 }}>
                        — {nodeScaleLabel(node.mapName)}
                      </span>
                    </span>
                    <button
                      className="btn-danger"
                      onClick={() => handleRemoveNode(node.mapName)}
                      disabled={loading}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {notice && <div style={{ color: '#8c8', margin: '8px 0' }}>{notice}</div>}
            {error && <div className="dialog-error">{error}</div>}
            <div className="dialog-buttons">
              <button className="btn-secondary" onClick={() => { setError(''); setNotice(''); setView('list'); }}>All world sets</button>
              <button className="btn-secondary" onClick={() => { setNotice(''); setShowImportMap(true); }} disabled={!activeWorldSetName}>
                Import map…
              </button>
              <button
                className="btn-primary"
                onClick={() => {
                  // Reset configure-view state on entry (per RESEARCH.md Pitfall 6)
                  resetConfigureForm();
                  setNotice('');
                  setView('configure');
                }}
              >
                Add map node
              </button>
              <button onClick={onClose}>Close</button>
            </div>
            {showImportMap && activeWorldSetName && (
              <ImportDialog
                target={activeWorldSetName}
                onClose={() => setShowImportMap(false)}
                onImported={(name) => {
                  setAllMaps([]); // the configure view's map list must include the new map
                  setNotice(`Imported "${name}". It's unplaced: use "Add map node" to place it.`);
                }}
              />
            )}
          </>
        )}
        {view === 'configure' && (
          <>
            <div className="dialog-title">{initialMapName ? 'Edit Map Node' : 'Add Map Node'}</div>

            <div className="dialog-row">
              <label>Map</label>
              <select
                value={selectedMap}
                onChange={(e) => handleMapSelect(e.target.value)}
                disabled={loading || !!initialMapName}
              >
                <option value="">Select a map…</option>
                {allMaps.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>

            {showNewMap && (
              <NewMapDialog
                onClose={() => setShowNewMap(false)}
                onCreated={handleMapCreated}
              />
            )}

            {needsScale && (
              <div className="dialog-row">
                <label>Scale</label>
                <select
                  value={chosenScale}
                  onChange={(e) => setChosenScale(e.target.value)}
                  disabled={loading}
                >
                  {MAP_SCALES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {scaleLabel(s.id, resolveUnits(selectedMapData ?? undefined, worldSetUnits))}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!hideParent && (
              <div className="dialog-row">
                <label>Parent</label>
                <select
                  value={parentMapName ?? ''}
                  onChange={(e) => void handleParentChange(e.target.value || null)}
                  disabled={loading}
                >
                  <option value="">None (root)</option>
                  {(activeWorldSet?.nodes ?? [])
                    .filter((n) => n.mapName !== selectedMap && !below.includes(n.mapName))
                    .map((n) => (
                      <option key={n.mapName} value={n.mapName}>{n.mapName}</option>
                    ))}
                </select>
              </div>
            )}

            {parentMapName !== null && (
              <>
                <div className="dialog-row">
                  <label>Anchor col</label>
                  <input
                    type="number"
                    value={anchorCol}
                    onChange={(e) => setAnchorCol(Number(e.target.value))}
                    disabled={loading}
                  />
                </div>
                <div className="dialog-row">
                  <label>Anchor row</label>
                  <input
                    type="number"
                    value={anchorRow}
                    onChange={(e) => setAnchorRow(Number(e.target.value))}
                    disabled={loading}
                  />
                </div>
              </>
            )}

            {newPlace && ('problem' in newPlace ? (
              <div className="dialog-warn" style={{ maxWidth: 380, margin: '0 0 10px' }}>
                <p>Its place in the world can't be kept: {newPlace.problem}. Choose a position; it's in the middle of the new parent for now.</p>
              </div>
            ) : (
              <p style={{ color: '#888', fontSize: 12, maxWidth: 380 }}>
                {newPlace.anchor.col === anchorCol && newPlace.anchor.row === anchorRow
                  ? 'This is where the map is in the world now, so it stays there.'
                  : `To keep the map where it is in the world, use column ${newPlace.anchor.col}, row ${newPlace.anchor.row}.`}
              </p>
            ))}

            <ZLevelRows z={z} label={zLabel} onZ={setZ} onLabel={setZLabel} disabled={loading} />

            {warnings.length > 0 && (
              <div className="dialog-warn">
                {warnings.map((w, i) => <p key={i}>{w}</p>)}
              </div>
            )}
            {error && <div className="dialog-error">{error}</div>}

            <div className="dialog-buttons">
              <button
                className="btn-secondary"
                onClick={() => {
                  // Opened straight to this form (from a map or the hierarchy panel): Cancel closes
                  if (initialView === 'configure') { onClose(); return; }
                  setError(''); setWarnings([]); setView('nodes');
                }}
                disabled={loading}
              >
                {initialView === 'configure' ? 'Cancel' : 'Back'}
              </button>
              {!initialMapName && (
                <button
                  className="btn-secondary"
                  onClick={() => { setError(''); setShowNewMap(true); }}
                  disabled={loading}
                  title="Make a new map, place it as set above and open it"
                >
                  Create new map…
                </button>
              )}
              <button
                className="btn-primary"
                onClick={handleAddNode}
                disabled={!selectedMap || loading || placing}
              >
                {loading ? 'Saving…' : (initialMapName ? 'Save' : 'Add')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
