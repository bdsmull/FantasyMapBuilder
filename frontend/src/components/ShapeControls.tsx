import React from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import type { ShapeMode } from '../store/viewStore';
import { isObjectLayer } from '../types/tmj';
import { readShapes } from '../utils/shapes';
import type { FreeShape } from '../utils/shapes';
import { labelPoint } from '../utils/regions';
import { objectColor } from '../canvas/canvasUtils';
import { removeShapeCorner } from '../tools/shapeTool';
import { MIN_SHAPE_CORNERS } from '../tools/shapeEditor';
import { DeleteCornerButton } from './DeleteCornerButton';
import { ValueField } from './SpotHeightControls';
import { PropertiesEditor } from './PropertiesEditor';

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
        <div style={_section} key={selected.id}>
          <div style={{ color: '#aaa', marginBottom: 4 }}>
            Selected shape · {selected.points.length} corners · {mapData.layers[selected.layerIndex]?.name}
          </div>
          <label className="shape-field">
            <span>Name</span>
            <ValueField value={selected.name} commit="live" format={(s) => s} parse={(t) => t.trim()} width={150} label="Shape name"
              title="The shape's name, shown on the map when it fits"
              onChange={(n, merge) => updateShape(selected.id, { name: n }, merge)} />
          </label>
          <label className="shape-field" title="The shape's type: house, field, square… It sets the colour">
            <span>Type</span>
            <ValueField value={selected.type} commit="live" format={(s) => s} parse={(t) => t.trim()} width={150} label="Shape type" list="shape-types"
              title="The shape's type: house, field, square… It sets the colour"
              onChange={(t, merge) => updateShape(selected.id, { type: t }, merge)} />
          </label>
          <PropertiesEditor properties={selected.object.properties ?? []}
            onChange={(properties, merge) => updateShape(selected.id, { properties }, merge)} />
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
