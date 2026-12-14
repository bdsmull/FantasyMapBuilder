import React from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { isObjectLayer } from '../types/tmj';
import type { TmjMap, TmjObject } from '../types/tmj';
import { deletePoint, isPlainPoint, worldOriginMarker } from '../tools/pointTool';
import { defaultOriginPixel } from '../utils/worldCoords';
import { ValueField } from './SpotHeightControls';

const _note: React.CSSProperties = { padding: '6px 8px', fontSize: 12, color: '#888' };

/** A point's name as shown: its own, or "Point <id>" when it has none. */
const _label = (o: TmjObject) => o.name || `Point ${o.id}`;

/** The map's plain points (not spot heights, water bodies or the world origin), in layer order. */
export function listPoints(map: TmjMap): Array<{ object: TmjObject; layer: string; layerVisible: boolean }> {
  const out: Array<{ object: TmjObject; layer: string; layerVisible: boolean }> = [];
  for (const l of map.layers) {
    if (!isObjectLayer(l)) continue;
    for (const o of l.objects) if (isPlainPoint(o)) out.push({ object: o, layer: l.name, layerVisible: l.visible });
  }
  return out;
}

/**
 * The Points tool's panel: the selected point (rename, delete), the world origin on a
 * root map, and the list of the map's points (click one to select it and centre the map on it).
 */
export const PointControls: React.FC = () => {
  const { mapData, mapName, mapWorldSet, activeLayerIndex, updatePoint } = useMapStore();
  useWorldSetStore((s) => s.activeWorldSet); // re-render when the world set (which maps are roots) changes
  const origin = worldOriginMarker({ mapData, mapName, mapWorldSet });
  const selectedId = useViewStore((s) => s.selectedObjectId);
  const setSelectedId = useViewStore((s) => s.setSelectedObjectId);
  if (!mapData) return null;
  const layer = mapData.layers[activeLayerIndex];
  const points = listPoints(mapData);
  const selected = points.find((p) => p.object.id === selectedId) ?? null;
  const layerCount = new Set(points.map((p) => p.layer)).size;

  return (
    <>
      {selected && (
        <div style={{ padding: '6px 8px', fontSize: 12, borderBottom: '1px solid #333' }}>
          <div style={{ color: '#aaa', marginBottom: 4 }}>Selected point · {selected.layer}</div>
          <label style={{ display: 'block', marginBottom: 4 }}>
            Name{' '}
            <ValueField key={selected.object.id} value={_label(selected.object)} format={(s) => s} parse={(t) => (t.trim() ? t.trim() : null)} commit="live" width={150}
              title="The point's name"
              onChange={(n, merge) => updatePoint(selected.object.id, { name: n }, merge)} />
          </label>
          <button
            className="btn-danger"
            style={{ fontSize: 11 }}
            title="Delete this point (Delete)"
            onClick={() => { deletePoint(useMapStore.getState(), selected.object.id); setSelectedId(null); }}
          >
            Delete point
          </button>
        </div>
      )}
      {origin && (
        <div style={{ padding: '6px 8px', fontSize: 12, borderBottom: '1px solid #333' }}>
          <div style={{ color: '#e8c547', marginBottom: 4 }}>World origin</div>
          <div style={{ color: '#888', marginBottom: 4 }}>
            World coordinates are meters east (x) and north (y) of the 0, 0 marker. Drag it to move it.
            {!origin.stored && ' It is stored in this map when you save.'}
          </div>
          <button
            className="btn-secondary"
            style={{ fontSize: 11 }}
            title="Put the world origin back at the map's centre (one undo step)"
            onClick={() => { const c = defaultOriginPixel(mapData); useMapStore.getState().setWorldOrigin(c.x, c.y); }}
          >
            Centre it
          </button>
        </div>
      )}
      <div style={_note}>
        Click the map to place a point on the active object layer; click a point to select it, drag it to move it. Delete removes the selected point.
        {layer && !isObjectLayer(layer) && (
          <div style={{ color: '#fbbf24', marginTop: 4 }}>
            The active layer "{layer.name}" is a tile layer; pick an object layer (left panel), or add one with + Objects, to place new points.
          </div>
        )}
      </div>
      <div style={{ padding: '4px 8px', fontSize: 12, borderTop: '1px solid #333' }}>
        <div style={{ color: '#aaa', marginBottom: 2 }}>On this map</div>
        {points.length === 0 && <div style={{ color: '#888' }}>No points yet.</div>}
        {points.map(({ object: o, layer: layerName, layerVisible }) => (
          <button
            key={o.id}
            className="layer-item"
            style={{
              display: 'flex', alignItems: 'center', gap: 6, width: '100%', border: 'none', color: 'inherit', textAlign: 'left',
              cursor: 'pointer', padding: '2px 4px', background: o.id === selectedId ? '#3a3a20' : 'transparent',
              opacity: layerVisible && o.visible ? 1 : 0.5,
            }}
            title={layerVisible && o.visible ? `Select this point and centre the map on it (on the "${layerName}" layer)` : `Select this point and centre the map on it (hidden: on the "${layerName}" layer)`}
            onClick={() => { setSelectedId(o.id); useViewStore.getState().requestCentre({ x: o.x, y: o.y }); }}
          >
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{_label(o)}</span>
            {layerCount > 1 && <span style={{ color: '#888', fontSize: 11 }}>{layerName}</span>}
          </button>
        ))}
      </div>
    </>
  );
};
