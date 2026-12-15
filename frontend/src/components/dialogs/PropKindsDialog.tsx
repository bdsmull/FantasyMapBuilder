import React, { useEffect, useState } from 'react';
import { useWorldSetStore } from '../../store/worldSetStore';
import { getWorldSet, listWorldSets } from '../../api/client';
import {
  BUILTIN_LOCATION_KINDS, kindsMissing, newKindId, resolveLocationKinds, sameKinds, withKindsAdded,
} from '../../data/locationKinds';
import type { LocationKind } from '../../data/locationKinds';
import type { TmjProperty } from '../../types/tmj';
import { PropertiesEditor } from '../PropertiesEditor';
import { CHANCE_PROPERTY, GROUP_PROPERTY } from '../../utils/locations';

/** A kind being edited: sizes as typed. `fresh`: added in this dialog, so its ID can still change. */
interface Row {
  key: number;
  id: string;
  name: string;
  icon: string;
  color: string;
  category: string;
  w: string;
  l: string;
  properties: TmjProperty[];
  fresh: boolean;
  /** A fresh row's ID was typed, so it no longer follows the name. */
  idTyped: boolean;
}

let _nextKey = 1;
const _toRow = (k: LocationKind, fresh = false): Row => ({
  key: _nextKey++, id: k.id, name: k.name, icon: k.icon, color: k.color, category: k.category ?? '',
  w: k.footprintM ? String(k.footprintM.w) : '', l: k.footprintM ? String(k.footprintM.l) : '',
  properties: k.properties ?? [], fresh, idTyped: false,
});
const _size = (t: string) => { const v = Number(t.replace(',', '.')); return t.trim() !== '' && Number.isFinite(v) && v > 0 ? v : null; };
/** Footprint: both sizes, or neither (a spot with no area). */
const _footprintOk = (r: Row) => (r.w.trim() === '' && r.l.trim() === '') || (_size(r.w) !== null && _size(r.l) !== null);
const _toKind = (r: Row): LocationKind => {
  const k: LocationKind = { id: r.id.trim(), name: r.name.trim(), icon: r.icon.trim(), color: r.color };
  if (r.category.trim()) k.category = r.category.trim();
  const w = _size(r.w), l = _size(r.l);
  if (w !== null && l !== null) k.footprintM = { w, l };
  if (r.properties.length) k.properties = r.properties;
  return k;
};
const _bad = { borderColor: '#c44' };
const _NEW = '\u0000new';

/**
 * A kind's category: a menu of the categories in the list, None, and New category…, which
 * turns the menu into a text box for the new name (Enter or leaving it keeps it; Esc cancels).
 */
const CategoryPicker: React.FC<{ value: string; categories: string[]; label: string; onChange: (category: string) => void }> = ({ value, categories, label, onChange }) => {
  const [typing, setTyping] = useState<string | null>(null);
  if (typing !== null) {
    const done = (keep: boolean) => { if (keep && typing.trim()) onChange(typing.trim()); setTyping(null); };
    return (
      <input type="text" autoFocus value={typing} aria-label={label} placeholder="New category" style={{ width: 140 }}
        onChange={(e) => setTyping(e.target.value)} onBlur={() => done(true)}
        onKeyDown={(e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') { e.stopPropagation(); done(false); } }} />
    );
  }
  return (
    <select value={value} aria-label={label} style={{ width: 146 }}
      onChange={(e) => (e.target.value === _NEW ? setTyping('') : onChange(e.target.value))}>
      <option value="">None</option>
      {categories.map((c) => <option key={c} value={c}>{c}</option>)}
      <option value={_NEW}>New category…</option>
    </select>
  );
};

/**
 * Edit the active world set's prop location kinds (#85). Saved to the world set file. A
 * location refers to its kind by ID, so a kind's name, icon and colour change on every map at
 * once; its footprint and properties are what new locations start with. A world set whose
 * list equals the built-in one stores none, and so follows the built-ins.
 */
export const PropKindsDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { activeWorldSet, activeWorldSetName, setLocationKinds, saveWorldSet } = useWorldSetStore();
  const [rows, setRows] = useState<Row[]>(() => resolveLocationKinds(activeWorldSet?.locationKinds).map((k) => _toRow(k)));
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [others, setOthers] = useState<string[]>([]);
  const [source, setSource] = useState<{ name: string; kinds: LocationKind[] } | null>(null);

  useEffect(() => {
    listWorldSets().then((names) => setOthers(names.filter((n) => n !== activeWorldSetName))).catch(() => setOthers([]));
  }, [activeWorldSetName]);

  const kinds = rows.map(_toKind);
  const ids = kinds.map((k) => k.id.toLowerCase());
  const idTaken = (i: number) => ids.indexOf(ids[i]) !== i;
  const rowBad = (r: Row, i: number) => !r.name.trim() || !r.icon.trim() || !r.id.trim() || idTaken(i) || !_footprintOk(r);
  const invalid = rows.some(rowBad);
  const categories = [...new Set(rows.map((r) => r.category.trim()).filter(Boolean))];
  const missingBuiltins = kindsMissing(kinds, BUILTIN_LOCATION_KINDS);
  const fromSource = source ? kindsMissing(kinds, source.kinds) : [];

  const update = (key: number, change: Partial<Row>) => setRows((rs) => rs.map((r) => {
    if (r.key !== key) return r;
    const next = { ...r, ...change };
    // A new kind's ID follows its name until one is typed
    if (next.fresh && !next.idTyped && change.name !== undefined) {
      next.id = newKindId(next.name, rs.filter((o) => o.key !== key).map(_toKind));
    }
    return next;
  }));
  const move = (i: number, by: -1 | 1) => setRows((rs) => {
    const j = i + by;
    if (j < 0 || j >= rs.length) return rs;
    const out = [...rs];
    [out[i], out[j]] = [out[j], out[i]];
    return out;
  });
  const add = (added: LocationKind[]) => setRows((rs) => {
    const byId = new Map(rs.map((r) => [r.id.toLowerCase(), r]));
    const fresh = added.map((k) => _toRow(k));
    const merged = withKindsAdded(rs.map(_toKind), added);
    return merged.map((k) => byId.get(k.id.toLowerCase()) ?? fresh.find((f) => f.id === k.id)!);
  });

  const pickSource = async (name: string) => {
    setSource(null);
    if (!name) return;
    try {
      const ws = await getWorldSet(name);
      setSource({ name, kinds: resolveLocationKinds(ws.locationKinds) });
    } catch (e) {
      setError(`Couldn't read ${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      setLocationKinds(sameKinds(kinds, BUILTIN_LOCATION_KINDS) ? null : kinds);
      await saveWorldSet();
      onClose();
    } catch (e) {
      setError(`Saving failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  if (!activeWorldSet) {
    return (
      <div className="dialog-backdrop" onClick={onClose}>
        <div className="dialog" onClick={(e) => e.stopPropagation()}>
          <div className="dialog-title">Prop Kinds</div>
          <p style={{ color: '#aaa' }}>Open a world set first: kinds belong to a world set.</p>
          <div className="dialog-buttons"><button className="btn-primary" onClick={onClose}>Close</button></div>
        </div>
      </div>
    );
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog prop-kinds-dialog" onClick={(e) => e.stopPropagation()} style={{ width: 'min(880px, 95vw)' }}>
        <div className="dialog-title">Prop Kinds — {activeWorldSet.name}</div>
        <p style={{ color: '#888', fontSize: 12, margin: '0 0 8px' }}>
          The kinds of prop location in this world set, in the order the Kind menus list them, grouped by category. Locations refer to
          their kind by ID, so a kind's name, icon and colour change on every map at once. Its footprint and properties are what new
          locations of the kind start with. Removing a kind leaves its locations in place, marked "no such kind".
          {!activeWorldSet.locationKinds && ' This world set uses the built-in kinds; saving a change gives it its own list.'}
        </p>
        <div style={{ maxHeight: '52vh', overflowY: 'auto' }}>
          <table className="tileset-table">
            <thead>
              <tr><th></th><th>Icon</th><th>Name</th><th>Category</th><th title="Width across its facing × length along it; blank: a spot with no area">Footprint (m)</th><th>Colour</th><th>ID</th><th>Properties</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <React.Fragment key={r.key}>
                  <tr>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn-secondary btn-small" disabled={i === 0} title="Move up" onClick={() => move(i, -1)}>↑</button>
                      <button className="btn-secondary btn-small" disabled={i === rows.length - 1} title="Move down" onClick={() => move(i, 1)}>↓</button>
                    </td>
                    <td><input type="text" value={r.icon} aria-label={`${r.name} icon`} title="An emoji, or one or two letters"
                      style={{ width: 34, textAlign: 'center', ...(r.icon.trim() ? {} : _bad) }} onChange={(e) => update(r.key, { icon: e.target.value })} /></td>
                    <td><input type="text" value={r.name} aria-label={`Kind ${i + 1} name`}
                      style={{ width: 110, ...(r.name.trim() ? {} : _bad) }} onChange={(e) => update(r.key, { name: e.target.value })} /></td>
                    <td><CategoryPicker value={r.category.trim()} categories={categories} label={`${r.name} category`}
                      onChange={(category) => update(r.key, { category })} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <input type="text" value={r.w} aria-label={`${r.name} footprint width`} placeholder="–"
                        style={{ width: 34, ...(_footprintOk(r) ? {} : _bad) }} onChange={(e) => update(r.key, { w: e.target.value })} />
                      {' × '}
                      <input type="text" value={r.l} aria-label={`${r.name} footprint length`} placeholder="–"
                        style={{ width: 34, ...(_footprintOk(r) ? {} : _bad) }} onChange={(e) => update(r.key, { l: e.target.value })} />
                    </td>
                    <td><input type="color" value={r.color} aria-label={`${r.name} colour`} onChange={(e) => update(r.key, { color: e.target.value })} /></td>
                    <td>
                      {r.fresh ? (
                        <input type="text" value={r.id} aria-label={`${r.name} ID`} title="Stored in the maps as the location's type; can't change once saved"
                          style={{ width: 90, ...(r.id.trim() && !idTaken(i) ? {} : _bad) }}
                          onChange={(e) => update(r.key, { id: e.target.value.trim(), idTyped: true })} />
                      ) : (
                        <span style={{ color: idTaken(i) ? '#e66' : '#777', fontSize: 11 }} title="Stored in the maps as the location's type">{r.id}</span>
                      )}
                    </td>
                    <td>
                      <button className="btn-secondary btn-small" aria-expanded={open === r.key}
                        title="Properties new locations of this kind start with" onClick={() => setOpen(open === r.key ? null : r.key)}>
                        {r.properties.length ? `${r.properties.length} ▾` : 'none ▾'}
                      </button>
                    </td>
                    <td>
                      <button className="btn-danger btn-small" title="Remove this kind (its locations stay, marked no such kind)"
                        onClick={() => setRows((rs) => rs.filter((o) => o.key !== r.key))}>×</button>
                    </td>
                  </tr>
                  {open === r.key && (
                    <tr>
                      <td />
                      <td colSpan={8} className="point-controls" style={{ paddingTop: 0 }}>
                        <PropertiesEditor properties={r.properties} reserved={[CHANCE_PROPERTY, GROUP_PROPERTY]}
                          onChange={(properties) => update(r.key, { properties })} />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn-secondary" onClick={() => {
            const name = 'New kind';
            const row = _toRow({ id: newKindId(name, kinds), name, icon: '•', color: '#c0a080' }, true);
            setRows((rs) => [...rs, row]);
          }}>Add kind</button>
          <button className="btn-secondary" disabled={missingBuiltins.length === 0}
            title={missingBuiltins.length ? `Add ${missingBuiltins.map((k) => k.name).join(', ')}; the kinds you have stay as they are` : 'Every built-in kind is in this list'}
            onClick={() => add(missingBuiltins)}>
            Add missing built-ins{missingBuiltins.length ? ` (${missingBuiltins.length})` : ''}
          </button>
          <button className="btn-secondary" title="Replace this list with the built-in kinds" onClick={() => setRows(BUILTIN_LOCATION_KINDS.map((k) => _toRow(k)))}>
            Reset to built-in
          </button>
          {others.length > 0 && (
            <select value={source?.name ?? ''} aria-label="Copy kinds from another world set" onChange={(e) => { pickSource(e.target.value).catch(console.error); }}>
              <option value="">Copy from world set…</option>
              {others.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          )}
        </div>
        {source && (
          <div style={{ display: 'flex', gap: 8, marginTop: 6, alignItems: 'center', fontSize: 12, color: '#bbb', flexWrap: 'wrap' }}>
            <span>{source.name} has {source.kinds.length} kinds{fromSource.length ? `, ${fromSource.length} not in this list` : ', all in this list'}.</span>
            {fromSource.length > 0 && (
              <button className="btn-secondary btn-small" title={fromSource.map((k) => k.name).join(', ')} onClick={() => { add(fromSource); setSource(null); }}>
                Add the {fromSource.length} missing
              </button>
            )}
            <button className="btn-secondary btn-small" title={`Replace this list with ${source.name}'s`}
              onClick={() => { setRows(source.kinds.map((k) => _toRow(k))); setSource(null); }}>
              Use their list
            </button>
          </div>
        )}
        {error && <div className="dialog-error">{error}</div>}
        <div className="dialog-buttons">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={invalid || saving} onClick={() => { save().catch(console.error); }}
            title={invalid ? 'Each kind needs an icon, a name and an ID of its own; a footprint needs both sizes, or neither' : undefined}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};
