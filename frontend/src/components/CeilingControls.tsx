import React from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import type { UnitSystem } from '../data/mapScales';
import { formatHeight, parseHeightToCm } from '../utils/heightGrid';
import { CEILING_TYPE, mapHeadroomCm, mapSlabCm, readCeilings, slabCm } from '../utils/ceilings';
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
 * The Height tool's Ceiling panel (#45): what lies above this level, and the map's own headroom
 * and floor thickness. The ceiling over part of a map, such as one room, is a shape of type
 * "ceiling", drawn with the Shapes tool: a note says so.
 */
export const CeilingControls: React.FC<{ units: UnitSystem }> = ({ units }) => {
  const { mapData, setMapLength } = useMapStore();
  const worldSlabM = useWorldSetStore((s) => s.activeWorldSet?.floorSlabM);
  const ctx = useCeilingContext();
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
  const defaultSlab = slabCm({ ...mapData, properties: [] }, worldSlabM);

  // What's above this level
  const levelNames = [...new Set(ctx.above.map((l) => l.name))];
  const top = ctx.level && formatHeight(ctx.level.roofCm, units);
  const above = ctx.level && !levelNames.length ? `The top level: ${top} under the roof` : levelNames.length
    ? `Below ${levelNames.map((n) => `'${n}'`).join(', ')} (Z ${ctx.above[0].z > 0 ? '+' : ''}${ctx.above[0].z}${ctx.above.some((l) => l.z !== ctx.above[0].z) ? ' and up' : ''})`
    : ctx.ground ? `Under the ground of '${ctx.ground.name}'`
    : ctx.place ? 'Nothing above this level: open sky' : 'Not placed in a world set: only this map\'s own ceilings count';

  return (
    <div className="ceiling-controls">
      <div style={{ color: '#aaa', marginBottom: 4 }} title={ctx.level
        ? `The next level up with something over a spot is its ceiling; elsewhere the roof, ${top} up.`
        : 'Levels share a parent map; the next level up covering a spot is its ceiling'}>
        Level Z {ctx.z > 0 ? '+' : ''}{ctx.z} · {above}
      </div>
      <label style={{ display: 'block', marginBottom: 4 }}>
        Whole map's headroom ({unit}){' '}
        <ValueField<Optional> value={mapHeadroomCm(mapData) ?? 'unset'} format={optionalText} parse={optional(1)} commit="change" width={60}
          title={`Ceiling height above the floor all over this map, wherever no ceiling shape or level above sets a lower one. Blank: ${top ? `${top}, from the level's story height` : 'none (open sky, or the level above)'}.`}
          placeholder={ctx.level && text(ctx.level.roofCm)}
          onChange={(v) => setMapLength('headroom', v === 'unset' ? null : v)} />
      </label>
      {ctx.level && (
        <div style={{ color: '#888', marginBottom: 6 }}>
          This level's story height is {formatHeight(ctx.level.roofCm + ctx.level.slabCm, units)}: {top} of headroom and
          a {formatHeight(ctx.level.slabCm, units)} floor above. Change it in the floor plan's <strong>Edit…</strong> dialog.
        </div>
      )}
      <label style={{ display: 'block', marginBottom: 6 }}>
        Floor thickness ({unit}){' '}
        <ValueField<Optional> value={mapSlabCm(mapData) ?? 'unset'} format={optionalText} parse={optional(0)} commit="change" width={60}
          title={`Thickness of this map's floor: the level below's ceiling is this much under it. Blank: the world set's ${formatHeight(defaultSlab, units)}.`}
          placeholder={text(defaultSlab)}
          onChange={(v) => setMapLength('slab', v === 'unset' ? null : v)} />
      </label>
      <div className="ceiling-note">
        <strong>Just one room or area?</strong> Use the <strong>Shapes</strong> tool: draw a shape of type <strong>ceiling</strong> and
        set its headroom, or <strong>ceiling (open)</strong> for a patio or porch with no roof. {count > 0 && `This map has ${count} ceiling shape${count === 1 ? '' : 's'}.`}
        <button className="btn-secondary" style={{ display: 'block', fontSize: 11, marginTop: 4 }}
          title="Go to the Shapes tool, ready to draw a rectangular ceiling" onClick={_drawCeiling}>Draw a ceiling in Shapes</button>
      </div>
    </div>
  );
};
