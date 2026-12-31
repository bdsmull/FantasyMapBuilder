import React, { useEffect, useState } from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import type { UnitSystem } from '../data/mapScales';
import { formatHeight, parseHeightToCm } from '../utils/heightGrid';
import { CEILING_TYPE, floorAboveCm, mapLevelHeightCm, mapSlabCm, readCeilings, usualSlabCm } from '../utils/ceilings';
import { setLevelMeasure } from '../utils/floorPlanLibrary';
import { parseLevelMapName } from '../utils/floorPlans';
import { levelHeightCm, storyCm } from '../utils/planCeilings';
import { useCeilingContext } from './useCeilings';
import { ValueField } from './SpotHeightControls';

type Optional = number | 'unset';

/** Goes to the Shapes tool, set to draw ceilings. */
function _drawCeiling(): void {
  const view = useViewStore.getState();
  useMapStore.getState().setTool('shapes');
  view.setNewShapeType(CEILING_TYPE);
  view.setShapeMode('rectangle');
}

/**
 * The Height tool's Ceiling panel (#45): what lies above this level, and its height and floor
 * thickness: the map's own, or for a floor plan's level those in its plan. The ceiling over part of a map, such as one room, is a shape of type
 * "ceiling", drawn with the Shapes tool: a note says so.
 */
export const CeilingControls: React.FC<{ units: UnitSystem }> = ({ units }) => {
  const { mapData, mapName, setMapLength } = useMapStore();
  const worldSlabM = useWorldSetStore((s) => s.activeWorldSet?.floorSlabM);
  const floorPlans = useWorldSetStore((s) => s.floorPlans);
  const ctx = useCeilingContext();
  const [error, setError] = useState('');
  useEffect(() => setError(''), [mapName]);
  if (!mapData) return null;
  const unit = units === 'imperial' ? 'ft' : 'm';
  const count = readCeilings(mapData).length;
  const text = (cm: number) => formatHeight(cm, units).replace(/ (m|ft)$/, '').replace(/,/g, '');
  const optional = (min: number) => (t: string): Optional | null => {
    if (t.trim() === '') return 'unset';
    const v = parseHeightToCm(t, units);
    return v !== null && v >= min ? v : null;
  };
  const optionalText = (v: Optional) => (v === 'unset' ? '' : text(v));

  // A floor plan's level has its height and floor thickness in the plan (as its Edit… dialog does); a map has its own
  const planLevel = parseLevelMapName(mapName);
  const plan = planLevel && ctx.level ? floorPlans.find((p) => p.name === planLevel.plan) : undefined;
  const inPlan = plan?.levels.find((l) => l.z === planLevel!.z);
  const inCm = (m: number | undefined) => (m === undefined ? null : Math.round(m * 100));
  const own = planLevel ? inCm(inPlan?.heightM) : mapLevelHeightCm(mapData, ctx);
  const ownSlab = planLevel ? inCm(inPlan?.slabM) : mapSlabCm(mapData);
  const height = plan ? levelHeightCm(plan, planLevel!.z) : own;
  const set = (measure: 'height' | 'slab', v: Optional) => {
    const cm = v === 'unset' ? null : v;
    if (!planLevel) { setMapLength(measure === 'height' ? 'levelHeight' : 'slab', cm); return; }
    const m = cm === null ? undefined : cm / 100;
    setError('');
    setLevelMeasure(planLevel.plan, planLevel.z, measure === 'height' ? { heightM: m } : { slabM: m })
      .catch((e) => setError(`Not saved: ${e instanceof Error ? e.message : e}`));
  };
  const commit = planLevel ? 'done' : 'change';
  const over = floorAboveCm(ctx), overName = ctx.floorAbove?.name;

  // What's above this level
  const levelNames = [...new Set(ctx.above.map((l) => l.name))];
  const above = ctx.level && !levelNames.length ? 'The top level, under the roof' : levelNames.length
    ? `Below ${levelNames.map((n) => `'${n}'`).join(', ')} (Z ${ctx.above[0].z > 0 ? '+' : ''}${ctx.above[0].z}${ctx.above.some((l) => l.z !== ctx.above[0].z) ? ' and up' : ''})`
    : overName ? `Below '${overName}', which has no elevation, so only the height set here counts`
    : ctx.ground ? `Under the ground of '${ctx.ground.name}'`
    : ctx.place ? 'Nothing above this level: open sky' : 'Not placed in a world set: only this map\'s own ceilings count';

  return (
    <div className="ceiling-controls">
      {planLevel && !inPlan ? (
        <div style={{ color: '#aaa', marginBottom: 6 }}>This level's height and floor thickness are in its floor plan, which isn't loaded.</div>
      ) : (
        <>
          <div style={{ color: '#aaa', marginBottom: 4 }} title={ctx.level
            ? 'The next level up with something over a spot is its ceiling; elsewhere the roof'
            : 'Levels share a parent map; the next level up covering a spot is its ceiling'}>
            Level Z {ctx.z > 0 ? '+' : ''}{ctx.z} · {above}
          </div>
          <label style={{ display: 'block', marginBottom: 4 }}>
            Level height ({unit}){' '}
            <ValueField<Optional> key={mapName} value={own ?? 'unset'} format={optionalText} parse={optional(1)} commit={commit} width={60}
              title={`From this level's floor to the next one's, so it includes the floor above. Blank: ${plan ? `the floor plan's story height, ${formatHeight(storyCm(plan), units)}` : 'none (open sky, or the level above)'}.`}
              placeholder={plan && text(storyCm(plan))} onChange={(v) => set('height', v)} />
          </label>
          {height !== null && (
            <div style={{ color: '#888', marginBottom: 6 }}>
              {height > over ? <>Headroom <strong>{formatHeight(height - over, units)}</strong>: {formatHeight(height, units)} less </> : 'No headroom: the height is taken up by '}
              {overName ? `the ${formatHeight(over, units)} floor of '${overName}'` : `a ${formatHeight(over, units)} ${planLevel ? 'roof' : 'floor above'}`}
            </div>
          )}
          <label style={{ display: 'block', marginBottom: 6 }}>
            Floor thickness ({unit}){' '}
            <ValueField<Optional> key={mapName} value={ownSlab ?? 'unset'} format={optionalText} parse={optional(0)} commit={commit} width={60}
              title={`Thickness of this level's floor: the level below's ceiling is this much under it. Blank: the world set's ${formatHeight(usualSlabCm(worldSlabM), units)}.`}
              placeholder={text(usualSlabCm(worldSlabM))} onChange={(v) => set('slab', v)} />
          </label>
          {planLevel && <div style={{ color: '#888', marginBottom: 6 }}>Both are saved with the floor plan, and are in its <strong>Edit…</strong> dialog too. Undo doesn't cover them.</div>}
          {error && <div className="dialog-error">{error}</div>}
        </>
      )}
      <div className="ceiling-note">
        <strong>Just one room or area?</strong> Use the <strong>Shapes</strong> tool: draw a shape of type <strong>ceiling</strong> and
        set its headroom, or <strong>ceiling (open)</strong> for a patio or porch with no roof. {count > 0 && `This map has ${count} ceiling shape${count === 1 ? '' : 's'}.`}
        <button className="btn-secondary" style={{ display: 'block', fontSize: 11, marginTop: 4 }}
          title="Go to the Shapes tool, ready to draw a rectangular ceiling" onClick={_drawCeiling}>Draw a ceiling in Shapes</button>
      </div>
    </div>
  );
};
