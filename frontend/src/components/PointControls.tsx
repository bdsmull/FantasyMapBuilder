import React from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { isObjectLayer } from '../types/tmj';
import type { TmjMap } from '../types/tmj';
import { deletePoint, kindFootprint, locationKindsFor, mapPixelsPerMeter, worldOriginMarker } from '../tools/pointTool';
import { defaultOriginPixel } from '../utils/worldCoords';
import {
  CHANCE_PROPERTY, DEFAULT_GROUP_RULE, GROUP_PROPERTY, groupRule, groupsInUse, isTogether, normalFacing, ownProperties, readGroupRules,
  readLocations, startingTogether,
} from '../utils/locations';
import type { Location } from '../utils/locations';
import { kindFor, kindsByCategory } from '../data/locationKinds';
import type { LocationKind } from '../data/locationKinds';
import { groupColor } from '../canvas/locationRenderer';
import { unusedLocations } from '../utils/locationChoice';
import { GROWS, ValueField } from './SpotHeightControls';
import { PropertiesEditor } from './PropertiesEditor';
import { ChoiceField } from './ChoiceField';

const _note: React.CSSProperties = { color: '#888', marginBottom: 4 };
const _section: React.CSSProperties = { borderTop: '1px solid #333', paddingTop: 4, marginBottom: 6 };
/** Kinds with more locations than this start folded in the list. */
const _FOLD_OVER = 30;

/** A location's name as shown: its own, else its kind's and its ID ("Chest 12"), else "Point <id>". */
export function locationLabel(l: Location, kind: LocationKind | null): string {
  return l.name || `${kind?.name ?? (l.type || 'Point')} ${l.id}`;
}

/** The map's points and locations (all, shown or not), in layer order, with their layer's name. */
export function listPoints(map: TmjMap): Array<{ location: Location; layer: string; layerVisible: boolean }> {
  return readLocations(map, false).map((location) => {
    const layer = map.layers[location.layerIndex];
    return { location, layer: layer.name, layerVisible: layer.visible };
  });
}

const _num = (digits: number) => (v: number) => (Math.round(v * 10 ** digits) / 10 ** digits).toString();
const _parseNum = (min: number, max = Infinity) => (t: string): number | null => {
  const v = Number(t.replace(',', '.').trim());
  return t.trim() !== '' && Number.isFinite(v) && v >= min && v <= max ? v : null;
};
const _parseInt = (t: string): number | null => (/^\s*\d+\s*$/.test(t) ? parseInt(t, 10) : null);

/** A small square in a group's colour. */
const GroupSwatch: React.FC<{ group: string }> = ({ group }) => (
  <span style={{ display: 'inline-block', width: 10, height: 10, flex: '0 0 10px', borderRadius: 5, border: `2px solid ${groupColor(group)}` }} />
);

/** The kind picker: a plain point, the kinds in force, and the location's own type if no kind has it. */
const KindSelect: React.FC<{ value: string; kinds: LocationKind[]; onChange: (id: string) => void; label: string }> = ({ value, kinds, onChange, label }) => {
  const known = !value || kinds.some((k) => k.id.toLowerCase() === value.toLowerCase());
  return (
    <select value={known ? (kindFor(value, kinds)?.id ?? '') : value} onChange={(e) => onChange(e.target.value)} aria-label={label} style={{ width: 120, ...GROWS }}>
      <option value="">Plain point</option>
      {kindsByCategory(kinds).map(({ category, kinds: ks }) => {
        const options = ks.map((k) => <option key={k.id} value={k.id}>{k.icon} {k.name}</option>);
        return category ? <optgroup key={category} label={category}>{options}</optgroup> : options;
      })}
      {!known && <option value={value}>{value} (no such kind)</option>}
    </select>
  );
};

/** The selected location: name, kind, facing, footprint, chance, group and properties. */
const SelectedLocation: React.FC<{ loc: Location; kinds: LocationKind[]; groups: string[]; layerName: string }> = ({ loc, kinds, groups, layerName }) => {
  const mapData = useMapStore((s) => s.mapData)!;
  const updateLocation = useMapStore((s) => s.updateLocation);
  const setSelectedId = useViewStore((s) => s.setSelectedObjectId);
  const kind = kindFor(loc.type, kinds);
  const ppm = mapPixelsPerMeter(mapData);
  // Footprint sizes in meters when the map has a scale, else map pixels
  const unit = ppm ? 'm' : 'px', toUnit = (px: number) => (ppm ? px / ppm : px), fromUnit = (v: number) => (ppm ? v * ppm : v);
  const change = (changes: Parameters<typeof updateLocation>[1], merge?: string) => updateLocation(loc.id, changes, merge);
  const rule = loc.group ? groupRule(readGroupRules(mapData), loc.group) : null;
  return (
    <div style={_section}>
      <div style={{ color: '#aaa', marginBottom: 4 }}>Selected · {kind ? `${kind.icon} ${kind.name}` : loc.type || 'Plain point'} · {layerName}</div>
      <label className="shape-field">
        <span>Name</span>
        <ValueField value={loc.name} format={(s) => s} commit="live" width={150} label="Point name"
          parse={(t) => (t.trim() || kind ? t.trim() : null)}
          title={kind ? 'Optional: e.g. "Quest chest"' : "The point's name"}
          onChange={(n, merge) => change({ name: n }, merge)} />
      </label>
      <label className="shape-field" title="Changing the kind gives the point that kind's footprint">
        <span>Kind</span>
        <KindSelect value={loc.type} kinds={kinds} label="Point kind"
          onChange={(id) => { const k = kindFor(id, kinds); change({ type: id, footprint: kindFootprint(mapData, k) }); }} />
      </label>
      <label className="shape-field" title="Which way it faces: degrees clockwise from up the map. Or drag the round handle on the map.">
        <span>Facing °</span>
        <ValueField value={loc.facing} format={_num(0)} parse={_parseNum(-360, 360)} commit="live" width={60} label="Facing"
          title="Degrees clockwise from up the map" onChange={(v, merge) => change({ facing: normalFacing(v) }, merge)} />
      </label>
      <div className="shape-field" style={{ gap: 4 }}>
        <span title="The area it takes up, turned with its facing: across × along">Footprint</span>
        {loc.footprint ? (
          <>
            <ValueField value={toUnit(loc.footprint.w)} format={_num(2)} parse={_parseNum(0.01)} commit="live" width={36} label="Footprint width"
              title={`Width across its facing (${unit})`} onChange={(v, merge) => change({ footprint: { w: fromUnit(v), l: loc.footprint!.l } }, merge)} />
            ×
            <ValueField value={toUnit(loc.footprint.l)} format={_num(2)} parse={_parseNum(0.01)} commit="live" width={36} label="Footprint length"
              title={`Length along its facing (${unit})`} onChange={(v, merge) => change({ footprint: { w: loc.footprint!.w, l: fromUnit(v) } }, merge)} />
            {unit}
            <button className="btn-secondary btn-small" title="Make it a point with no area" onClick={() => change({ footprint: null })}>×</button>
          </>
        ) : (
          <button className="btn-secondary btn-small" title={kind?.footprintM ? `Give it the ${kind.name.toLowerCase()}'s footprint` : 'Give it a 1 × 1 footprint'}
            onClick={() => change({ footprint: kindFootprint(mapData, kind) ?? { w: fromUnit(1), l: fromUnit(1) } })}>Add</button>
        )}
      </div>
      <label className="shape-field" title="How likely a game is to use this spot. 100% is always: a fixed prop.">
        <span>Chance %</span>
        <ValueField value={loc.chance * 100} format={_num(0)} parse={_parseNum(0, 100)} commit="live" width={44} label="Chance"
          title="0–100: how likely it's used" onChange={(v, merge) => change({ chance: v / 100 }, merge)} />
      </label>
      {rule && isTogether(rule) && (
        <div style={_note}>
          {loc.chance > 0
            ? `"${loc.group}" is used all together, with a ${_num(0)(rule.together * 100)}% chance, so this point's own chance doesn't count.`
            : `At 0% it's never used, even when the rest of "${loc.group}" is.`}
        </div>
      )}
      <label className="shape-field" title="Locations with the same group are chosen together: see Groups below">
        <span>Group</span>
        <ChoiceField value={loc.group} options={groups} label="Group" none="None" newLabel="New group…" width={120}
          title="The group it's chosen with, e.g. Bedroom chests" onChange={(g, merge) => change({ group: g }, merge)} />
      </label>
      <PropertiesEditor properties={ownProperties(loc.object)} reserved={[CHANCE_PROPERTY, GROUP_PROPERTY]}
        onChange={(properties, merge) => change({ properties }, merge)} />
      <button className="btn-danger" style={{ fontSize: 11 }} title="Delete this point (Delete)"
        onClick={() => { deletePoint(useMapStore.getState(), loc.id); setSelectedId(null); }}>
        Delete point
      </button>
    </div>
  );
};

/** The map's groups: each one's colour, name (rename) and rule (how many of its locations are used, or all together). */
const Groups: React.FC<{ map: TmjMap; locations: Location[] }> = ({ map, locations }) => {
  const setGroupRule = useMapStore((s) => s.setGroupRule);
  const renameGroup = useMapStore((s) => s.renameGroup);
  const groups = groupsInUse(locations);
  if (groups.size === 0) return null;
  const rules = readGroupRules(map);
  return (
    <div style={_section}>
      <div style={{ color: '#aaa', marginBottom: 2 }} title="Use some: a game uses between the two numbers of a group's locations, picking by their chances. All together: all of them or none, by one chance.">Groups</div>
      {/* Rows by position, not name: renaming a group mustn't remount its field mid-word */}
      {[...groups.entries()].map(([g, n], i) => {
        const rule = groupRule(rules, g);
        return (
          <div key={i} style={{ marginBottom: 4 }}>
            <div className="prop-row">
              <GroupSwatch group={g} />
              <ValueField value={g} format={(s) => s} parse={(t) => (t.trim() ? t.trim() : null)} commit="live" width={110}
              label={`Group ${g}`} title="The group's name (renames it on every point in it)"
                onChange={(to, merge) => renameGroup(g, to, merge)} />
              <span style={{ color: '#888', width: 'auto' }}>{n} point{n === 1 ? '' : 's'}</span>
            </div>
            <div className="prop-row" style={{ paddingLeft: 14 }}>
              <select value={isTogether(rule) ? 'together' : 'some'} aria-label={`How ${g} is used`} style={{ maxWidth: 96 }}
                title="Use some: that many of them. All together: every one of them, or none"
                onChange={(e) => setGroupRule(g, e.target.value === 'together'
                  ? { together: startingTogether(locations.filter((l) => l.group === g)) } : DEFAULT_GROUP_RULE)}>
                <option value="some">Use some</option>
                <option value="together">All together</option>
              </select>
              {isTogether(rule) ? (
                <>
                  <ValueField value={rule.together * 100} format={_num(0)} parse={_parseNum(0, 100)} commit="live" width={36} label={`Chance of ${g}`}
                    title="How likely all of them are used, 0–100%. Otherwise none is" onChange={(v, merge) => setGroupRule(g, { together: v / 100 }, merge)} />
                  %
                </>
              ) : (
                <>
                  <ValueField value={rule.min} format={String} parse={_parseInt} commit="live" width={26} label={`Fewest of ${g}`}
                    title="The fewest of these a game uses" onChange={(v, merge) => setGroupRule(g, { min: v, max: Math.max(v, rule.max) }, merge)} />
                  –
                  <ValueField value={rule.max} format={String} parse={_parseInt} commit="live" width={26} label={`Most of ${g}`}
                    title="The most of these a game uses" onChange={(v, merge) => setGroupRule(g, { min: Math.min(v, rule.min), max: v }, merge)} />
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * Sample roll (#85): one possible furnishing by the default chooser, as the client libraries
 * give it. The map fades the locations it doesn't use. Roll steps through the seed's rolls
 * (as a game rolling the same map again gets them); turning it off and on starts over.
 */
const SampleRoll: React.FC<{ mapName: string; total: number; unused: number }> = ({ mapName, total, unused }) => {
  const roll = useViewStore((s) => s.sampleRoll);
  const setRoll = useViewStore((s) => s.setSampleRoll);
  return (
    <div style={_section}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#aaa', marginBottom: 4 }}
        title="Show which locations a game using the default chooser would use with this seed">
        <input type="checkbox" checked={roll.on} onChange={(e) => setRoll({ on: e.target.checked })} />
        Sample roll
      </label>
      {roll.on && (
        <>
          <div className="shape-field">
            <span>Seed</span>
            <input type="text" value={roll.seed} aria-label="Roll seed" style={{ width: 90 }}
              title="Any text or number. The same seed gives the same rolls here and in games using the client libraries"
              onChange={(e) => setRoll({ seed: e.target.value })} />
          </div>
          <div className="shape-field">
            <span>Roll</span>
            <button className="btn-secondary btn-small" disabled={roll.roll <= 1} title="The previous roll of this seed"
              onClick={() => setRoll({ roll: roll.roll - 1 })}>◀</button>
            <span style={{ minWidth: 24, textAlign: 'center', width: 'auto' }} aria-label="Roll number">{roll.roll}</span>
            <button className="btn-secondary btn-small" title="The next roll of this seed" onClick={() => setRoll({ roll: roll.roll + 1 })}>🎲 Roll again</button>
          </div>
          <div style={_note}>
            {total === 0 ? 'No locations to roll on this map.' : `Uses ${total - unused} of ${total} locations; the others are faded.`}
            {' '}A game gets the same from the client libraries with{' '}
            {roll.roll === 1
              ? <code>choose_locations("{mapName}", "{roll.seed}")</code>
              : <>roll {roll.roll} of <code>location_roller("{roll.seed}").choose_locations("{mapName}")</code></>}.
          </div>
        </>
      )}
    </div>
  );
};

/**
 * The Points tool's panel (#85): the kind for new points, the selected point or location,
 * the world origin on a root map, the map's groups, and its points by kind (click one to
 * select it and centre the map on it).
 */
export const PointControls: React.FC = () => {
  const { mapData, mapName, mapWorldSet, activeLayerIndex } = useMapStore();
  useWorldSetStore((s) => s.activeWorldSet); // re-render when the world set (roots, kinds) changes
  const origin = worldOriginMarker({ mapData, mapName, mapWorldSet });
  const selectedId = useViewStore((s) => s.selectedObjectId);
  const setSelectedId = useViewStore((s) => s.setSelectedObjectId);
  const newKind = useViewStore((s) => s.newLocationKind);
  const setNewKind = useViewStore((s) => s.setNewLocationKind);
  const roll = useViewStore((s) => s.sampleRoll);
  if (!mapData) return null;
  const kinds = locationKindsFor({ mapWorldSet });
  const unused = roll.on ? unusedLocations(mapData, mapName, roll.seed, roll.roll) : null;
  const layer = mapData.layers[activeLayerIndex];
  const all = listPoints(mapData);
  const shown = readLocations(mapData);
  const selected = shown.find((l) => l.id === selectedId) ?? null;
  const groups = [...groupsInUse(all.map((p) => p.location)).keys()];
  const rules = readGroupRules(mapData);
  // What the list shows: in a group used all together, the group's chance
  const chanceOf = (l: Location) => {
    const rule = l.group ? groupRule(rules, l.group) : null;
    return rule && isTogether(rule) && l.chance > 0 ? rule.together : l.chance;
  };
  const byKind = new Map<string, typeof all>();
  for (const p of all) {
    const k = kindFor(p.location.type, kinds)?.id ?? p.location.type;
    byKind.set(k, [...(byKind.get(k) ?? []), p]);
  }
  // The list follows the kinds' order (as in the menu); plain points and unknown types last
  const kindOrder = (id: string) => { const i = kinds.findIndex((k) => k.id === id); return i >= 0 ? i : kinds.length; };
  const kindName = (id: string) => { const k = kindFor(id, kinds); return k ? `${k.icon} ${k.name}` : id || 'Plain points'; };

  return (
    <div className="point-controls">
      <label className="shape-field" title="The kind new points get: a door, a chest, a spawn point… Its footprint comes with it.">
        <span>New</span>
        <KindSelect value={newKind} kinds={kinds} onChange={setNewKind} label="Kind for new points" />
        {mapWorldSet && (
          <button className="btn-secondary btn-small" title="Edit this world set's kinds (Edit → Prop Kinds…)"
            onClick={(e) => { e.preventDefault(); useViewStore.getState().setPropKindsOpen(true); }}>Edit…</button>
        )}
      </label>
      <div style={_note}>
        Click the map to place a point on the active object layer; click a point (or inside its footprint) to select it, drag it to move it,
        and drag the round handle to turn it. Delete removes the selected point.
        {layer && !isObjectLayer(layer) && (
          <div style={{ color: '#fbbf24', marginTop: 4 }}>
            The active layer "{layer.name}" is a tile layer; pick an object layer (left panel), or add one with + Objects, to place new points.
          </div>
        )}
      </div>
      {selected && (
        <SelectedLocation key={selected.id} loc={selected} kinds={kinds} groups={groups} layerName={mapData.layers[selected.layerIndex]?.name ?? ''} />
      )}
      {origin && (
        <div style={_section}>
          <div style={{ color: '#e8c547', marginBottom: 4 }}>World origin</div>
          <div style={_note}>
            World coordinates are meters east (x) and north (y) of the 0, 0 marker. Drag it to move it.
            {!origin.stored && ' It is stored in this map when you save.'}
          </div>
          <button className="btn-secondary btn-small" title="Put the world origin back at the map's centre (one undo step)"
            onClick={() => { const c = defaultOriginPixel(mapData); useMapStore.getState().setWorldOrigin(c.x, c.y); }}>
            Centre it
          </button>
        </div>
      )}
      <Groups map={mapData} locations={all.map((p) => p.location)} />
      <SampleRoll mapName={mapName} total={all.length} unused={unused?.size ?? 0} />
      <div style={_section}>
        <div style={{ color: '#aaa', marginBottom: 2 }}>On this map</div>
        {all.length === 0 && <div style={_note}>No points yet.</div>}
        {[...byKind.entries()].sort(([a], [b]) => kindOrder(a) - kindOrder(b) || a.localeCompare(b)).map(([k, points]) => (
          <details key={k || '-'} open={points.length <= _FOLD_OVER || points.some((p) => p.location.id === selectedId)}>
            <summary style={{ cursor: 'pointer', color: '#bbb' }}>{kindName(k)} <span style={{ color: '#777' }}>({points.length})</span></summary>
            {points.map(({ location: l, layer: layerName, layerVisible }) => {
              const visible = layerVisible && l.object.visible !== false;
              return (
                <button key={l.id} className="layer-item"
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, width: '100%', border: 'none', color: 'inherit', textAlign: 'left',
                    cursor: 'pointer', padding: '2px 4px', background: l.id === selectedId ? '#3a3a20' : 'transparent',
                    opacity: visible && !unused?.has(l.id) ? 1 : 0.45,
                  }}
                  title={visible ? `Select it and centre the map on it (on the "${layerName}" layer)` : `Hidden: on the "${layerName}" layer. Click to centre the map on it.`}
                  onClick={() => { if (visible) setSelectedId(l.id); useViewStore.getState().requestCentre({ x: l.x, y: l.y }); }}>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{locationLabel(l, kindFor(l.type, kinds))}</span>
                  {unused?.has(l.id) && <span style={{ color: '#888', fontSize: 11 }} title="Not used in this sample roll">unused</span>}
                  {chanceOf(l) < 1 && <span style={{ color: '#888', fontSize: 11 }}>{Math.round(chanceOf(l) * 100)}%</span>}
                  {l.group && <><GroupSwatch group={l.group} /><span style={{ color: '#888', fontSize: 11 }}>{l.group}</span></>}
                </button>
              );
            })}
          </details>
        ))}
      </div>
    </div>
  );
};
