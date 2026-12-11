import React, { useMemo } from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { readRegions, regionKey, regionHue, regionsAt } from '../utils/regions';
import { cellToPixel } from '../utils/worldSurface';
import { useAncestorFrames, useWorldFrame } from './useWorldFrame';
import { ValueField } from './SpotHeightControls';
import { removeRegionCorner } from '../tools/regionTool';
import { cornerRemovable, MIN_SHAPE_CORNERS } from '../tools/shapeEditor';

const _note: React.CSSProperties = { color: '#888', marginBottom: 4 };

/** A small square in a region's color. */
export const RegionSwatch: React.FC<{ name: string }> = ({ name }) => (
  <span style={{
    display: 'inline-block', width: 10, height: 10, flex: '0 0 10px', marginRight: 6, verticalAlign: 'middle',
    background: `hsla(${regionHue(name)}, 65%, 55%, 0.6)`, border: `1px solid hsl(${regionHue(name)}, 65%, 45%)`,
  }} />
);

/**
 * The Regions tool's panel (#10): the selected region's name, the map's regions, and the
 * regions of the maps above that this one lies in.
 */
export const RegionControls: React.FC = () => {
  const { mapData, mapName, updateRegion, deleteRegion } = useMapStore();
  const selectedId = useViewStore((s) => s.selectedRegionId);
  const selectRegion = useViewStore((s) => s.selectRegion);
  const drafting = useViewStore((s) => s.draftLine !== null);
  const selectedPoint = useViewStore((s) => s.selectedPoint);
  const frame = useWorldFrame();
  const ancestors = useAncestorFrames();
  // The regions of the maps above, at this map's centre
  const above = useMemo(() => {
    if (!mapData || !frame) return [];
    const c = cellToPixel(mapData, mapData.width / 2, mapData.height / 2);
    return regionsAt({ name: mapName, map: mapData, frame }, ancestors, c.x, c.y, false);
  }, [mapData, mapName, frame, ancestors]);
  if (!mapData) return null;
  const regions = readRegions(mapData);
  const selected = regions.find((r) => r.id === selectedId) ?? null;
  const sameName = selected ? regions.filter((r) => r.id !== selected.id && regionKey(r.name) === regionKey(selected.name)).length : 0;

  return (
    <div className="region-controls">
      <div style={_note}>
        {drafting
          ? 'Click to add corners. Click the first corner, double-click or press Enter to close the region. Esc cancels.'
          : 'Click the map to start a region; click a region\'s outline to edit it. A region can be drawn inside another.'}
      </div>
      {selected && (
        <div style={{ borderTop: '1px solid #333', paddingTop: 4, marginBottom: 6 }}>
          <div style={{ color: '#aaa', marginBottom: 4 }}>Selected region · {selected.points.length} corners</div>
          <label style={{ display: 'block', marginBottom: 4 }}>
            Name{' '}
            <ValueField value={selected.name} format={(s) => s} parse={(t) => (t.trim() ? t.trim() : null)} commit="blur" width={150}
              title="The region's name (Enter to apply). Names are matched without regard to case: shapes with the same name are one region."
              onChange={(n) => updateRegion(selected.id, { name: n })} />
          </label>
          {sameName > 0 && (
            <div style={_note}>
              {sameName === 1 ? 'Another shape' : `${sameName} other shapes`} on this map {sameName === 1 ? 'has' : 'have'} this name: together they are one region.
            </div>
          )}
          <div style={_note}>Drag corners to move them; drag a midpoint to add one. Click a corner to select it.</div>
          <button
            style={{ fontSize: 11, marginRight: 6 }}
            disabled={!cornerRemovable(selected.points, selectedPoint)}
            title={selected.points.length <= MIN_SHAPE_CORNERS
              ? `A region needs at least ${MIN_SHAPE_CORNERS} corners`
              : selectedPoint === null ? 'Click a corner on the map to select it first' : 'Remove the selected corner (Delete)'}
            onClick={() => removeRegionCorner(useMapStore.getState())}
          >
            Delete corner
          </button>
          <button className="btn-danger" style={{ fontSize: 11 }} onClick={() => { deleteRegion(selected.id); selectRegion(null); }}>
            Delete region
          </button>
        </div>
      )}
      <div style={{ borderTop: '1px solid #333', paddingTop: 4, marginBottom: 6 }}>
        <div style={{ color: '#aaa', marginBottom: 2 }}>On this map</div>
        {regions.length === 0 && <div style={_note}>No regions yet.</div>}
        {regions.map((r) => (
          <button
            key={r.id}
            className="layer-item"
            style={{ display: 'flex', alignItems: 'center', width: '100%', background: r.id === selectedId ? '#3a3a20' : 'transparent', border: 'none', color: 'inherit', textAlign: 'left', cursor: 'pointer', padding: '2px 4px' }}
            title="Select this region"
            onClick={() => selectRegion(r.id)}
          >
            <RegionSwatch name={r.name} />
            <span style={{ flex: 1 }}>{r.name || <span style={{ color: '#888' }}>(unnamed)</span>}</span>
          </button>
        ))}
      </div>
      <div style={{ borderTop: '1px solid #333', paddingTop: 4 }}>
        <div style={{ color: '#aaa', marginBottom: 2 }} title="Regions drawn on the maps above this one, at this map's centre. Inspect shows them for any spot.">
          This map lies in
        </div>
        {!frame ? <div style={_note}>Not placed in a world set: only this map's own regions count.</div>
          : above.length === 0 ? <div style={_note}>No region of the maps above covers this map's centre.</div>
          : above.map((h) => (
            <div key={`${h.mapName}#${h.id}`} style={{ display: 'flex', alignItems: 'center' }}>
              <RegionSwatch name={h.name} />
              <span style={{ flex: 1 }}>{h.name}</span>
              <span style={{ color: '#777', fontSize: 11 }}>{h.mapName}</span>
            </div>
          ))}
      </div>
    </div>
  );
};
