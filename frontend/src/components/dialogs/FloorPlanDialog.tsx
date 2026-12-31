import React, { useState } from 'react';
import { useMapStore } from '../../store/mapStore';
import { useWorldSetStore } from '../../store/worldSetStore';
import { builtinTilesetIn } from '../../api/client';
import { builtinTilesetsFor } from '../../data/defaultTilesets';
import { MAP_SCALES, scaleLabel, DEFAULT_UNIT_SYSTEM } from '../../data/mapScales';
import type { UnitSystem } from '../../data/mapScales';
import type { TmjMap } from '../../types/tmj';
import { formatHeight, parseHeightToCm } from '../../utils/heightGrid';
import { usualSlabCm } from '../../utils/ceilings';
import { DEFAULT_STORY_CM, storyCm } from '../../utils/planCeilings';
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

/** A height as typed, without its unit. */
const _meters = (cm: number, units: UnitSystem) => formatHeight(cm, units).replace(/ (m|ft)$/, '').replace(/,/g, '');

/** Scales a building is drawn at (finer ones first). */
const _SCALES = MAP_SCALES.filter((s) => s.defaultShape === 'tile');

/**
 * New Floor Plan / Edit Floor Plan (#86). New: a name, a type (tints its copies), and level 0's
 * cells (square or hex), scale and size; it opens level 0 to draw. Edit: the name, type, story height, and each level's label, own height and floor thickness.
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
  const [story, setStory] = useState(existing?.storyM ? _meters(storyCm(existing), units) : '');
  const [heights, setHeights] = useState<Record<number, string>>(
    Object.fromEntries((existing?.levels ?? []).map((l) => [l.z, l.heightM ? _meters(l.heightM * 100, units) : ''])),
  );
  const [slabs, setSlabs] = useState<Record<number, string>>(
    Object.fromEntries((existing?.levels ?? []).map((l) => [l.z, l.slabM !== undefined ? _meters(l.slabM * 100, units) : ''])),
  );
  const [scale, setScale] = useState('room');
  const [hex, setHex] = useState(false);
  const [width, setWidth] = useState(12);
  const [height, setHeight] = useState(10);
  const [includeDefault, setIncludeDefault] = useState(true);
  const [dirtyWarn, setDirtyWarn] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const types = [...new Set([...SHAPE_TYPES, ...floorPlans.map((p) => p.type ?? '').filter(Boolean)])].sort();

  /** A length as typed, cm (a height is at least 1, a thickness can be 0): undefined when blank, null when it isn't one. */
  const typed = (text: string | undefined, min = 1): number | null | undefined => {
    if (!text?.trim()) return undefined;
    const cm = parseHeightToCm(text, units);
    return cm !== null && cm >= min ? cm : null;
  };
  const inMeters = (text: string | undefined, min?: number) => { const cm = typed(text, min); return typeof cm === 'number' ? cm / 100 : undefined; };
  const eachInMeters = (texts: Record<number, string>, min?: number) => Object.fromEntries(Object.entries(texts).map(([z, t]) => [z, inMeters(t, min)]));
  const unit = units === 'imperial' ? 'ft' : 'm';

  const create = async () => {
    setBusy(true);
    try {
      const tilesets: TmjMap['tilesets'] = [];
      if (includeDefault && activeWorldSetName) {
        for (const builtin of builtinTilesetsFor(scale, hex ? 'hexagonal' : 'orthogonal')) {
          const last = tilesets[tilesets.length - 1];
          const ts = await builtinTilesetIn(activeWorldSetName, builtin);
          tilesets.push({ ...ts, firstgid: last ? last.firstgid + last.tilecount : 1 });
        }
      }
      const level0 = blankMap({ scale, hex, width, height, tilesets });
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
      await editFloorPlan(editing, { name, type, labels, storyM: inMeters(story), heights: eachInMeters(heights), slabs: eachInMeters(slabs, 0) });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const submit = () => {
    if (!name.trim()) { setError('A name is required'); return; }
    if (/[@/\\]/.test(name)) { setError('A name can\'t hold @, / or \\'); return; }
    if (editing && [story, ...Object.values(heights)].some((t) => typed(t) === null)) { setError('A height must be a number more than 0'); return; }
    if (editing && Object.values(slabs).some((t) => typed(t, 0) === null)) { setError('A floor thickness must be a number, 0 or more'); return; }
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
              <label>Cells</label>
              <label style={{ minWidth: 0 }}><input type="radio" checked={!hex} onChange={() => setHex(false)} /> Square</label>
              <label style={{ minWidth: 0 }}><input type="radio" checked={hex} onChange={() => setHex(true)} /> Hex</label>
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
        {editing && (
          <div className="dialog-row">
            <label title="From one level's floor to the next, for levels without a height of their own. It includes the floor's thickness, so the headroom is a little less">Story height</label>
            <input type="text" value={story} aria-label="Story height" style={{ width: 64 }} placeholder={_meters(DEFAULT_STORY_CM, units)}
              title={`From one level's floor to the next. Blank: ${formatHeight(DEFAULT_STORY_CM, units)}.`} onChange={(e) => setStory(e.target.value)} />
            {unit}
          </div>
        )}
        {editing && existing && existing.levels.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <div className="dialog-row plan-levels-head">
              <label>Levels</label>
              <span>Label</span>
              <span title="From this level's floor to the next one's. Blank: the story height">Height ({unit})</span>
              <span title="The thickness of this level's floor, which the level below's height includes. Blank: the world set's">Floor ({unit})</span>
            </div>
            {[...existing.levels].reverse().map((l) => (
              <div className="dialog-row" key={l.z}>
                <label>{levelTitle({ z: l.z })}</label>
                <input type="text" value={labels[l.z] ?? ''} placeholder={l.z === 0 ? 'Ground' : l.z > 0 ? 'Upstairs' : 'Cellar'}
                  aria-label={`Label for level ${l.z}`} onChange={(e) => setLabels({ ...labels, [l.z]: e.target.value })} />
                <input type="text" value={heights[l.z] ?? ''} aria-label={`Height of level ${l.z}`} style={{ width: 64 }}
                  placeholder={_meters(typed(story) || DEFAULT_STORY_CM, units)} title="From this level's floor to the next one's. Blank: the story height. The levels beyond it move to match"
                  onChange={(e) => setHeights({ ...heights, [l.z]: e.target.value })} />
                <input type="text" value={slabs[l.z] ?? ''} aria-label={`Floor thickness of level ${l.z}`} style={{ width: 64 }}
                  placeholder={_meters(usualSlabCm(activeWorldSet?.floorSlabM), units)} title="The thickness of this level's floor: it takes this much off the headroom of the level below. Blank: the world set's"
                  onChange={(e) => setSlabs({ ...slabs, [l.z]: e.target.value })} />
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
