import React, { useState } from 'react';
import { useMapStore } from '../../store/mapStore';
import { useWorldSetStore } from '../../store/worldSetStore';
import { builtinTilesetIn } from '../../api/client';
import { builtinTilesetsFor } from '../../data/defaultTilesets';
import { MAP_SCALES, scaleLabel, DEFAULT_UNIT_SYSTEM } from '../../data/mapScales';
import type { TmjMap } from '../../types/tmj';
import { blankMap } from '../../utils/blankMap';
import { createFloorPlan, editFloorPlan } from '../../utils/floorPlanLibrary';
import { levelTitle } from '../../utils/floorPlans';
import { navigateToMap } from '../../utils/navigation';
import { ChoiceField } from '../ChoiceField';
import { SHAPE_TYPES } from '../ShapeControls';
import { closeOnBackdrop } from '../../utils/backdrop';

interface Props {
  /** A plan's name to edit it; none for a new plan. */
  plan?: string;
  onClose: () => void;
}

/** Scales a building is drawn at (finer ones first). */
const _SCALES = MAP_SCALES.filter((s) => s.defaultShape === 'tile');

/**
 * New Floor Plan / Edit Floor Plan (#86). New: a name, a type (tints its copies), and level 0's
 * scale and size; it opens level 0 to draw. Edit: the name, type and level labels.
 */
export const FloorPlanDialog: React.FC<Props> = ({ plan: editing, onClose }) => {
  const { activeWorldSetName, activeWorldSet, floorPlans } = useWorldSetStore();
  const { isDirty, saveMapToServer } = useMapStore();
  const existing = floorPlans.find((p) => p.name === editing);
  const units = activeWorldSet?.units ?? DEFAULT_UNIT_SYSTEM;
  const [name, setName] = useState(existing?.name ?? '');
  const [type, setType] = useState(existing?.type ?? 'house');
  const [labels, setLabels] = useState<Record<number, string>>(
    Object.fromEntries((existing?.levels ?? []).map((l) => [l.z, l.label ?? ''])),
  );
  const [scale, setScale] = useState('room');
  const [width, setWidth] = useState(12);
  const [height, setHeight] = useState(10);
  const [includeDefault, setIncludeDefault] = useState(true);
  const [dirtyWarn, setDirtyWarn] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const types = [...new Set([...SHAPE_TYPES, ...floorPlans.map((p) => p.type ?? '').filter(Boolean)])].sort();

  const create = async () => {
    setBusy(true);
    try {
      const tilesets: TmjMap['tilesets'] = [];
      if (includeDefault && activeWorldSetName) {
        for (const builtin of builtinTilesetsFor(scale, 'orthogonal')) {
          const last = tilesets[tilesets.length - 1];
          const ts = await builtinTilesetIn(activeWorldSetName, builtin);
          tilesets.push({ ...ts, firstgid: last ? last.firstgid + last.tilecount : 1 });
        }
      }
      const level0 = blankMap({ scale, hex: false, width, height, tilesets });
      const opened = await createFloorPlan(name.trim(), type.trim(), level0);
      await navigateToMap(opened, { saveFirst: false });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await editFloorPlan(editing, { name, type, labels });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const submit = () => {
    if (!name.trim()) { setError('A name is required'); return; }
    if (/[@/\\]/.test(name)) { setError('A name can\'t hold @, / or \\'); return; }
    if (editing) { void save(); return; }
    if (!(width >= 1 && height >= 1)) { setError('The size must be at least 1 × 1'); return; }
    // The new plan's level 0 opens in place of the open map
    if (isDirty) { setDirtyWarn(true); return; }
    void create();
  };

  const saveAndCreate = async () => {
    try { await saveMapToServer(); } catch (e) { setError(`Save failed: ${e}`); return; }
    setDirtyWarn(false);
    void create();
  };

  return (
    <div className="dialog-backdrop" {...closeOnBackdrop(onClose)}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-title">{editing ? 'Edit Floor Plan' : 'New Floor Plan'}</div>
        <div className="dialog-row">
          <label>Name</label>
          <input type="text" value={name} aria-label="Floor plan name" autoFocus placeholder="House A"
            onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
        </div>
        <div className="dialog-row">
          <label>Type</label>
          <ChoiceField value={type} options={types} label="Floor plan type" none="None" newLabel="New type…" width={160}
            title="Tints the floor plan's copies on maps, as a shape's type does" onChange={(v) => setType(v)} />
        </div>
        {!editing && (
          <>
            <div className="dialog-row">
              <label>Scale</label>
              <select value={scale} aria-label="Scale" onChange={(e) => setScale(e.target.value)}>
                {_SCALES.map((s) => <option key={s.id} value={s.id}>{scaleLabel(s.id, units)}</option>)}
              </select>
            </div>
            <div className="dialog-row">
              <label>Size</label>
              <input type="number" min={1} max={500} value={width} aria-label="Width in cells" style={{ width: 64 }}
                onChange={(e) => setWidth(Number(e.target.value))} />
              ×
              <input type="number" min={1} max={500} value={height} aria-label="Height in cells" style={{ width: 64 }}
                onChange={(e) => setHeight(Number(e.target.value))} />
              cells
            </div>
            <div className="dialog-row">
              <label />
              <label style={{ minWidth: 0 }}>
                <input type="checkbox" checked={includeDefault} onChange={(e) => setIncludeDefault(e.target.checked)} /> Default tiles for this scale
              </label>
            </div>
            <p style={{ color: '#888', fontSize: 12, maxWidth: 380 }}>
              Level 0 opens to draw on. Its filled cells make the building's outline, which its
              copies show on maps. Add levels above or below from the Floor plans list.
            </p>
          </>
        )}
        {editing && existing && existing.levels.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <div style={{ color: '#aaa', fontSize: 12, marginBottom: 4 }}>Level labels</div>
            {[...existing.levels].reverse().map((l) => (
              <div className="dialog-row" key={l.z}>
                <label>{levelTitle({ z: l.z })}</label>
                <input type="text" value={labels[l.z] ?? ''} placeholder={l.z === 0 ? 'Ground' : l.z > 0 ? 'Upstairs' : 'Cellar'}
                  aria-label={`Label for level ${l.z}`} onChange={(e) => setLabels({ ...labels, [l.z]: e.target.value })} />
              </div>
            ))}
          </div>
        )}
        {error && <div className="dialog-error">{error}</div>}
        {dirtyWarn ? (
          <div className="dialog-warn">
            The open map has unsaved changes.
            <div className="dialog-buttons">
              <button className="btn-secondary" onClick={() => setDirtyWarn(false)}>Cancel</button>
              <button className="btn-danger" onClick={() => { setDirtyWarn(false); void create(); }}>Discard Changes</button>
              <button className="btn-primary" onClick={saveAndCreate}>Save and Create</button>
            </div>
          </div>
        ) : (
          <div className="dialog-buttons">
            <button className="btn-secondary" onClick={onClose}>Cancel</button>
            <button className="btn-primary" disabled={busy} onClick={submit}>{editing ? 'Save' : 'Create'}</button>
          </div>
        )}
      </div>
    </div>
  );
};
