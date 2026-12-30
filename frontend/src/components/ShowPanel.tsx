import React from 'react';
import { useMapStore } from '../store/mapStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { useViewStore } from '../store/viewStore';
import { useTerrainCheckStore } from '../store/terrainCheckStore';
import { useWorldSurfaceStore, surfaceKey } from '../store/worldSurfaceStore';
import { resolveUnits } from '../data/mapScales';
import { formatHeight, hasHeightsProperty, patchRange } from '../utils/heightGrid';
import { defaultStreamSamples } from '../utils/flow';
import { shownLines } from '../utils/lines';
import { hasHeadroom, mapHeadroomCm, usualHeadroomCm } from '../utils/ceilings';
import { readRegions } from '../utils/regions';
import { shownGhostRegions } from '../utils/crossScaleRegions';
import { useCeilingContext } from './useCeilings';
import { useGhostLines, useGhostRegions, useGhostShapes } from './useAcrossMaps';

/** The Flow view's stream detail: fewer (only big streams) to more. */
export const StreamSlider: React.FC = () => {
  const { heights, elevationView, setElevationView } = useMapStore();
  if (!heights) return null;
  const auto = defaultStreamSamples(heights.cols, heights.rows);
  const value = elevationView.streamSamples ?? auto;
  // Slider in log steps: right shows more (smaller) streams
  const max = Math.log2(Math.max(64, heights.cols * heights.rows / 8));
  return (
    <div style={{ padding: '0 8px 2px 24px', fontSize: 12 }}>
      <label title={`A stream shows where at least ${value.toLocaleString('en-US')} cells drain through`}>
        Streams: fewer{' '}
        <input
          type="range" min={1} max={max} step={0.25} value={max + 1 - Math.log2(value)}
          onChange={(e) => setElevationView({ streamSamples: Math.round(2 ** (max + 1 - Number(e.target.value))) })}
          style={{ width: 70, verticalAlign: 'middle' }}
        />{' '}
        more
      </label>
      {elevationView.streamSamples !== null && (
        <button className="btn-secondary" style={{ fontSize: 10, marginLeft: 4, padding: '0 4px' }} onClick={() => setElevationView({ streamSamples: null })}>
          Reset
        </button>
      )}
    </div>
  );
};

/** One Show row: a checkbox, an icon, a name and an optional note in grey. */
const ShowRow: React.FC<{
  icon: string;
  name: string;
  note?: React.ReactNode;
  title: string;
  checked: boolean;
  onChange: (show: boolean) => void;
  /** Its group is off: the row keeps its setting but shows nothing. */
  disabled?: boolean;
  label?: string;
  className?: string;
}> = ({ icon, name, note, title, checked, onChange, disabled, label, className }) => (
  <label
    className={`layer-item show-row${disabled ? ' show-row--off' : ''}${className ? ` ${className}` : ''}`}
    style={{ cursor: 'default' }}
    title={disabled ? `${title} (its group is off)` : title}
  >
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label ?? `Show ${name.toLowerCase()}`} />
    <span className="layer-icon">{icon}</span>
    <span className="layer-name">
      {name}
      {note !== undefined && <span className="show-note">{note}</span>}
    </span>
  </label>
);

/**
 * A group's heading. Without `on` it's a plain heading (This map). With it, its checkbox
 * shows or hides the whole group without changing the rows' own settings, like a layer
 * group in Tiled; it shows partly checked while only some rows are on.
 */
const ShowGroup: React.FC<{
  title: string;
  hint: string;
  on?: boolean;
  setOn?: (show: boolean) => void;
  rows?: boolean[];
  children: React.ReactNode;
}> = ({ title, hint, on, setOn, rows = [], children }) => {
  const mixed = !!on && rows.some((r) => r) && rows.some((r) => !r);
  return (
    <div className="show-group">
      {setOn ? (
        <label className="show-group-header" title={hint}>
          <input
            type="checkbox"
            checked={!!on}
            ref={(el) => { if (el) el.indeterminate = mixed; }}
            onChange={(e) => setOn(e.target.checked)}
            aria-label={`Show ${title.toLowerCase()}`}
          />
          {title}
        </label>
      ) : (
        <div className="show-group-header" title={hint}>{title}</div>
      )}
      {children}
    </div>
  );
};

/**
 * The left panel's Show section (#38): what's drawn over the map, apart from the tools, so
 * e.g. water stays visible while painting terrain. Nothing here changes the map. Grouped by
 * where it comes from (#82): this map, the maps above it, and the maps below it. A group
 * without maps isn't shown.
 */
export const ShowPanel: React.FC = () => {
  const { mapData, mapName, mapWorldSet, selectedTool, heights, elevationView, setElevationView } = useMapStore();
  const worldSetUnits = useWorldSetStore((s) => s.activeWorldSet?.units);
  const activeWorldSetName = useWorldSetStore((s) => s.activeWorldSetName);
  const nodes = useWorldSetStore((s) => s.activeWorldSet?.nodes);
  const view = useViewStore();
  const surface = useWorldSurfaceStore();
  const terrainChecks = useTerrainCheckStore();
  const ceilingCtx = useCeilingContext();
  const otherLines = useGhostLines();
  const otherRegions = useGhostRegions();
  const otherShapes = useGhostShapes().filter((g) => !g.covers); // those that are drawn
  if (!mapData) return null;
  const inWorldSet = !!mapWorldSet && mapWorldSet === activeWorldSetName;
  const node = inWorldSet ? nodes?.find((n) => n.mapName === mapName) : undefined;
  const childCount = inWorldSet ? (nodes ?? []).filter((n) => n.parentMapName === mapName).length : 0;
  const hasAbove = !!node?.parentMapName;
  const hasBelow = childCount > 0;
  const here = surfaceKey(mapWorldSet, mapName);
  const checkedChildren = terrainChecks.key === here ? Object.keys(terrainChecks.children) : [];
  const childNames = surface.key === here ? surface.children.map((c) => c.node.name) : [];
  const units = resolveUnits(mapData, worldSetUnits);
  const linesAbove = otherLines.filter((g) => g.source.depth < 0).length;
  const linesBelow = otherLines.length - linesAbove;
  // Those the rows draw: not a name this map draws itself, nor one covering the map
  const ownRegions = view.showRegions || selectedTool === 'regions' ? readRegions(mapData).filter((r) => mapData.layers[r.layerIndex].visible) : [];
  const drawnRegions = shownGhostRegions(otherRegions, ownRegions.map((r) => r.name), { above: true, below: true });
  const regionsAbove = drawnRegions.filter((g) => g.source.depth < 0).length;
  const covering = [...new Set(otherRegions.filter((g) => g.covers && g.name).map((g) => g.name))];
  const shapesAbove = otherShapes.filter((g) => g.source.depth < 0).length;
  const shapesNote = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'shape' : 'shapes'}`;
  const regionsNote = (n: number) => `${n} ${n === 1 ? 'region' : 'regions'}`;
  const range = heights ? patchRange(heights) : null;
  const headroomOwn = usualHeadroomCm(mapData, ceilingCtx);
  const regionCount = readRegions(mapData).length;
  const count = (n: number) => `${n} here`;
  const lines = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;
  const belowRows = [view.showFootprints, view.showLinesBelow, view.showRegionsBelow, view.showShapesBelow, ...(heights && childNames.length ? [view.showChildHeights] : []), ...(checkedChildren.length ? [view.showTerrainChecks] : [])];

  // Floor plan levels and maps with buildings have headroom without elevation of their own
  const headroomRow = (
    <ShowRow
      icon="↕" name="Headroom"
      note={headroomOwn !== null ? `differs from ${formatHeight(headroomOwn, units)}` : 'under a ceiling'}
      title={headroomOwn !== null
        ? `Shade where the headroom isn't ${mapHeadroomCm(mapData) === null ? 'this level\'s usual' : 'this map\'s own'} ${formatHeight(headroomOwn, units)}: orange lower (a floor above, a low passage), blue higher (a tall hall)`
        : 'Shade where there is a ceiling (a floor above, the ground, a ceiling shape, inside a building). Set a headroom for this map in the Height tool, or draw a ceiling with the Shapes tool.'}
      checked={elevationView.headroom} onChange={(v) => setElevationView({ headroom: v })}
    />
  );

  return (
    <div className="show-panel">
      <ShowGroup title="This map" hint="Drawn from the open map itself">
        <ShowRow
          icon="⛰" name="Terrain symbols" label="Show terrain symbols"
          title="A symbol on each terrain tile (peaks, hills, trees, waves…), shown when cells are big enough to read"
          checked={view.showSymbols} onChange={view.setShowSymbols}
        />
        <ShowRow
          icon="〰" name="Roads & rivers" label="Show roads and rivers" className="roads-rivers-row"
          note={count(shownLines(mapData).length)}
          title="This map's roads and rivers, on shown layers"
          checked={view.showLines} onChange={view.setShowLines}
        />
        <ShowRow
          icon="◌" name="Regions" note={count(regionCount)}
          title="Named regions on shown layers: a tinted area, a colored outline and the name. Always shown in the Regions tool."
          checked={view.showRegions} onChange={view.setShowRegions}
        />
        {heights && range ? (
          <>
            <ShowRow
              icon="⛰" name="Elevation" label="Show the elevation overlay"
              note={range.min === range.max ? formatHeight(range.min, units) : `${formatHeight(range.min, units)} – ${formatHeight(range.max, units)}`}
              title="Show the elevation overlay"
              checked={elevationView.visible} onChange={(v) => setElevationView({ visible: v })}
            />
            <div className="show-sub">
              <label title="Overlay opacity">
                Opacity{' '}
                <input
                  type="range" min={0} max={100} value={Math.round(elevationView.opacity * 100)}
                  onChange={(e) => setElevationView({ opacity: Number(e.target.value) / 100 })}
                  style={{ width: 60, verticalAlign: 'middle' }}
                />
              </label>
              <label title="Shade slopes as if lit from the north-west">
                <input type="checkbox" checked={elevationView.hillshade} onChange={(e) => setElevationView({ hillshade: e.target.checked })} /> Hillshade
              </label>
            </div>
            <ShowRow
              icon="≈" name="Water" title="Show lakes and the sea, shaded by depth"
              checked={elevationView.water} onChange={(v) => setElevationView({ water: v })}
            />
            <ShowRow
              icon="↘" name="Flow"
              title="Show where rain would run (streams) and pool (hollows), worked out from the heights. Drawn rivers count as channels."
              checked={elevationView.flow} onChange={(v) => setElevationView({ flow: v })}
            />
            {elevationView.flow && <StreamSlider />}
            {headroomRow}
          </>
        ) : (
          <>
            <div className="panel-empty" style={{ padding: '6px 8px' }}>
              {hasHeightsProperty(mapData)
                ? 'Loading elevation…'
                : 'No elevation on this map. The Height tool adds it; then its overlay, water and flow show here.'}
            </div>
            {hasHeadroom(mapData, heights, ceilingCtx) && headroomRow}
          </>
        )}
      </ShowGroup>

      {hasAbove && (
        <ShowGroup
          title="Maps above" hint={`Drawn from ${node?.parentMapName} and the maps above it`}
          on={view.showAbove} setOn={view.setShowAbove} rows={[view.showLinesAbove, view.showRegionsAbove, view.showShapesAbove]}
        >
          <ShowRow
            icon="〰" name="Roads & rivers" label="Show roads and rivers from the maps above" note={lines(linesAbove)}
            title="The parent's and grandparents' roads and rivers, faded, inside this map's area"
            checked={view.showLinesAbove} onChange={view.setShowLinesAbove} disabled={!view.showAbove}
          />
          <ShowRow
            icon="◌" name="Regions" label="Show regions from the maps above" note={regionsNote(regionsAbove)}
            title={`The named regions of the parent and the maps above it whose borders cross this map: faint, dashed outlines.${covering.length ? ` All of this map is in ${covering.join(', ')}, so ${covering.length === 1 ? "that isn't" : "those aren't"} drawn.` : ''}`}
            checked={view.showRegionsAbove} onChange={view.setShowRegionsAbove} disabled={!view.showAbove}
          />
          <ShowRow
            icon="⬠" name="Shapes" label="Show shapes from the maps above" note={shapesNote(shapesAbove)}
            title="Buildings, fields and other shapes of the parent and the maps above it, faded, inside this map's area. Click one with the Shapes tool to copy it to this map."
            checked={view.showShapesAbove} onChange={view.setShowShapesAbove} disabled={!view.showAbove}
          />
        </ShowGroup>
      )}

      {hasBelow && (
        <ShowGroup
          title="Maps below" hint={`Drawn from this map's ${childCount === 1 ? 'child map' : `${childCount} child maps`} and the maps below them`}
          on={view.showBelow} setOn={view.setShowBelow} rows={belowRows}
        >
          <ShowRow
            icon="▭" name="Footprints" label="Show child map footprints" note={`${childCount} ${childCount === 1 ? 'map' : 'maps'}`}
            title="Child maps' outlines and names; click one to open it. Off, they aren't drawn or clicked, so every tool works on this map's cells under them."
            checked={view.showFootprints} onChange={view.setShowFootprints} disabled={!view.showBelow}
          />
          {heights && childNames.length > 0 && (
            <ShowRow
              icon="⛰" name="Elevation" label="Show child maps' elevation" note={`${childNames.length} ${childNames.length === 1 ? 'map' : 'maps'}`}
              title={`Inside their footprints, show the heights of: ${childNames.join(', ')}. This map's own heights are unchanged.`}
              checked={view.showChildHeights} onChange={view.setShowChildHeights} disabled={!view.showBelow}
            />
          )}
          <ShowRow
            icon="〰" name="Roads & rivers" label="Show roads and rivers from the maps below" note={lines(linesBelow)}
            title="Child maps' roads and rivers, faded. Where a child map refines one of this map's lines, its copy shows there instead."
            checked={view.showLinesBelow} onChange={view.setShowLinesBelow} disabled={!view.showBelow}
          />
          <ShowRow
            icon="◌" name="Regions" label="Show regions from the maps below" note={regionsNote(drawnRegions.length - regionsAbove)}
            title="Child maps' named regions, as faint, dashed outlines. A region this map draws under the same name isn't repeated."
            checked={view.showRegionsBelow} onChange={view.setShowRegionsBelow} disabled={!view.showBelow}
          />
          <ShowRow
            icon="⬠" name="Shapes" label="Show shapes from the maps below" note={shapesNote(otherShapes.length - shapesAbove)}
            title="Child maps' buildings, fields and other shapes, faded. Where a child map refines one of this map's shapes, its version shows there instead."
            checked={view.showShapesBelow} onChange={view.setShowShapesBelow} disabled={!view.showBelow}
          />
          {checkedChildren.length > 0 && (
            <ShowRow
              icon="⚠" name="Terrain vs. child maps" label="Show terrain mismatches"
              note={terrainChecks.cells.length === 0 ? 'all match' : `${terrainChecks.cells.length} ${terrainChecks.cells.length === 1 ? 'cell differs' : 'cells differ'}`}
              title={`Outline cells whose terrain disagrees with the child map over them (${checkedChildren.join(', ')}). The Terrain tool can update them.`}
              checked={view.showTerrainChecks} onChange={view.setShowTerrainChecks} disabled={!view.showBelow}
            />
          )}
        </ShowGroup>
      )}
    </div>
  );
};
