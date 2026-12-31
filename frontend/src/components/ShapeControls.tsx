import React from 'react';
import { useMapStore } from '../store/mapStore';
import { shownOverlays, useViewStore } from '../store/viewStore';
import type { ShapeMode } from '../store/viewStore';
import { isObjectLayer } from '../types/tmj';
import { readShapes, readToolShapes } from '../utils/shapes';
import type { FreeShape } from '../utils/shapes';
import { labelPoint } from '../utils/regions';
import { objectColor } from '../canvas/canvasUtils';
import { copyGhostShape, planToPlace, removeShapeCorner, whyNotCopied } from '../tools/shapeTool';
import { MapLink, relation } from './LineControls';
import { OverlapList } from './OverlapList';
import { useGhostShapes, useRelatedMaps, useShapesAcross } from './useAcrossMaps';
import { objectKey, refinedByIndex, refinesOf } from '../utils/crossScale';
import { SHAPES } from '../utils/crossScaleShapes';
import { useWorldSetStore } from '../store/worldSetStore';
import { resolveMetersPerUnit, resolveUnits } from '../data/mapScales';
import type { UnitSystem } from '../data/mapScales';
import { CEILING_TYPE, HEADROOM_PROPERTY, OPEN_CEILING_TYPE, ceilingHeadroomCm, ceilingProperties, isCeilingType, shapeType } from '../utils/ceilings';
import { formatHeight, parseHeightToCm } from '../utils/heightGrid';
import { pixelsPerMeter } from '../utils/lines';
import { levelMapName, parseLevelMapName } from '../utils/floorPlans';
import { shownMirrored } from '../utils/mapHistory';
import { makeUnique } from '../utils/floorPlanLibrary';
import {
  copyCentre, copyProperties, describeUses, freePlanName, hasOutline, mirroredCopy, normalTurn, otherProperties, planCopy, planOf, planUses, readCopy, turnedCopy,
} from '../utils/planCopies';
import { MIN_SHAPE_CORNERS } from '../tools/shapeEditor';
import { DeleteCornerButton } from './DeleteCornerButton';
import { GROWS, ValueField } from './SpotHeightControls';
import { PropertiesEditor } from './PropertiesEditor';
import { ChoiceField } from './ChoiceField';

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
  { mode: 'floorplan', label: 'Floor plan', hint: 'Place copies of a floor plan from the world set\'s library' },
];

const _HINTS: Record<ShapeMode, string> = {
  select: 'Click inside a shape to select it. Drag it to move it, its corners to reshape it, a midpoint to add a corner, and the round handle above it to turn it.',
  polygon: 'Click to add corners. Click the first corner, double-click or press Enter to close the shape. Esc cancels.',
  rectangle: 'Drag from one corner to the other. Turn it afterwards in Select.',
  floorplan: 'Click to place a copy, turned and mirrored like the selected one. Drag the selected copy to move it, and its round handle to turn it.',
};

/** A shape's name in the list: its own, else its type, else "Shape <id>". */
const _label = (s: FreeShape) => s.name || planOf(s.object) || s.type || `Shape ${s.id}`;

/** Ceilings are drawn as dashed outlines of this colour (MapCanvas). */
const _CEILING_COLOR = '#8a5cc4';

/** A small square in a shape type's colour. */
const Swatch: React.FC<{ type: string }> = ({ type }) => (
  <span style={{ display: 'inline-block', width: 10, height: 10, flex: '0 0 10px', background: isCeilingType(type) ? _CEILING_COLOR : objectColor(type), opacity: 0.8 }} />
);

/** A ceiling's headroom in the map's units; blank while it has none. */
const HeadroomField: React.FC<{ cm: number | null; units: UnitSystem; commit: 'change' | 'live'; onChange: (cm: number, merge?: string) => void }> = ({ cm, units, commit, onChange }) => (
  <label className="shape-field" title="From the floor up to this ceiling. The floor above, or the ground, stays the limit">
    <span>Headroom</span>
    <ValueField<number | null> value={cm} commit={commit} width={60} label="Headroom"
      title="From the floor up to this ceiling" format={(v) => (v === null ? '' : formatHeight(v, units).replace(/ (m|ft)$/, '').replace(/,/g, ''))}
      parse={(t) => { const v = parseHeightToCm(t, units); return v !== null && v > 0 ? v : null; }}
      onChange={(v, merge) => { if (v !== null) onChange(v, merge); }} />
    {units === 'imperial' ? 'ft' : 'm'}
  </label>
);

/** What an open ceiling does. */
const _OPEN_HINT = 'An open ceiling takes away the roof over a patio, porch or courtyard. The floor of a level above still covers what\'s under it.';

/** Floor plan mode: the plan to place, or why none can be. */
const PlanPicker: React.FC = () => {
  const mapData = useMapStore((s) => s.mapData);
  const mapName = useMapStore((s) => s.mapName);
  const plans = useWorldSetStore((s) => s.floorPlans);
  const units = useWorldSetStore((s) => s.activeWorldSet?.units);
  const placing = useViewStore((s) => s.placingPlan);
  const setPlacing = useViewStore((s) => s.setPlacingPlan);
  const plan = planToPlace(plans, placing);
  const warning = parseLevelMapName(mapName) ? "Floor plans are placed on maps, not on a floor plan's own levels."
    : !plan ? 'No floor plans yet. Make one with + New in the left panel\'s Floor plans section.'
      : !resolveMetersPerUnit(mapData ?? undefined, units) ? "This map has no scale, so a copy's size isn't known. Set it in File → Map Properties."
        : !hasOutline(plan) ? `"${plan.name}" has nothing on its level 0, so it has no outline to place.` : null;
  return (
    <>
      {plan && (
        <label className="shape-field" title="The floor plan a click places">
          <span>Plan</span>
          <select value={plan.name} onChange={(e) => setPlacing(e.target.value)} aria-label="Floor plan to place" style={{ width: 120, ...GROWS }}>
            {plans.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
        </label>
      )}
      {warning && <div style={{ ..._note, color: '#fbbf24' }}>{warning}</div>}
    </>
  );
};

/**
 * On a floor plan's level: see it mirrored, as its mirrored copies look on maps, or as drawn
 * (#108). It stays that way in every tool until switched back or another map is opened.
 */
const MirrorSwitch: React.FC = () => {
  const mirrored = useViewStore((s) => s.planMirrored);
  const change = (on: boolean) => { useViewStore.getState().setPlanMirrored(on); shownMirrored(on); };
  return (
    <label className="shape-switch" title="See the floor plan flipped left to right, as its mirrored copies look on maps. You can edit it either way; the saved plan isn't flipped">
      <input type="checkbox" checked={mirrored} onChange={(e) => change(e.target.checked)} />
      ⇋ Show mirrored
    </label>
  );
};

/** The selected shape from another map (#82): what it is, Copy to this map, and Open. */
const GhostControls: React.FC = () => {
  const key = useViewStore((s) => s.selectedGhost);
  const { ghosts } = useShapesAcross();
  const store = useMapStore();
  const ghost = ghosts.find((g) => g.ghost.key === key)?.ghost;
  if (!ghost) return null;
  const { source, object, name } = ghost;
  const problem = whyNotCopied(store, ghost);
  return (
    <div style={_section}>
      <div style={{ color: '#aaa', marginBottom: 4 }}>From {relation(source.depth)} <strong>{source.name}</strong> (read-only)</div>
      <div style={{ marginBottom: 4 }}>{name || <span style={{ color: '#888' }}>(unnamed)</span>}{object.type ? ` · ${object.type}` : ''}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {source.depth < 0 && (
          <button className="btn-primary" style={{ fontSize: 11 }} disabled={problem !== null}
            title={problem ?? "Copy the part of this shape on this map (a floor plan's copy whole), to refine it here. It's linked to the original, and replaces it in this map's area."}
            onClick={() => copyGhostShape(store, ghost)}>Copy to this map</button>
        )}
        <button className="btn-secondary" style={{ fontSize: 11 }} onClick={() => useViewStore.getState().requestOpenMap(source.name)}>Open {source.name}</button>
      </div>
    </div>
  );
};

/** How the selected shape is linked to other maps' (#82): the one it refines, and the maps that refine it. */
const ShapeLinks: React.FC<{ shape: FreeShape }> = ({ shape }) => {
  const { mapData, mapName } = useMapStore();
  const related = useRelatedMaps();
  const open = useViewStore((s) => s.requestOpenMap);
  if (!mapData) return null;
  const src = refinesOf(shape.object);
  const srcMap = src ? related.find((m) => m.name === src.map) : undefined;
  const original = srcMap && readShapes(srcMap.map, false).find((s) => s.id === src!.id);
  const refinedOn = (refinedByIndex(mapName, mapData, related, SHAPES.refiners).get(objectKey(mapName, shape.id)) ?? []).filter((n) => n !== mapName);
  return (
    <>
      {src && (
        <div style={{ marginBottom: 4 }} title="This map's version shows in this map's area, on every map. Remove the refines property to unlink it.">
          Refines {original ? <>"{_label(original)}" on </> : null}<MapLink name={src.map} onOpen={open} />
          {srcMap && !original && <span style={{ color: '#fbbf24' }}>(that shape no longer exists)</span>}
        </div>
      )}
      {refinedOn.length > 0 && (
        <div style={{ marginBottom: 4 }} title="Those maps' versions show inside their areas. In other tools, they replace this one there">
          Refined on: {refinedOn.map((n) => <MapLink key={n} name={n} onOpen={open} />)}
        </div>
      )}
    </>
  );
};

/** The selected copy of a floor plan: its name, plan, turn, mirroring and properties. */
const CopyControls: React.FC<{ shape: FreeShape }> = ({ shape }) => {
  const { mapData, updateShape, deleteShape } = useMapStore();
  const plans = useWorldSetStore((s) => s.floorPlans);
  const uses = useWorldSetStore((s) => s.floorPlanUses);
  const units = useWorldSetStore((s) => s.activeWorldSet?.units);
  const mapName = useMapStore((s) => s.mapName);
  const o = shape.object;
  const copy = readCopy(o)!;
  const plan = plans.find((p) => p.name === copy.plan);
  const ppm = mapData && pixelsPerMeter(mapData, resolveMetersPerUnit(mapData, units));
  const swap = (name: string) => {
    const next = plans.find((p) => p.name === name);
    const fields = next && ppm ? planCopy(next, ppm, copyCentre(o), copy, otherProperties(o)) : null;
    if (fields) updateShape(shape.id, { copy: fields });
  };
  const unique = () => {
    const name = window.prompt(`Copy the floor plan "${copy.plan}" for this building only. The new plan's name:`, freePlanName(copy.plan, plans));
    if (name?.trim()) makeUnique(shape.id, name).catch((e) => window.alert(e instanceof Error ? e.message : String(e)));
  };
  return (
    <div style={_section}>
      <div style={{ color: '#aaa', marginBottom: 4 }}>
        Selected floor plan · {mapData?.layers[shape.layerIndex]?.name}
      </div>
      <label className="shape-field">
        <span>Name</span>
        <ValueField value={shape.name} commit="live" format={(s) => s} parse={(t) => t.trim()} width={150} label="Copy name"
          title="This building's own name; without one, the map shows the floor plan's"
          onChange={(n, merge) => updateShape(shape.id, { name: n }, merge)} />
      </label>
      <label className="shape-field" title="The floor plan this is a copy of">
        <span>Plan</span>
        <select value={copy.plan} onChange={(e) => swap(e.target.value)} aria-label="Floor plan" style={{ width: 120, ...GROWS }}>
          {!plan && <option value={copy.plan}>{copy.plan} (missing)</option>}
          {plans.map((p) => <option key={p.name} value={p.name} disabled={!hasOutline(p)}>{p.name}</option>)}
        </select>
      </label>
      {!plan && <div style={{ ..._note, color: '#fbbf24' }}>This plan isn't in the world set's library. Pick another, or delete the copy.</div>}
      <label className="shape-field">
        <span>Turn °</span>
        <ValueField value={copy.rotation} commit="live" format={(v) => String(v)} width={60} label="Turn in degrees"
          parse={(t) => { const v = Number(t); return t.trim() !== '' && Number.isFinite(v) ? normalTurn(v) : null; }}
          title="Degrees clockwise"
          onChange={(v, merge) => updateShape(shape.id, { copy: turnedCopy(o, v) }, merge)} />
      </label>
      <label className="shape-field" title="Flip the building left to right, as seen on its plan before turning">
        <span>Mirror</span>
        <input type="checkbox" checked={copy.mirror} onChange={() => updateShape(shape.id, { copy: mirroredCopy(o) })} />
      </label>
      <ShapeLinks shape={shape} />
      <PropertiesEditor properties={otherProperties(o)}
        onChange={(properties, merge) => updateShape(shape.id, { copy: { properties: copyProperties(copy.plan, copy.mirror, properties) } }, merge)} />
      {plan && mapData && <div style={_note}>"{plan.name}" is {describeUses(planUses(uses, plan.name, { name: mapName, map: mapData }).total)}: editing it changes every copy.</div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {plan && (
          <>
            <button className="btn-secondary" style={{ fontSize: 11 }} title="Open the floor plan's level 0"
              onClick={() => useViewStore.getState().requestOpenMap(levelMapName(plan.name, 0), copy.mirror)}>Open plan</button>
            <button className="btn-secondary" style={{ fontSize: 11 }} title="Give this building a floor plan of its own, starting as it is now" onClick={unique}>Make unique…</button>
          </>
        )}
        <button className="btn-danger" style={{ fontSize: 11 }} title="Delete this copy (Delete); the floor plan stays in the library"
          onClick={() => { deleteShape(shape.id); useViewStore.getState().selectShape(null); }}>Delete copy</button>
      </div>
    </div>
  );
};

/**
 * The Shapes tool's panel (#63): what a click does, the type for new shapes, the selected
 * shape (name, type, properties, delete), and the map's shapes by layer.
 */
export const ShapeControls: React.FC = () => {
  const { mapData, mapName, activeLayerIndex, updateShape, deleteShape } = useMapStore();
  const mode = useViewStore((s) => s.shapeMode);
  const setMode = useViewStore((s) => s.setShapeMode);
  const newType = useViewStore((s) => s.newShapeType);
  const setNewType = useViewStore((s) => s.setNewShapeType);
  const selectedId = useViewStore((s) => s.selectedShapeId);
  const selectShape = useViewStore((s) => s.selectShape);
  const selectedGhost = useViewStore((s) => s.selectedGhost);
  const { ghosts } = useShapesAcross();
  const others = useGhostShapes();
  const newHeadroom = useViewStore((s) => s.newCeilingHeadroomCm);
  const defaultUnits = useWorldSetStore((s) => s.activeWorldSet?.units);
  const { above, below } = shownOverlays(useViewStore()).shapes;
  if (!mapData) return null;
  const all = readToolShapes(mapData, false);
  const shown = new Set(readToolShapes(mapData).map((s) => s.id));
  const units = resolveUnits(mapData, defaultUnits);
  const newCeiling = isCeilingType(shapeType(newType)), newOpen = shapeType(newType) === OPEN_CEILING_TYPE;
  const selected = all.find((s) => s.id === selectedId && shown.has(s.id)) ?? null;
  const ceiling = selected?.type === CEILING_TYPE, openCeiling = selected?.type === OPEN_CEILING_TYPE;
  const types = [...new Set([...SHAPE_TYPES, CEILING_TYPE, OPEN_CEILING_TYPE, ...all.map((s) => s.type).filter(Boolean)])].sort();
  const layer = mapData.layers[activeLayerIndex];
  const byLayer = new Map<number, FreeShape[]>();
  for (const s of all) byLayer.set(s.layerIndex, [...(byLayer.get(s.layerIndex) ?? []), s]);

  return (
    <div className="shape-controls">
      {parseLevelMapName(mapName) && <MirrorSwitch />}
      <div className="mode-row" style={{ padding: '0 0 6px' }}>
        {_MODES.map((m) => (
          <button key={m.mode} className={`tool-btn${mode === m.mode ? ' active' : ''}`} title={m.hint}
            onClick={() => { setMode(m.mode); useViewStore.getState().setDraftLine(null); }}>
            {m.label}
          </button>
        ))}
      </div>
      <div style={_note}>{_HINTS[mode]}</div>
      {mode === 'floorplan' && <PlanPicker />}
      {mode !== 'select' && mode !== 'floorplan' && (
        <>
          <label className="shape-field" title="The type new shapes get; it sets their colour">
            <span>Type</span>
            <ChoiceField value={newType.trim()} options={types} label="Type for new shapes" none="None" newLabel="New type…" width={120}
              onChange={(t) => setNewType(t)} />
          </label>
          {newCeiling && (
            <>
              {!newOpen && <HeadroomField cm={newHeadroom} units={units} commit="change" onChange={useViewStore.getState().setNewCeilingHeadroomCm} />}
              <div style={_note}>{newOpen ? _OPEN_HINT : 'A ceiling sets the headroom inside it, such as a low passage or a tall hall.'} New ones go on the "Ceilings" layer.</div>
            </>
          )}
          {!newCeiling && layer && !isObjectLayer(layer) && (
            <div style={{ ..._note, color: '#fbbf24' }}>
              The active layer "{layer.name}" is a tile layer, so new shapes go on the layer with the most shapes of their type, or a new "Shapes" layer. Pick an object layer to put them there instead.
            </div>
          )}
        </>
      )}
      {!selected && <GhostControls />}
      {selected && planOf(selected.object) !== null && <CopyControls key={selected.id} shape={selected} />}
      {selected && planOf(selected.object) === null && (
        <div style={_section} key={selected.id}>
          <div style={{ color: '#aaa', marginBottom: 4 }}>
            Selected {ceiling ? 'ceiling' : openCeiling ? 'open ceiling' : 'shape'} · {selected.points.length} corners · {mapData.layers[selected.layerIndex]?.name}
          </div>
          <label className="shape-field">
            <span>Name</span>
            <ValueField value={selected.name} commit="live" format={(s) => s} parse={(t) => t.trim()} width={150} label="Shape name"
              title="The shape's name, shown on the map when it fits"
              onChange={(n, merge) => updateShape(selected.id, { name: n }, merge)} />
          </label>
          <label className="shape-field" title="The shape's type: house, field, square… It sets the colour">
            <span>Type</span>
            <ChoiceField value={selected.type} options={types} label="Shape type" none="None" newLabel="New type…" width={150}
              title="The shape's type: house, field, square… It sets the colour"
              onChange={(t, merge) => updateShape(selected.id, { type: t }, merge)} />
          </label>
          {ceiling && (
            <>
              <HeadroomField cm={ceilingHeadroomCm(selected.object)} units={units} commit="live" onChange={(headroomCm, merge) => updateShape(selected.id, { headroomCm }, merge)} />
              {ceilingHeadroomCm(selected.object) === null && <div style={{ ..._note, color: '#fbbf24' }}>Without a headroom it has no effect.</div>}
            </>
          )}
          {openCeiling && !(newOpen && (mode === 'polygon' || mode === 'rectangle')) && <div style={_note}>{_OPEN_HINT}</div>}
          {!ceiling && !openCeiling && <ShapeLinks shape={selected} />}
          <PropertiesEditor properties={(selected.object.properties ?? []).filter((p) => !ceiling || p.name !== HEADROOM_PROPERTY)}
            reserved={ceiling ? [HEADROOM_PROPERTY] : undefined}
            onChange={(properties, merge) => {
              const cm = ceiling ? ceilingHeadroomCm(selected.object) : null;
              updateShape(selected.id, { properties: cm === null ? properties : ceilingProperties(properties, cm) }, merge);
            }} />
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
              const visible = shown.has(s.id), headroom = s.type === CEILING_TYPE ? ceilingHeadroomCm(s.object) : null;
              return (
                <button key={s.id} className="layer-item"
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, width: '100%', border: 'none', color: 'inherit', textAlign: 'left',
                    cursor: 'pointer', padding: '2px 4px', background: s.id === selectedId ? '#3a3a20' : 'transparent', opacity: visible ? 1 : 0.5,
                  }}
                  title={visible ? 'Select this shape and centre the map on it' : 'Hidden: show it (or its layer) to edit it. Click to centre the map on it.'}
                  onClick={() => {
                    if (visible) { selectShape(s.id); if (mode !== 'floorplan' || planOf(s.object) === null) setMode('select'); }
                    useViewStore.getState().requestCentre(labelPoint(s.points));
                  }}>
                  <Swatch type={s.type} />
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{_label(s)}</span>
                  {s.name && s.type && <span style={{ color: '#888', fontSize: 11 }}>{s.type}</span>}
                  {headroom !== null && <span style={{ color: '#888', fontSize: 11 }}>↕ {formatHeight(headroom, units)}</span>}
                </button>
              );
            })}
          </details>
        ))}
      </div>
      <OverlapList noun="shape" ghosts={ghosts.map((g) => g.ghost)} hidden={others.filter((g) => !(g.source.depth < 0 ? above : below)).length}
        swatch={(g) => <span style={{ display: 'inline-flex', marginRight: 6 }}><Swatch type={g.object.type} /></span>} label={(g) => g.name || g.object.type || `Shape ${g.object.id}`}
        selected={selectedId === null ? selectedGhost : null}
        onPick={(g) => { selectShape(null); setMode('select'); useViewStore.getState().setSelectedGhost(g.key); }} />
    </div>
  );
};
