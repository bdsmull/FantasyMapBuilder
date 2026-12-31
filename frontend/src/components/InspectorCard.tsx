import React, { useEffect, useState } from 'react';
import { useMapStore } from '../store/mapStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { shownOverlays, useViewStore } from '../store/viewStore';
import { useWorldSurfaceStore, surfaceKey } from '../store/worldSurfaceStore';
import { useTerrainCheckStore } from '../store/terrainCheckStore';
import { describeMismatch } from '../utils/terrainMismatch';
import { resolveMetersPerUnit, resolveUnits } from '../data/mapScales';
import type { UnitSystem } from '../data/mapScales';
import { formatHeight, heightAt } from '../utils/heightGrid';
import { surfaceAt, pixelToCell, turnShifts } from '../utils/worldSurface';
import { ghostObjectsAt, inspectAt } from '../utils/inspect';
import { pixelsPerMeter } from '../utils/lines';
import { levelMapName } from '../utils/floorPlans';
import { FLOORPLAN_PROPERTY } from '../utils/planCopies';
import type { ChildRect } from '../utils/worldSetUtils';
import { waterAt } from '../utils/water';
import { useWaterView } from './useWaterView';
import { buildingAt, ceilingAtPixel, describeCeiling, openSkyShown, readCeilings } from '../utils/ceilings';
import { useCeilingContext } from './useCeilings';
import { useAncestorFrames, useWorldFrame } from './useWorldFrame';
import { regionsAt } from '../utils/regions';
import { withRegionsBelow } from '../utils/crossScaleRegions';
import { useGhostRegions, useLinesAcross, useShapesAcross } from './useAcrossMaps';
import { RegionSwatch } from './RegionControls';
import { formatWorld, pixelToWorld } from '../utils/worldCoords';

/** Screen pixels around a point object that count as clicking it. */
const _PICK_RADIUS_PX = 10;
const _METERS_PER_FOOT = 0.3048;

/** A distance in the map's units, switching to km / mi when large. */
function _distance(m: number, units: UnitSystem): string {
  if (units === 'imperial') {
    const ft = m / _METERS_PER_FOOT;
    return ft >= 5280 * 2 ? `${(ft / 5280).toLocaleString('en-US', { maximumFractionDigits: 1 })} mi` : `${Math.round(ft).toLocaleString('en-US')} ft`;
  }
  return m >= 10_000 ? `${(m / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} km` : `${Math.round(m).toLocaleString('en-US')} m`;
}

const _section: React.CSSProperties = { borderTop: '1px solid #333', padding: '6px 0 2px' };
const _label: React.CSSProperties = { color: '#888', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em' };

/** Placing maps on the open map, at a point (the canvas menu's items, for Inspect's card). */
export interface MapPlacing {
  /** New map centred at a map pixel. */
  newMapAt: (x: number, y: number) => void;
  /** Place a map of the world set, anchored at a cell. */
  placeMapAt: (col: number, row: number) => void;
  /** Child maps that can be moved to a point. */
  movable: string[];
  moveChildTo: (name: string, x: number, y: number) => Promise<void>;
}

interface Props {
  /** When the open map is in the active world set: placing maps on it. */
  placing?: MapPlacing;
  /** Child map footprints on this map, to list the ones covering the inspected cell. */
  footprints: Map<string, ChildRect>;
  onOpenMap: (name: string, mirrored?: boolean) => void;
}

/** What is at the point the Inspect tool picked: cell, location, elevation, terrain, objects, child maps. */
export const InspectorCard: React.FC<Props> = ({ footprints, onOpenMap, placing }) => {
  const inspected = useViewStore((s) => s.inspected);
  const setInspected = useViewStore((s) => s.setInspected);
  // Heights inside child maps' footprints come from them while Show → Maps below → Elevation is on
  const childHeights = useViewStore((s) => shownOverlays(s).childHeights);
  const { mapData, mapName, mapWorldSet, heights, zoom } = useMapStore();
  const defaultUnits = useWorldSetStore((s) => s.activeWorldSet?.units);
  const floorPlans = useWorldSetStore((s) => s.floorPlans);
  const surface = useWorldSurfaceStore();
  const waterView = useWaterView();
  const ceilingCtx = useCeilingContext();
  const frame = useWorldFrame();
  const ancestors = useAncestorFrames();
  const terrainChecks = useTerrainCheckStore();
  const otherShapes = useShapesAcross().ghosts;
  const otherLines = useLinesAcross().ghosts;
  const otherRegions = useGhostRegions();
  const [copied, setCopied] = useState(false);
  const [moving, setMoving] = useState('');
  const [moved, setMoved] = useState('');
  useEffect(() => { setMoved(''); }, [inspected]);
  useEffect(() => { setCopied(false); }, [inspected]);
  if (!mapData || !inspected) return null;

  const mpu = resolveMetersPerUnit(mapData, defaultUnits);
  const info = inspectAt(mapData, inspected.x, inspected.y, _PICK_RADIUS_PX / zoom, floorPlans, pixelsPerMeter(mapData, mpu));
  const units = resolveUnits(mapData, defaultUnits);
  const objects = info ? [...info.objects, ...ghostObjectsAt(mapData, inspected.x, inspected.y, _PICK_RADIUS_PX / zoom, otherShapes, otherLines)] : [];

  let elevation: { cm: number; source: string; handSet: boolean } | null = null;
  if (heights && info) {
    const children = childHeights && surface.key === surfaceKey(mapWorldSet, mapName) ? surface.children : [];
    const here = children.length
      ? surfaceAt(mapData, heights, children, inspected.x, inspected.y, mapName)
      : { cm: heightAt(mapData, heights, inspected.x, inspected.y), source: mapName };
    // Nearest sample: the hex centre, or the closest cell corner
    const si = mapData.orientation === 'hexagonal'
      ? info.row * heights.cols + info.col
      : Math.round(inspected.y / mapData.tileheight) * heights.cols + Math.round(inspected.x / mapData.tilewidth);
    elevation = { ...here, handSet: !!heights.mask[si] };
  }

  // Child maps whose real area holds the inspected point
  const at = pixelToCell(mapData, inspected.x, inspected.y);
  const childMaps = info
    ? [...footprints].filter(([, r]) => turnShifts(mapData).some((s) => at.u + s >= r.left && at.u + s <= r.left + r.width)
      && at.v >= r.top && at.v <= r.top + r.height).map(([n]) => n)
    : [];

  return (
    <div className="inspector-card" role="dialog" aria-label="Inspector">
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
        <strong style={{ flex: 1 }}>{info ? `Cell ${info.col}, ${info.row}` : 'Off the map'}</strong>
        <button className="inspector-close" title="Close (Esc)" aria-label="Close inspector" onClick={() => setInspected(null)}>×</button>
      </div>

      {info && mpu && (() => {
        const { u, v } = pixelToCell(mapData, inspected.x, inspected.y);
        return (
          <div style={{ color: '#aaa' }} title="Distance from this map's top-left corner (not its world position)">
            {_distance(u * mpu, units)} east, {_distance(v * mpu, units)} south of this map's top-left corner · cells {_distance(mpu, units)}
          </div>
        );
      })()}

      {frame && (() => {
        // World position (#9): meters east (x) and north (y) of the world origin
        const w = pixelToWorld(frame, mapData, inspected.x, inspected.y);
        const exact = `${w.x.toFixed(2)}, ${w.y.toFixed(2)}`;
        return (
          <div style={_section}>
            <div style={_label}>World</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ flex: 1 }} title={`${exact} (meters east, north of the world origin on '${frame.root}')`}>{formatWorld(w, units, frame.mpu)}</span>
              <button
                className="btn-secondary"
                style={{ fontSize: 11, padding: '1px 8px' }}
                title={`Copy "${exact}" (meters)`}
                onClick={() => {
                  navigator.clipboard?.writeText(exact).then(() => setCopied(true), () => setCopied(false));
                }}
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        );
      })()}

      {info && (() => {
        // Named regions (#10): this map's, innermost first, then those of the maps above and below
        const regions = withRegionsBelow(regionsAt({ name: mapName, map: mapData, frame }, ancestors, inspected.x, inspected.y), otherRegions, mapData, inspected.x, inspected.y);
        if (regions.length === 0) return null;
        return (
          <div style={_section}>
            <div style={_label}>Regions</div>
            {regions.map((r) => (
              <div key={`${r.mapName}#${r.id}`} style={{ display: 'flex', alignItems: 'center' }}>
                <RegionSwatch name={r.name} />
                <span style={{ flex: 1 }}>{r.name}</span>
                {r.inherited && <span style={{ color: '#777', fontSize: 11 }} title={`Drawn on '${r.mapName}'`}>{r.mapName}</span>}
              </div>
            ))}
          </div>
        );
      })()}

      {elevation && (
        <div style={_section}>
          <div style={_label}>Elevation</div>
          {formatHeight(elevation.cm, units)}
          {elevation.source !== mapName && <span style={{ color: '#888' }}> · from {elevation.source}</span>}
          {elevation.handSet && <span style={{ color: '#888' }}> · hand-set</span>}
        </div>
      )}

      {info && (() => {
        // A floor plan's level, and the building the point is in (#86): how high their floors are
        const base = ceilingCtx.level?.baseCm, inside = buildingAt(ceilingCtx, inspected.x, inspected.y);
        if (base === undefined && !inside) return null;
        return (
          <div style={_section}>
            <div style={_label}>{inside ? 'Building' : 'Level'}</div>
            {inside
              ? <>{inside.building.name}<span style={{ color: '#888' }}> · {heights ? `ground floor on ${formatHeight(heightAt(mapData, heights, inside.building.centre.x, inside.building.centre.y), units)}` : 'ground floor on the ground here'}</span></>
              : base === 0 ? 'Floor on the ground' : `Floor ${formatHeight(Math.abs(base!), units)} ${base! < 0 ? 'under' : 'above'} the ground`}
          </div>
        );
      })()}

      {info && (() => {
        // Ceiling (#45): only where there is one, or on levels off the ground
        const ceiling = ceilingAtPixel(mapData, heights, ceilingCtx, readCeilings(mapData), inspected.x, inspected.y);
        if (!ceiling && !openSkyShown(ceilingCtx, heights)) return null;
        return (
          <div style={_section}>
            <div style={_label}>Ceiling</div>
            {ceiling?.source === 'open' ? <>Open sky<span style={{ color: '#888' }}> · {describeCeiling(ceiling)}</span></> : ceiling ? (
              <>
                {formatHeight(ceiling.headroomCm, units)} headroom
                <span style={{ color: '#888' }}> · ceiling {formatHeight(ceiling.cm, units)}{ceilingCtx.level || !heights ? ' above the ground' : ''} · {describeCeiling(ceiling)}</span>
              </>
            ) : <span style={{ color: '#888' }}>Open sky</span>}
          </div>
        );
      })()}

      {heights && waterView.water && info && (() => {
        const w = waterAt(mapData, heights, waterView.water, waterView.bodies, inspected.x, inspected.y);
        return w && (
          <div style={_section}>
            <div style={_label}>Water</div>
            {w.name} · {formatHeight(w.depthCm, units)} deep
            <span style={{ color: '#888' }}> · surface {formatHeight(w.surfaceCm, units)}</span>
          </div>
        );
      })()}

      {info && (
        <div style={_section}>
          <div style={_label}>Terrain</div>
          {info.tiles.length === 0 && <div style={{ color: '#888' }}>Empty</div>}
          {terrainChecks.key === surfaceKey(mapWorldSet, mapName) && terrainChecks.cells
            .filter((m) => m.col === info.col && m.row === info.row)
            .map((m) => (
              <div key={`mismatch-${m.child}`} style={{ color: '#fbbf24' }} title="This cell's terrain disagrees with the child map over it; the Terrain tool can update it">
                ⚠ {describeMismatch(m)}
              </div>
            ))}
          {info.tiles.map((t) => (
            <div key={t.layer + t.gid} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ width: 10, height: 10, flex: '0 0 10px', background: t.color ?? '#555', border: '1px solid #222' }} />
              <span style={{ flex: 1 }}>
                {t.type}
                {t.terrain && <span style={{ color: '#888' }}> · {t.terrain.relative
                  ? `${t.terrain.baseCm >= 0 ? '+' : '−'}${formatHeight(Math.abs(t.terrain.baseCm), units)} on the ground`
                  : `base ${formatHeight(t.terrain.baseCm, units)}`}</span>}
              </span>
              <span style={{ color: '#777', fontSize: 11 }} title={`Tileset: ${t.tileset}`}>
                {t.layer}{t.layerVisible ? '' : ' (hidden)'}
              </span>
            </div>
          ))}
        </div>
      )}

      {objects.length > 0 && (
        <div style={_section}>
          <div style={_label}>Objects</div>
          {objects.map((o) => (
            <div key={`${o.from ?? ''}/${o.layer}/${o.id}`} style={{ marginBottom: 4 }}>
              <div>
                {o.name || o.floorplan || <span style={{ color: '#888' }}>(unnamed)</span>}
                <span style={{ color: '#888' }}> · {o.type ? `${o.type} ` : ''}{o.floorplan ? 'floor plan' : o.kind}</span>
                <span style={{ color: '#777', fontSize: 11, float: 'right' }} title={o.from && `Drawn on '${o.from}'`}>{o.from ?? o.layer}</span>
              </div>
              {o.floorplan && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 8 }}>
                  <span style={{ flex: 1, color: '#aaa' }}>⌂ {o.floorplan}{floorPlans.some((p) => p.name === o.floorplan) ? '' : ' (not in the library)'}</span>
                  {floorPlans.some((p) => p.name === o.floorplan) && (
                    <button className="btn-secondary" style={{ fontSize: 11, padding: '1px 8px' }} title="Open the floor plan's level 0"
                      onClick={() => onOpenMap(levelMapName(o.floorplan!, 0), o.mirrored)}>Open</button>
                  )}
                </div>
              )}
              {o.properties.filter((p) => !o.floorplan || p.name !== FLOORPLAN_PROPERTY).map((p) => (
                <div key={p.name} style={{ color: '#aaa', fontSize: 11, paddingLeft: 8 }}>
                  {p.name}: {String(p.value)}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {childMaps.length > 0 && (
        <div style={_section}>
          <div style={_label}>Child maps here</div>
          {childMaps.map((n) => (
            <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ flex: 1 }}>{n}</span>
              <button className="btn-secondary" style={{ fontSize: 11, padding: '1px 8px' }} onClick={() => onOpenMap(n)}>Open</button>
            </div>
          ))}
        </div>
      )}
      {placing && info && (
        <div style={_section}>
          <div style={_label}>Maps here</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
            <button className="btn-secondary" style={{ fontSize: 12 }} title="Make a new map, centred on this spot, and open it"
              onClick={() => placing.newMapAt(inspected.x, inspected.y)}>New map here…</button>
            <button className="btn-secondary" style={{ fontSize: 12 }} title="Place a map of the world set here"
              onClick={() => placing.placeMapAt(info.col, info.row)}>Place a map here…</button>
          </div>
          {placing.movable.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
              <select aria-label="Child map to move" value={placing.movable.includes(moving) ? moving : placing.movable[0]}
                onChange={(e) => setMoving(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
                {placing.movable.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <button className="btn-secondary" style={{ fontSize: 12 }} title="Centre this child map exactly on this spot (saved with the world set)"
                onClick={() => {
                  const name = placing.movable.includes(moving) ? moving : placing.movable[0];
                  placing.moveChildTo(name, inspected.x, inspected.y).then(() => setMoved(name), (e) => window.alert(String(e)));
                }}>Move here</button>
            </div>
          )}
          {moved && <div style={{ color: '#8c8', fontSize: 11 }}>Moved {moved} here.</div>}
        </div>
      )}
    </div>
  );
};
