import React, { useState } from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import type { ShapeMode } from '../store/viewStore';
import { isObjectLayer } from '../types/tmj';
import type { TmjProperty } from '../types/tmj';
import { readShapes } from '../utils/shapes';
import type { FreeShape } from '../utils/shapes';
import { labelPoint } from '../utils/regions';
import { objectColor } from '../canvas/canvasUtils';
import { removeShapeCorner } from '../tools/shapeTool';
import { MIN_SHAPE_CORNERS } from '../tools/shapeEditor';
import { ValueField } from './SpotHeightControls';
import { DeleteCornerButton } from './DeleteCornerButton';

const _note: React.CSSProperties = { color: '#888', marginBottom: 4 };
const _section: React.CSSProperties = { borderTop: '1px solid #333', paddingTop: 4, marginBottom: 6 };

/** Types offered for shapes, besides those already on the map. */
export const SHAPE_TYPES = [
  'house', 'shop', 'inn', 'tavern', 'temple', 'tower', 'keep', 'hall', 'stables', 'barn', 'warehouse', 'smithy', 'wall',
  'square', 'yard', 'garden', 'park', 'field', 'wharf', 'bridge',
];

/** Layers with more shapes than this start folded in the list. */
const _FOLD_OVER = 40;

const _MODES: Array<{ mode: ShapeMode; label: string; hint: string }> = [
  { mode: 'select', label: 'Select', hint: 'Select, move, turn and reshape shapes' },
  { mode: 'polygon', label: 'Polygon', hint: 'Draw a shape corner by corner' },
  { mode: 'rectangle', label: 'Rectangle', hint: 'Draw a rectangle by dragging from corner to corner' },
];

const _HINTS: Record<ShapeMode, string> = {
  select: 'Click inside a shape to select it. Drag it to move it, its corners to reshape it, a midpoint to add a corner, and the round handle above it to turn it.',
  polygon: 'Click to add corners. Click the first corner, double-click or press Enter to close the shape. Esc cancels.',
  rectangle: 'Drag from one corner to the other. Turn it afterwards in Select.',
};

/** A shape's name in the list: its own, else its type, else "Shape <id>". */
const _label = (s: FreeShape) => s.name || s.type || `Shape ${s.id}`;

/** A small square in a shape type's colour. */
const Swatch: React.FC<{ type: string }> = ({ type }) => (
  <span style={{ display: 'inline-block', width: 10, height: 10, flex: '0 0 10px', background: objectColor(type), opacity: 0.8 }} />
);

/** A property's value as text, and back (null when the text doesn't fit its type). */
const _format = (p: TmjProperty) => String(p.value);
function _parse(p: TmjProperty, text: string): TmjProperty['value'] | null {
  if (p.type === 'int') return /^\s*-?\d+\s*$/.test(text) ? parseInt(text, 10) : null;
  if (p.type === 'float') return text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : null;
  if (p.type === 'bool') return text === 'true' ? true : text === 'false' ? false : null;
  return text;
}

/** The selected shape's custom properties: edit a value, remove one, add one (text). */
const ShapeProperties: React.FC<{ shape: FreeShape }> = ({ shape }) => {
  const updateShape = useMapStore((s) => s.updateShape);
  const [newName, setNewName] = useState('');
  const props = shape.object.properties ?? [];
  const set = (next: TmjProperty[]) => updateShape(shape.id, { properties: next });
  const taken = props.some((p) => p.name === newName.trim());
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
        <div key={p.name} className="shape-prop">
          <span title={`${p.name} (${p.type})`}>{p.name}</span>
          {p.type === 'bool' ? (
            <input type="checkbox" checked={p.value === true} aria-label={p.name}
              onChange={(e) => set(props.map((q, k) => (k === i ? { ...q, value: e.target.checked } : q)))} />
          ) : (
            <ValueField value={p} format={_format} commit="blur" width={110}
              parse={(t) => { const v = _parse(p, t); return v === null ? null : { ...p, value: v }; }}
              title={`${p.name}: a ${p.type === 'int' ? 'whole number' : p.type === 'float' ? 'number' : 'text'} (Enter to apply)`}
              onChange={(q) => set(props.map((r, k) => (k === i ? q : r)))} />
          )}
          <button className="btn-secondary btn-small" title={`Remove ${p.name}`} aria-label={`Remove ${p.name}`}
            onClick={() => set(props.filter((_, k) => k !== i))}>×</button>
        </div>
      ))}
      <div className="shape-prop" style={{ marginTop: 4 }}>
        <input type="text" value={newName} placeholder="New property" style={{ width: 144 }} aria-label="New property name"
          title="A property's name, e.g. stories, material, use or note (Enter to add)"
          onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
        <button className="btn-secondary btn-small" disabled={!newName.trim() || taken}
          title={taken ? 'The shape already has this property' : 'Add a text property'} onClick={add}>Add</button>
      </div>
    </div>
  );
};

/**
 * The Shapes tool's panel (#63): what a click does, the type for new shapes, the selected
 * shape (name, type, properties, delete), and the map's shapes by layer.
 */
export const ShapeControls: React.FC = () => {
  const { mapData, activeLayerIndex, updateShape, deleteShape } = useMapStore();
  const mode = useViewStore((s) => s.shapeMode);
  const setMode = useViewStore((s) => s.setShapeMode);
  const newType = useViewStore((s) => s.newShapeType);
  const setNewType = useViewStore((s) => s.setNewShapeType);
  const selectedId = useViewStore((s) => s.selectedShapeId);
  const selectShape = useViewStore((s) => s.selectShape);
  if (!mapData) return null;
  const all = readShapes(mapData, false);
  const shown = new Set(readShapes(mapData).map((s) => s.id));
  const selected = all.find((s) => s.id === selectedId && shown.has(s.id)) ?? null;
  const types = [...new Set([...SHAPE_TYPES, ...all.map((s) => s.type).filter(Boolean)])].sort();
  const layer = mapData.layers[activeLayerIndex];
  const byLayer = new Map<number, FreeShape[]>();
  for (const s of all) byLayer.set(s.layerIndex, [...(byLayer.get(s.layerIndex) ?? []), s]);

  return (
    <div className="shape-controls">
      <datalist id="shape-types">{types.map((t) => <option key={t} value={t} />)}</datalist>
      <div className="mode-row" style={{ padding: '0 0 6px' }}>
        {_MODES.map((m) => (
          <button key={m.mode} className={`tool-btn${mode === m.mode ? ' active' : ''}`} title={m.hint}
            onClick={() => { setMode(m.mode); useViewStore.getState().setDraftLine(null); }}>
            {m.label}
          </button>
        ))}
      </div>
      <div style={_note}>{_HINTS[mode]}</div>
      {mode !== 'select' && (
        <>
          <label className="shape-field" title="The type new shapes get; it sets their colour">
            <span>Type</span>
            <input type="text" list="shape-types" value={newType} style={{ width: 120 }} aria-label="Type for new shapes"
              onChange={(e) => setNewType(e.target.value)} />
          </label>
          {layer && !isObjectLayer(layer) && (
            <div style={{ ..._note, color: '#fbbf24' }}>
              The active layer "{layer.name}" is a tile layer, so new shapes go on the layer with the most shapes of their type, or a new "Shapes" layer. Pick an object layer to put them there instead.
            </div>
          )}
        </>
      )}
      {selected && (
        <div style={_section}>
          <div style={{ color: '#aaa', marginBottom: 4 }}>
            Selected shape · {selected.points.length} corners · {mapData.layers[selected.layerIndex]?.name}
          </div>
          <label className="shape-field">
            <span>Name</span>
            <ValueField value={selected.name} format={(s) => s} parse={(t) => t.trim()} commit="blur" width={150}
              title="The shape's name, shown on the map when it fits (Enter to apply)"
              onChange={(n) => updateShape(selected.id, { name: n })} />
          </label>
          <label className="shape-field" title="The shape's type: house, field, square… It sets the colour (Enter to apply)">
            <span>Type</span>
            <TypeField value={selected.type} onChange={(t) => updateShape(selected.id, { type: t })} />
          </label>
          <ShapeProperties shape={selected} />
          {mode === 'select' && <div style={_note}>Click a corner to select it.</div>}
          <DeleteCornerButton points={selected.points} min={MIN_SHAPE_CORNERS} noun="corner" shape="shape" remove={removeShapeCorner} />
          <button className="btn-danger" style={{ fontSize: 11 }} title="Delete this shape (Delete)"
            onClick={() => { deleteShape(selected.id); selectShape(null); }}>
            Delete shape
          </button>
        </div>
      )}
      <div style={_section}>
        <div style={{ color: '#aaa', marginBottom: 2 }}>On this map</div>
        {all.length === 0 && <div style={_note}>No shapes yet.</div>}
        {[...byLayer.entries()].reverse().map(([index, shapes]) => (
          <details key={index} open={shapes.length <= _FOLD_OVER || shapes.some((s) => s.id === selectedId)}>
            <summary style={{ cursor: 'pointer', color: '#bbb' }}>{mapData.layers[index]?.name} <span style={{ color: '#777' }}>({shapes.length})</span></summary>
            {shapes.map((s) => {
              const visible = shown.has(s.id);
              return (
                <button key={s.id} className="layer-item"
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, width: '100%', border: 'none', color: 'inherit', textAlign: 'left',
                    cursor: 'pointer', padding: '2px 4px', background: s.id === selectedId ? '#3a3a20' : 'transparent', opacity: visible ? 1 : 0.5,
                  }}
                  title={visible ? 'Select this shape and centre the map on it' : 'Hidden: show it (or its layer) to edit it. Click to centre the map on it.'}
                  onClick={() => {
                    if (visible) { selectShape(s.id); setMode('select'); }
                    useViewStore.getState().requestCentre(labelPoint(s.points));
                  }}>
                  <Swatch type={s.type} />
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{_label(s)}</span>
                  {s.name && s.type && <span style={{ color: '#888', fontSize: 11 }}>{s.type}</span>}
                </button>
              );
            })}
          </details>
        ))}
      </div>
    </div>
  );
};

/** A type field with the type list as suggestions, applied on Enter or leaving the field. */
const TypeField: React.FC<{ value: string; onChange: (type: string) => void }> = ({ value, onChange }) => {
  const [text, setText] = useState(value);
  const [was, setWas] = useState(value);
  if (was !== value) { setWas(value); setText(value); }
  const apply = () => { if (text.trim() !== value) onChange(text.trim()); };
  return (
    <input type="text" list="shape-types" value={text} style={{ width: 150 }} aria-label="Shape type"
      onChange={(e) => setText(e.target.value)} onBlur={apply} onKeyDown={(e) => { if (e.key === 'Enter') apply(); }} />
  );
};
