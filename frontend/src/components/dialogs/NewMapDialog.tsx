import React, { useState, useEffect } from 'react';
import { useMapStore } from '../../store/mapStore';
import type { TmjMap } from '../../types/tmj';
import { saveMap as apiSaveMap, applyTilesetRefs, builtinTilesetIn, listMaps, listWorldSets, getWorldSet, getMap } from '../../api/client';
import { builtinTilesetsFor } from '../../data/defaultTilesets';
import { useWorldSetStore } from '../../store/worldSetStore';
import { MAP_SCALES, MAP_SCALE_BY_ID, DEFAULT_UNIT_SYSTEM, defaultScaleForShape, resolveMetersPerUnit } from '../../data/mapScales';
import type { UnitSystem } from '../../data/mapScales';
import { UnitsSelect } from './UnitsSelect';
import { blankMap } from '../../utils/blankMap';
import { closeOnBackdrop } from '../../utils/backdrop';
import { childNodeAt, finerScale, viewCentre, withParentTerrain } from '../../utils/newMapPlacement';
import type { WorldSetNode } from '../../types/worldSet';
import { ZLevelRows } from '../ZLevelRows';

interface Props {
  onClose: () => void;
  /**
   * When provided, called with the new map name instead of loadMap (Plan 7-01 chain context).
   * The map is then always created in the active world set.
   */
  onCreated?: (name: string) => void;
  /**
   * Place the new map under this map of the active world set, centred at `at` (map pixels on
   * it); without `at`, in the middle of the view when it's the open map, else in its middle.
   * The dialog's Place under field starts here; without this, at the open map.
   */
  placeUnder?: { parent: string; at?: { x: number; y: number } };
}

export const NewMapDialog: React.FC<Props> = ({ onClose, onCreated, placeUnder }) => {
  const [mapType, setMapType] = useState<'tile' | 'hex'>('tile');
  // Once the user picks a type explicitly, scale changes stop suggesting one.
  const [typeChosen, setTypeChosen] = useState(false);
  const [scale, setScale] = useState(defaultScaleForShape('tile'));
  const [units, setUnits] = useState<UnitSystem | undefined>(undefined);
  const activeWorldSetName = useWorldSetStore((s) => s.activeWorldSetName);
  const activeWorldSetUnits = useWorldSetStore((s) => s.activeWorldSet?.units);
  const setActiveWorldSet = useWorldSetStore((s) => s.setActiveWorldSet);
  // Every map lives in a world set; default to the active one.
  const [worldSetNames, setWorldSetNames] = useState<string[]>([]);
  const [targetWorldSet, setTargetWorldSet] = useState(activeWorldSetName ?? '');
  const [targetUnits, setTargetUnits] = useState<UnitSystem | undefined>(activeWorldSetUnits);
  const worldSetUnits = targetUnits ?? DEFAULT_UNIT_SYSTEM;
  const [name, setName] = useState('');
  const [width, setWidth] = useState(20);
  const [height, setHeight] = useState(15);
  const [tileW, setTileW] = useState(32);
  const [tileH, setTileH] = useState(32);
  const [hexSize, setHexSize] = useState(40);
  const [includeDefault, setIncludeDefault] = useState(true);
  const [dirtyWarn, setDirtyWarn] = useState(false);
  const [error, setError] = useState('');
  // Where it goes in the active world set: under a map ('' = at the top level, not on a map)
  const nodes = useWorldSetStore((s) => s.activeWorldSet?.nodes ?? []);
  const openName = useMapStore((s) => s.mapName);
  const openSet = useMapStore((s) => s.mapWorldSet);
  const [parent, setParent] = useState<string>(() => {
    if (onCreated) return '';
    if (placeUnder) return placeUnder.parent;
    return openSet === activeWorldSetName && nodes.some((n) => n.mapName === openName) ? openName : '';
  });
  const [z, setZ] = useState(0);
  const [zLabel, setZLabel] = useState('');
  const [parentData, setParentData] = useState<TmjMap | null>(null);
  const [scaleChosen, setScaleChosen] = useState(false);
  const placing = !!parent && targetWorldSet === activeWorldSetName;

  // The parent's map, and a scale a step finer than its own to start with
  useEffect(() => {
    setParentData(null);
    if (!parent || !activeWorldSetName) return;
    const open = useMapStore.getState();
    const load = open.mapName === parent && open.mapWorldSet === activeWorldSetName && open.mapData
      ? Promise.resolve(open.mapData) : getMap(activeWorldSetName, parent);
    let live = true;
    load.then((data) => {
      if (!live) return;
      setParentData(data);
      const finer = finerScale(data.scale);
      if (finer && !scaleChosen) {
        setScale(finer);
        if (!typeChosen) setMapType(MAP_SCALE_BY_ID[finer].defaultShape);
      }
    }).catch(() => { if (live) setParentData(null); });
    return () => { live = false; };
  }, [parent, activeWorldSetName]); // eslint-disable-line react-hooks/exhaustive-deps
  const [isCreating, setIsCreating] = useState(false);

  const { loadMap, isDirty, mapName: currentName, saveMapToServer } = useMapStore();

  useEffect(() => {
    listWorldSets()
      .then((names) => {
        setWorldSetNames(names);
        setTargetWorldSet((current) => current || names[0] || '');
      })
      .catch((e) => setError(String(e)));
  }, []);

  // The "World set default" units option reflects the chosen target world set.
  useEffect(() => {
    if (!targetWorldSet) return;
    if (targetWorldSet === activeWorldSetName) { setTargetUnits(activeWorldSetUnits); return; }
    getWorldSet(targetWorldSet).then((ws) => setTargetUnits(ws.units)).catch(() => setTargetUnits(undefined));
  }, [targetWorldSet, activeWorldSetName, activeWorldSetUnits]);

  const doCreate = async () => {
    setIsCreating(true);
    const isHex = mapType === 'hex';
    // The world set's copies of the built-ins, if it has them: shared tilesets, heights and all
    const tilesets: TmjMap['tilesets'] = [];
    if (includeDefault) {
      for (const builtin of builtinTilesetsFor(scale, isHex ? 'hexagonal' : 'orthogonal')) {
        const last = tilesets[tilesets.length - 1];
        const ts = await builtinTilesetIn(targetWorldSet, builtin);
        tilesets.push({ ...ts, firstgid: last ? last.firstgid + last.tilecount : 1 });
      }
    }
    let mapData = blankMap({ scale, units, hex: isHex, width, height, tileW, tileH, hexSize, tilesets });

    // Placed under a map: where it goes, and the parent's terrain to start from
    let node: WorldSetNode | null = null;
    if (!onCreated && placing && parentData && targetWorldSet === activeWorldSetName) {
      const wsUnits = useWorldSetStore.getState().activeWorldSet?.units;
      const open = useMapStore.getState();
      let at = placeUnder?.parent === parent ? placeUnder.at : undefined;
      const canvas = typeof document !== 'undefined' ? document.querySelector('.canvas-area canvas') : null;
      if (!at && open.mapName === parent && canvas) at = viewCentre(open.zoom, open.pan, { width: canvas.clientWidth, height: canvas.clientHeight });
      const childMPU = resolveMetersPerUnit(mapData, wsUnits), parentMPU = resolveMetersPerUnit(parentData, wsUnits);
      node = childNodeAt(name.trim(), mapData, childMPU, parent, parentData, parentMPU, at, { z, zLabel: zLabel.trim() || null });
      mapData = withParentTerrain(mapData, childMPU, node, parentData, parentMPU);
    }

    const mapName = name.trim();
    try {
      if ((await listMaps(targetWorldSet)).includes(mapName)) {
        setError(`A map named "${mapName}" already exists in ${targetWorldSet}`);
        setIsCreating(false);
        return;
      }
      const refs = await apiSaveMap(targetWorldSet, mapName, mapData);
      if (onCreated) {
        onCreated(mapName); // signal caller with new map name; skip loadMap in chain context
      } else {
        // Standard standalone flow. The current map is being replaced (dirty guard
        // already handled), so switching world set here doesn't need to close it.
        if (targetWorldSet !== activeWorldSetName) await setActiveWorldSet(targetWorldSet);
        // Into the world set's hierarchy: under the chosen map, where it was asked for, else at
        // the top level (the first map is the top of the hierarchy)
        const ws = useWorldSetStore.getState();
        if (ws.activeWorldSetName === targetWorldSet) {
          if (node) {
            ws.addNode(node);
          } else {
            ws.addNode({ mapName, parentMapName: null, parentAnchor: null, z: 0, zLabel: null });
          }
          await ws.saveWorldSet();
        }
        loadMap(applyTilesetRefs(mapData, refs), mapName, targetWorldSet);
      }
      onClose();
    } catch (e) {
      setError(String(e));
      setIsCreating(false);
    }
  };

  const handleCreate = () => {
    if (!name.trim()) { setError('Map name is required'); return; }
    if (!targetWorldSet) { setError('Create a world set first (File → World Sets…)'); return; }
    if (placing && !parentData) { setError(`Couldn't read "${parent}" to place the new map on it`); return; }
    // The new map opens in place of the current one (from the World Sets dialog too, once placed)
    if (isDirty && currentName) { setDirtyWarn(true); return; }
    doCreate();
  };

  const handleSaveAndCreate = async () => {
    try {
      await saveMapToServer();
    } catch (e) {
      setError(`Save failed: ${e}`);
      return;
    }
    setDirtyWarn(false);
    doCreate();
  };

  return (
    <div className="dialog-backdrop" {...closeOnBackdrop(onClose)}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-title">New Map</div>

        <div className="dialog-row">
          <label>World set</label>
          <select
            value={targetWorldSet}
            onChange={(e) => setTargetWorldSet(e.target.value)}
            disabled={!!onCreated || worldSetNames.length === 0}
          >
            {worldSetNames.length === 0 && <option value="">No world sets yet</option>}
            {worldSetNames.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>

        {!onCreated && targetWorldSet === activeWorldSetName && nodes.length > 0 && (
          <div className="dialog-row" title="The map it's part of: the new map is placed on it, in the middle of the view, and you can move it later">
            <label>Place under</label>
            <select value={parent} onChange={(e) => setParent(e.target.value)} aria-label="Place under">
              <option value="">Nothing (top level)</option>
              {nodes.map((n) => <option key={n.mapName} value={n.mapName}>{n.mapName}</option>)}
            </select>
          </div>
        )}
        {placing && !onCreated && <ZLevelRows z={z} label={zLabel} onZ={setZ} onLabel={setZLabel} />}

        <div className="dialog-row">
          <label>Units</label>
          <UnitsSelect value={units} worldSetUnits={worldSetUnits} onChange={setUnits} />
        </div>

        <div className="dialog-row">
          <label>Scale</label>
          <select
            value={scale}
            onChange={(e) => {
              const id = e.target.value;
              setScale(id);
              setScaleChosen(true);
              const preset = MAP_SCALE_BY_ID[id];
              if (preset && !typeChosen) setMapType(preset.defaultShape);
            }}
          >
            {MAP_SCALES.map((s) => (
              <option key={s.id} value={s.id}>{s.label} ({s[units ?? worldSetUnits].unit})</option>
            ))}
          </select>
        </div>

        <div className="dialog-row">
          <label>Type</label>
          <div>
            <label><input type="radio" value="tile" checked={mapType === 'tile'} onChange={() => { setMapType('tile'); setTypeChosen(true); }} /> Square Map</label>
            <label style={{ marginLeft: 16 }}><input type="radio" value="hex" checked={mapType === 'hex'} onChange={() => { setMapType('hex'); setTypeChosen(true); }} /> Hex Map</label>
          </div>
        </div>

        <div className="dialog-row">
          <label>Name</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="my-map" />
        </div>
        <div className="dialog-row">
          <label>Width</label>
          <input type="number" value={width} min={1} max={500} onChange={(e) => setWidth(Number(e.target.value))} />
          <label style={{ marginLeft: 16 }}>Height</label>
          <input type="number" value={height} min={1} max={500} onChange={(e) => setHeight(Number(e.target.value))} />
        </div>

        {mapType === 'tile' ? (
          <div className="dialog-row">
            <label>Tile W</label>
            <input type="number" value={tileW} min={8} max={256} onChange={(e) => setTileW(Number(e.target.value))} />
            <label style={{ marginLeft: 16 }}>Tile H</label>
            <input type="number" value={tileH} min={8} max={256} onChange={(e) => setTileH(Number(e.target.value))} />
          </div>
        ) : (
          <div className="dialog-row">
            <label>Hex Side</label>
            <input type="number" value={hexSize} min={10} max={200} onChange={(e) => setHexSize(Number(e.target.value))} />
          </div>
        )}

        <div className="dialog-row">
          <label>
            <input
              type="checkbox"
              checked={includeDefault}
              onChange={(e) => setIncludeDefault(e.target.checked)}
              style={{ marginRight: 6 }}
            />
            Include default tilesets
          </label>
        </div>

        {dirtyWarn && (
          <div className="dialog-warn">
            <p>"{currentName}" has unsaved changes. Save before creating?</p>
            <div className="dialog-buttons">
              <button onClick={() => setDirtyWarn(false)}>Cancel</button>
              <button onClick={() => { setDirtyWarn(false); doCreate(); }}>Discard & Create</button>
              <button className="btn-primary" onClick={handleSaveAndCreate}>Save & Create</button>
            </div>
          </div>
        )}

        {error && <div className="dialog-error">{error}</div>}

        <div className="dialog-buttons">
          <button onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={handleCreate} disabled={!name.trim() || isCreating}>
            {isCreating ? 'Creating…' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
};
