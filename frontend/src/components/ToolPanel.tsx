import React, { useMemo, useState } from 'react';
import { useMapStore } from '../store/mapStore';
import type { ToolName } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import type { TerrainMode } from '../store/viewStore';
import { isTileLayer } from '../types/tmj';
import { TilePalette } from './TilePalette';
import { HeightPanel } from './HeightPanel';
import { WaterPanel } from './WaterPanel';
import { LineControls } from './LineControls';
import { PointControls } from './PointControls';
import { RegionControls } from './RegionControls';
import { ShapeControls } from './ShapeControls';
import { useTerrainCheckStore } from '../store/terrainCheckStore';
import { useCrossScaleStore } from '../store/crossScaleStore';
import { invert } from '../utils/crossScaleLines';
import { fillFromParent } from '../utils/terrainFill';
import { groundAt } from '../utils/terrainMismatch';
import { surfaceKey } from '../store/worldSurfaceStore';

export const TOOL_TITLES: Record<ToolName, string> = {
  inspect: 'Inspect',
  terrain: 'Terrain',
  height: 'Height',
  water: 'Water',
  roads: 'Roads',
  point: 'Points',
  regions: 'Regions',
  shapes: 'Shapes',
};

const _TERRAIN_MODES: { mode: TerrainMode; label: string; hint: string }[] = [
  { mode: 'paint', label: 'Paint', hint: 'Paint the selected tile (drag for more)' },
  { mode: 'fill', label: 'Fill', hint: 'Fill the connected area of the same tile (Shift+click fills in any mode)' },
  { mode: 'erase', label: 'Erase', hint: 'Clear tiles (dragging with the right button erases in any mode)' },
];

const _note: React.CSSProperties = { padding: '6px 8px', fontSize: 12, color: '#888' };

/**
 * How the open map's terrain compares with its child maps and its parent (#11), with
 * Update from child maps: repaint the cells that disagree (one undo step).
 */
const TerrainChecks: React.FC = () => {
  const { mapName, mapWorldSet, applyTileChanges } = useMapStore();
  const checks = useTerrainCheckStore();
  if (checks.key !== surfaceKey(mapWorldSet, mapName)) return null;
  const childNames = Object.keys(checks.children);
  if (childNames.length === 0 && !checks.parent?.count) return null;
  const fixable = checks.cells.filter((c) => c.fix);
  const waterOnly = checks.cells.length - fixable.length;
  const differ = (n: number) => `${n} ${n === 1 ? 'cell differs' : 'cells differ'}`;
  return (
    <div style={{ padding: '6px 8px', fontSize: 12, borderTop: '1px solid #333' }}>
      {childNames.length > 0 && (checks.cells.length === 0 ? (
        <div style={{ color: '#888' }} title={`Compared with ${childNames.join(', ')}`}>Matches its child maps.</div>
      ) : (
        <>
          <div style={{ color: '#fbbf24', marginBottom: 4 }}>
            {differ(checks.cells.length)} from the child maps over {checks.cells.length === 1 ? 'it' : 'them'}
            <span style={{ color: '#888' }}>
              {' '}({childNames.filter((n) => checks.children[n] > 0).map((n) => `${n}: ${checks.children[n]}`).join(', ')})
            </span>
          </div>
          {fixable.length > 0 && (
            <button
              className="btn-secondary"
              style={{ fontSize: 11 }}
              title="Paint each outlined cell with the child map's main terrain there (one undo step)"
              onClick={() => applyTileChanges(fixable.map((c) => ({ layerIndex: c.fix!.layerIndex, col: c.col, row: c.row, newGid: c.fix!.gid })))}
            >
              Update from child maps ({fixable.length})
            </button>
          )}
          {waterOnly > 0 && (
            <div style={{ color: '#888', marginTop: 4 }}>
              {waterOnly === 1 ? '1 cell differs' : `${waterOnly} cells differ`} in water vs. land from a child map with
              terrain this map has no tiles for; repaint {waterOnly === 1 ? 'it' : 'them'} by hand.
            </div>
          )}
        </>
      ))}
      {!!checks.parent?.count && (
        <div style={{ color: '#fbbf24', marginTop: childNames.length ? 6 : 0 }}>
          {differ(checks.parent.count)} on the parent map '{checks.parent.name}' from this one: open it to update them.
        </div>
      )}
    </div>
  );
};

/**
 * Fill from parent map: paint the open map's empty cells with its parent's terrain
 * (one undo step). A new map added under a parent is filled this way automatically.
 */
const FillFromParent: React.FC = () => {
  const { mapData, mapName, mapWorldSet, applyTileChanges } = useMapStore();
  const cross = useCrossScaleStore();
  // What the last fill did, shown until the map changes again
  const [last, setLast] = useState<{ map: unknown; note: string } | null>(null);
  const key = surfaceKey(mapWorldSet, mapName);
  const parent = cross.key === key ? cross.related.find((m) => m.depth === -1) : undefined;
  const empty = useMemo(() => {
    if (!mapData || !parent) return 0;
    let n = 0;
    for (let row = 0; row < mapData.height; row++) {
      for (let col = 0; col < mapData.width; col++) if (!groundAt(mapData, col, row).gid) n++;
    }
    return n;
  }, [mapData, parent]);
  const note = last && last.map === mapData ? last.note : '';
  if (!mapData || !parent || (empty === 0 && !note)) return null;
  const fill = () => {
    const result = fillFromParent(parent.map, mapData, invert(parent.toOpen));
    applyTileChanges(result.changes);
    const filled = result.changes.length;
    const parts = [
      filled ? `Filled ${filled} ${filled === 1 ? 'cell' : 'cells'} from '${parent.name}'.`
        : result.over ? `'${parent.name}' has no terrain painted under the empty cells.`
        : `The empty cells lie outside '${parent.name}'.`,
    ];
    if (result.unmatched.length) {
      parts.push(`This map's tilesets have no tile for ${result.unmatched.join(', ')}; those cells stay empty.`);
    }
    setLast({ map: useMapStore.getState().mapData, note: parts.join(' ') });
  };
  return (
    <div style={{ padding: '6px 8px', fontSize: 12, borderTop: '1px solid #333' }}>
      {empty > 0 && (
        <button
          className="btn-secondary"
          style={{ fontSize: 11 }}
          title={`Paint each empty cell with the terrain of the '${parent.name}' cell under it (one undo step)`}
          onClick={fill}
        >
          Fill from parent map ({empty} empty {empty === 1 ? 'cell' : 'cells'})
        </button>
      )}
      {note && <div style={{ color: '#888', marginTop: empty > 0 ? 4 : 0 }}>{note}</div>}
    </div>
  );
};

/** Terrain: Paint / Fill / Erase, and the tile palette. */
const TerrainPanel: React.FC = () => {
  const { mapData, activeLayerIndex } = useMapStore();
  const mode = useViewStore((s) => s.terrainMode);
  const setMode = useViewStore((s) => s.setTerrainMode);
  const layer = mapData?.layers[activeLayerIndex];
  return (
    <>
      <div className="mode-row">
        {_TERRAIN_MODES.map((m) => (
          <button key={m.mode} className={`tool-btn${mode === m.mode ? ' active' : ''}`} title={m.hint} onClick={() => setMode(m.mode)}>
            {m.label}
          </button>
        ))}
      </div>
      {layer && !isTileLayer(layer) && (
        <div style={{ ..._note, color: '#fbbf24' }}>The active layer "{layer.name}" holds objects; pick a tile layer (left panel) to paint on.</div>
      )}
      <TilePalette />
      <div style={_note}>Shift+click fills; right-drag erases.</div>
      <TerrainChecks />
      <FillFromParent />
    </>
  );
};

/**
 * The right panel (#38): the active tool's settings, switching with the tool. P (or
 * View → Tool Panel, or ×) hides it.
 */
export const ToolPanel: React.FC = () => {
  const { mapData, selectedTool } = useMapStore();
  const setShowPalette = useViewStore((s) => s.setShowPalette);
  return (
    <div className="tool-panel">
      <div className="panel-header" style={{ display: 'flex', alignItems: 'center' }}>
        <span style={{ flex: 1 }}>{TOOL_TITLES[selectedTool]}</span>
        <button
          className="inspector-close"
          title="Hide the tool panel (P; View → Tool Panel shows it again)"
          aria-label="Hide the tool panel"
          onClick={() => setShowPalette(false)}
        >
          ×
        </button>
      </div>
      <div className="tool-panel-body">
        {!mapData ? <div style={_note}>No map open</div>
          : selectedTool === 'terrain' ? <TerrainPanel />
          : selectedTool === 'height' ? <HeightPanel />
          : selectedTool === 'water' ? <WaterPanel />
          : selectedTool === 'roads' ? <LineControls kind="road" />
          : selectedTool === 'point' ? <PointControls />
          : selectedTool === 'regions' ? <RegionControls />
          : selectedTool === 'shapes' ? <ShapeControls />
          : <div style={_note}>Click the map to see what's there: terrain, height, water, objects and roads.</div>}
      </div>
    </div>
  );
};
