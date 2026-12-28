import React, { useMemo } from 'react';
import { useMapStore } from '../store/mapStore';
import { shownOverlays, useViewStore } from '../store/viewStore';
import { distinctRegions } from '../utils/crossScaleRegions';
import { useGhostRegions, useRelatedMaps } from './useAcrossMaps';
import { OverlapList } from './OverlapList';
import { labelPoint, readRegions, regionKey, regionHue, regionsAt } from '../utils/regions';
import { cellToPixel } from '../utils/worldSurface';
import { useAncestorFrames, useWorldFrame } from './useWorldFrame';
import { ValueField } from './SpotHeightControls';
import { removeRegionCorner } from '../tools/regionTool';
import { MIN_SHAPE_CORNERS } from '../tools/shapeEditor';
import { DeleteCornerButton } from './DeleteCornerButton';

const _note: React.CSSProperties = { color: '#888', marginBottom: 4 };

/** A small square in a region's color. */
export const RegionSwatch: React.FC<{ name: string }> = ({ name }) => (
  <span style={{
    display: 'inline-block', width: 10, height: 10, flex: '0 0 10px', marginRight: 6, verticalAlign: 'middle',
    background: `hsla(${regionHue(name)}, 65%, 55%, 0.6)`, border: `1px solid hsl(${regionHue(name)}, 65%, 45%)`,
  }} />
);

/**
 * The Regions tool's panel (#10): the selected region's name, the map's regions, and those of
 * the maps above and below that overlap it (#82).
 */
export const RegionControls: React.FC = () => {
  const { mapData, mapName, updateRegion, deleteRegion } = useMapStore();
  const selectedId = useViewStore((s) => s.selectedRegionId);
  const selectRegion = useViewStore((s) => s.selectRegion);
  const drafting = useViewStore((s) => s.draftLine !== null);
  const frame = useWorldFrame();
  const ancestors = useAncestorFrames();
  const related = useRelatedMaps();
  const others = useGhostRegions();
  const { above, below } = shownOverlays(useViewStore()).regions;
  // Maps above reached through another level (Z) have no place on this one: their regions at its centre
  const fromLevels = useMemo(() => {
    const unplaced = ancestors.filter((a) => !related.some((r) => r.name === a.name));
    if (!mapData || !frame || !unplaced.length) return [];
    const c = cellToPixel(mapData, mapData.width / 2, mapData.height / 2);
    return regionsAt({ name: mapName, map: mapData, frame }, unplaced, c.x, c.y, false);
  }, [mapData, mapName, frame, ancestors, related]);
  if (!mapData) return null;
  const regions = readRegions(mapData);
  // Those drawn, by the names drawn on this map (its shown layers')
  const drawnNames = regions.filter((r) => mapData.layers[r.layerIndex].visible).map((r) => r.name);
  const overlapping = distinctRegions(others, drawnNames, { above, below });
  const hidden = distinctRegions(others, drawnNames, { above: true, below: true }).length - overlapping.length;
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
            <ValueField key={selected.id} value={selected.name} format={(s) => s} parse={(t) => (t.trim() ? t.trim() : null)} commit="live" width={150}
              title="The region's name. Names are matched without regard to case: shapes with the same name are one region."
              onChange={(n, merge) => updateRegion(selected.id, { name: n }, merge)} />
          </label>
          {sameName > 0 && (
            <div style={_note}>
              {sameName === 1 ? 'Another shape' : `${sameName} other shapes`} on this map {sameName === 1 ? 'has' : 'have'} this name: together they are one region.
            </div>
          )}
          <div style={_note}>Drag corners to move them; drag a midpoint to add one. Click a corner to select it.</div>
          <DeleteCornerButton points={selected.points} min={MIN_SHAPE_CORNERS} noun="corner" shape="region" remove={removeRegionCorner} />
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
            title="Select this region and centre the map on it"
            onClick={() => { selectRegion(r.id); useViewStore.getState().requestCentre(labelPoint(r.points)); }}
          >
            <RegionSwatch name={r.name} />
            <span style={{ flex: 1 }}>{r.name || <span style={{ color: '#888' }}>(unnamed)</span>}</span>
          </button>
        ))}
      </div>
      <OverlapList noun="region" ghosts={overlapping} hidden={hidden} swatch={(g) => <RegionSwatch name={g.name} />} label={(g) => g.name || '(unnamed)'}>
        {fromLevels.length === 0 ? null : fromLevels.map((h) => (
          <div key={`${h.mapName}#${h.id}`} style={{ display: 'flex', alignItems: 'center', padding: '2px 4px' }} title="At this map's centre, on a map above another level">
            <RegionSwatch name={h.name} />
            <span style={{ flex: 1, fontStyle: 'italic' }}>{h.name}</span>
            <span style={{ color: '#777', fontSize: 11 }}>{h.mapName}</span>
          </div>
        ))}
      </OverlapList>
    </div>
  );
};
