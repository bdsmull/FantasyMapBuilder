import React, { useState } from 'react';
import type { TmjProperty } from '../types/tmj';
import { GROWS, ValueField } from './SpotHeightControls';

const _note: React.CSSProperties = { color: '#888', marginBottom: 4 };

/** A property's value as text, and back (null when the text doesn't fit its type). */
const _format = (p: TmjProperty) => String(p.value);
function _parse(p: TmjProperty, text: string): TmjProperty['value'] | null {
  if (p.type === 'int') return /^\s*-?\d+\s*$/.test(text) ? parseInt(text, 10) : null;
  if (p.type === 'float') return text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : null;
  if (p.type === 'bool') return text === 'true' ? true : text === 'false' ? false : null;
  return text;
}

/**
 * An object's custom properties (Shapes and Points panels): edit a value as you type,
 * remove one, add one (text). `reserved`: names the panel edits in fields of its own,
 * which can't be added here. Key it by object, so the new-property box starts empty.
 */
export const PropertiesEditor: React.FC<{
  properties: TmjProperty[];
  onChange: (next: TmjProperty[], merge?: string) => void;
  reserved?: string[];
}> = ({ properties: props, onChange: set, reserved = [] }) => {
  const [newName, setNewName] = useState('');
  const taken = props.some((p) => p.name === newName.trim()) || reserved.includes(newName.trim());
  const add = () => {
    const name = newName.trim();
    if (!name || taken) return;
    set([...props, { name, type: 'string', value: '' }]);
    setNewName('');
  };
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ color: '#aaa', marginBottom: 2 }}>Properties</div>
      {props.length === 0 && <div style={_note}>None yet.</div>}
      {props.map((p, i) => (
        <div key={p.name} className="prop-row">
          <span title={`${p.name} (${p.type})`}>{p.name}</span>
          {p.type === 'bool' ? (
            <input type="checkbox" checked={p.value === true} aria-label={p.name}
              onChange={(e) => set(props.map((q, k) => (k === i ? { ...q, value: e.target.checked } : q)))} />
          ) : (
            <ValueField value={p} format={_format} commit="live" width={110} label={p.name}
              parse={(t) => { const v = _parse(p, t); return v === null ? null : { ...p, value: v }; }}
              title={`${p.name}: a ${p.type === 'int' ? 'whole number' : p.type === 'float' ? 'number' : 'text'}`}
              onChange={(q: TmjProperty, merge?: string) => set(props.map((r, k) => (k === i ? q : r)), merge)} />
          )}
          <button className="btn-secondary btn-small" title={`Remove ${p.name}`} aria-label={`Remove ${p.name}`}
            onClick={() => set(props.filter((_, k) => k !== i))}>×</button>
        </div>
      ))}
      <div className="prop-row" style={{ marginTop: 4 }}>
        <input type="text" value={newName} placeholder="New property" style={{ width: 144, ...GROWS }} aria-label="New property name"
          title="A property's name, e.g. stories, material, use or note (Enter to add)"
          onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
        <button className="btn-secondary btn-small" disabled={!newName.trim() || taken}
          title={taken ? 'This property is already there, or has a field of its own' : 'Add a text property'} onClick={add}>Add</button>
      </div>
    </div>
  );
};
