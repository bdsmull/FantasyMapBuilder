import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useWorldSetStore } from '../store/worldSetStore';
import { useMapStore } from '../store/mapStore';
import { navigateToMap, openWorldSet } from '../utils/navigation';
import {
  getWarnings,
  withOpenMap,
  toggleCollapse,
  isNodeCollapsed,
} from '../utils/hierarchyPanelLogic';
import type { CollapseState } from '../utils/hierarchyPanelLogic';
import { listWorldSets, listMaps } from '../api/client';
import { readMaps } from '../store/mapReads';
import type { WorldSetNode } from '../types/worldSet';
import type { TmjMap } from '../types/tmj';
import { useEdgeFits } from './useEdgeFits';
import { useRefinementChecks } from './useRefinementChecks';
import { useTerrainCheckStore } from '../store/terrainCheckStore';
import { surfaceKey } from '../store/worldSurfaceStore';
import { CursorTooltip } from './CursorTooltip';
import { Caret } from './Caret';
import { WithRowMenu } from './RowMenu';
import type { RowMenu } from './RowMenu';
import { FloorPlansSection } from './FloorPlansSection';
import { SectionDivider } from './SectionDivider';
import { usePanelCollapsed } from './PanelSection';
import { USUAL_HEIGHTS, storeHeights, storedHeights } from '../utils/sectionHeights';
import type { SectionHeights } from '../utils/sectionHeights';
import { closeOnBackdrop } from '../utils/backdrop';

export interface OpenWorldSetDialogArgs {
  initialView?: 'list' | 'nodes' | 'configure';
  initialParentMapName?: string | null;
  initialMapName?: string;
  initialAnchor?: { col: number; row: number };
  hideParent?: boolean;
}

interface Props {
  /** New map under a map: placed on it, made and opened (NewMapDialog). */
  onNewMap?: (parent: string) => void;
  /** Called when context menu items need to open the management dialog (D-07). */
  onOpenWorldSetDialog: (args: OpenWorldSetDialogArgs) => void;
}

type ContextMenuState = { mapName: string; x: number; y: number } | null;
type DirtyGuardState = { targetMap: string } | null;
type TooltipState = { warnings: string[]; x: number; y: number } | null;

/**
 * The left panel's sections above Layers: the world set's map tree and its floor plans. Each
 * collapses to its header, scrolls, and has a height of its own, set with the divider under it.
 */
export const WorldHierarchyPanel: React.FC<Props> = ({ onOpenWorldSetDialog, onNewMap }) => {
  const [sectionCollapsed, onToggleCollapsed] = usePanelCollapsed('left.worldSet');
  const [plansCollapsed, togglePlansCollapsed] = usePanelCollapsed('left.floorPlans');
  const [heights, setHeights] = useState(storedHeights);
  const mapsRef = useRef<HTMLDivElement>(null);
  const {
    activeWorldSetName,
    activeWorldSet,
    removeNode,
    saveWorldSet,
    rootNodes,
    childrenOf,
  } = useWorldSetStore();
  const { isDirty, mapName: currentMapName, mapData: openMapData, mapWorldSet: openMapWorldSet } = useMapStore();

  const [collapseState, setCollapseState] = useState<CollapseState>({});
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [dirtyGuard, setDirtyGuard] = useState<DirtyGuardState>(null);
  const [tooltip, setTooltip] = useState<TooltipState>(null);
  const [worldSetNames, setWorldSetNames] = useState<string[]>([]);
  const [mapDataCache, setMapDataCache] = useState<Record<string, TmjMap>>({});
  const [knownMapNames, setKnownMapNames] = useState<Set<string>>(new Set());

  // Load list of all world sets for the switcher (D-02)
  useEffect(() => {
    listWorldSets().then(setWorldSetNames).catch(() => setWorldSetNames([]));
  }, [activeWorldSetName]);

  // Map data is keyed by map name, which is only unique within one world set
  useEffect(() => {
    setMapDataCache({});
    setKnownMapNames(new Set());
  }, [activeWorldSetName]);

  // Load list of all known maps for missing-map detection (PANEL-03). Reloaded whenever the
  // world set changes, so a map created since (and added as a node) isn't reported missing.
  useEffect(() => {
    if (!activeWorldSetName) return;
    let cancelled = false;
    listMaps(activeWorldSetName)
      .then((names) => { if (!cancelled) setKnownMapNames(new Set(names)); })
      .catch(() => { if (!cancelled) setKnownMapNames(new Set()); });
    return () => { cancelled = true; };
  }, [activeWorldSetName, activeWorldSet]);

  // Fetch TmjMap data for every node in active world set — drives validation badges (Pitfall 2)
  useEffect(() => {
    if (!activeWorldSet) {
      setMapDataCache({});
      return;
    }
    const namesToFetch = activeWorldSet.nodes
      .map((n) => n.mapName)
      .filter((name) => !(name in mapDataCache));
    if (namesToFetch.length === 0) return;
    readMaps(activeWorldSetName ?? '', namesToFetch).then((maps) => {
      // A map that loads exists, even if the list was read before it was created
      const loaded = [...maps.keys()];
      if (loaded.length) setKnownMapNames((prev) => (loaded.every((n) => prev.has(n)) ? prev : new Set([...prev, ...loaded])));
      setMapDataCache((prev) => ({ ...prev, ...Object.fromEntries(maps) }));
    });
  }, [activeWorldSet]); // eslint-disable-line react-hooks/exhaustive-deps

  // Once the open map is saved (or freshly loaded), its fetched copy is out of date: keep
  // the saved data, so warnings stay right after moving to another map (#2)
  useEffect(() => {
    if (isDirty || !openMapData || !currentMapName || openMapWorldSet !== activeWorldSetName) return;
    setMapDataCache((prev) => (prev[currentMapName] === openMapData ? prev : { ...prev, [currentMapName]: openMapData }));
    setKnownMapNames((prev) => (prev.has(currentMapName) ? prev : new Set([...prev, currentMapName])));
  }, [isDirty, openMapData, currentMapName, openMapWorldSet, activeWorldSetName]);

  // Dismiss context menu on outside click or Escape (Pitfall: register only when open)
  useEffect(() => {
    if (!contextMenu) return;
    const onMouseDown = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setContextMenu(null); };
    // Register on next tick to avoid catching the same click that opened the menu
    const t = setTimeout(() => {
      document.addEventListener('mousedown', onMouseDown);
      document.addEventListener('keydown', onKey);
    }, 0);
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  // Dismiss dirty-guard on Escape
  useEffect(() => {
    if (!dirtyGuard) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDirtyGuard(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dirtyGuard]);

  const handleNodeClick = useCallback((mapName: string) => {
    if (isDirty) {
      setDirtyGuard({ targetMap: mapName });
    } else {
      navigateToMap(mapName, { saveFirst: false }).catch((e) => console.error('Navigation failed', e));
    }
  }, [isDirty]);

  const handleToggleCollapse = useCallback((mapName: string) => {
    if (!activeWorldSetName) return;
    setCollapseState((prev) => toggleCollapse(prev, activeWorldSetName, mapName));
  }, [activeWorldSetName]);

  const handleContextMenu = useCallback((e: React.MouseEvent, mapName: string) => {
    e.preventDefault();
    setContextMenu({ mapName, x: e.clientX, y: e.clientY });
  }, []);

  const handleAddChild = (mapName: string) => {
    setContextMenu(null);
    onOpenWorldSetDialog({ initialView: 'configure', initialParentMapName: mapName });
  };

  const handleChangeParent = (mapName: string) => {
    setContextMenu(null);
    onOpenWorldSetDialog({ initialView: 'configure', initialMapName: mapName });
  };

  const handleRemove = async (mapName: string) => {
    setContextMenu(null);
    removeNode(mapName);
    try {
      await saveWorldSet();
    } catch (e) {
      console.error('Failed to save world set after remove', e);
    }
  };

  const handleDirtyGuardSave = () => {
    if (!dirtyGuard) return;
    const target = dirtyGuard.targetMap;
    setDirtyGuard(null);
    navigateToMap(target, { saveFirst: true }).catch((e) => console.error('Navigation failed', e));
  };

  const handleDirtyGuardDiscard = () => {
    if (!dirtyGuard) return;
    const target = dirtyGuard.targetMap;
    setDirtyGuard(null);
    navigateToMap(target, { saveFirst: false }).catch((e) => console.error('Navigation failed', e));
  };

  const handleDirtyGuardCancel = () => setDirtyGuard(null);

  // Elevation fit of the open map and its children (the only ones whose heights are loaded)
  const fits = useEdgeFits();
  // Refined roads and rivers that no longer meet their originals, counted per map holding the copies
  const checks = useRefinementChecks();
  const terrainChecks = useTerrainCheckStore();
  const lineMismatch: Record<string, string> = {};
  for (const map of new Set(checks.filter((c) => c.result.status !== 'ok').map((c) => c.refiningMap))) {
    const bad = checks.filter((c) => c.refiningMap === map && c.result.status !== 'ok');
    lineMismatch[map] = bad.length === 1
      ? `a refined line no longer meets ${bad[0].originalName ? `"${bad[0].originalName}"` : 'its original'}`
      : `${bad.length} refined lines no longer meet their originals`;
  }
  const elevationMismatch: Record<string, string> = {};
  if (fits.self?.mismatch && currentMapName) elevationMismatch[currentMapName] = fits.self.summary;
  for (const [name, report] of Object.entries(fits.children)) {
    if (report.mismatch) elevationMismatch[name] = report.summary;
  }

  // Parent cells whose terrain disagrees with the child map over them (the open map and its children)
  const terrainMismatch: Record<string, string> = {};
  const describeTerrain = (count: number, parent: string) =>
    `${count} ${count === 1 ? 'cell' : 'cells'} of '${parent}' ${count === 1 ? 'differs' : 'differ'} from this map's terrain`;
  if (terrainChecks.key === surfaceKey(openMapWorldSet, currentMapName) && currentMapName) {
    if (terrainChecks.parent?.count) terrainMismatch[currentMapName] = describeTerrain(terrainChecks.parent.count, terrainChecks.parent.name);
    for (const [name, count] of Object.entries(terrainChecks.children)) {
      if (count > 0) terrainMismatch[name] = describeTerrain(count, currentMapName);
    }
  }

  // PANEL-05: not mounted when no active world set
  // The heights as last set, for the end of a drag (state may not have caught up)
  const heightsNow = useRef(heights);
  const resize = (next: SectionHeights) => { heightsNow.current = next; setHeights(next); };

  if (activeWorldSetName === null) return null;

  const ctx = {
    elevationMismatch,
    lineMismatch,
    terrainMismatch,
    // The open map's live data, so a fixed scale clears its warning at once
    mapDataCache: withOpenMap(mapDataCache, { name: currentMapName, worldSet: openMapWorldSet, data: openMapData }, activeWorldSetName),
    knownMapNames,
    allNodes: activeWorldSet?.nodes ?? [],
    defaultUnits: activeWorldSet?.units,
  };

  const renderNode = (node: WorldSetNode, depth: number): React.ReactNode => (
    <WithRowMenu key={node.mapName} label={`More for ${node.mapName}`} open={(x, y) => setContextMenu({ mapName: node.mapName, x, y })}>
      {(menu) => renderRow(node, depth, menu)}
    </WithRowMenu>
  );

  const renderRow = (node: WorldSetNode, depth: number, menu: RowMenu): React.ReactNode => {
    const children = childrenOf(node.mapName);
    const collapsed = isNodeCollapsed(collapseState, activeWorldSetName, node.mapName);
    const warnings = getWarnings(node, ctx);
    const isActive = currentMapName === node.mapName;
    const hasChildren = children.length > 0;

    return (
      <React.Fragment key={node.mapName}>
        <li
          className={`hierarchy-node${isActive ? ' active' : ''}`}
          style={{ paddingLeft: `calc(12px + ${depth} * 16px)` }}
          onClick={() => handleNodeClick(node.mapName)}
          onContextMenu={(e) => handleContextMenu(e, node.mapName)}
          {...menu.hold}
        >
          <button
            type="button"
            className="hierarchy-toggle"
            style={{ visibility: hasChildren ? 'visible' : 'hidden' }}
            onClick={(e) => { e.stopPropagation(); handleToggleCollapse(node.mapName); }}
            aria-label={collapsed ? 'Expand' : 'Collapse'}
          >
            <Caret open={!collapsed} />
          </button>
          <span className="layer-name">{node.mapName}</span>
          {warnings.length > 0 && (
            <span
              className="hierarchy-badge"
              onMouseEnter={(e) => setTooltip({ warnings, x: e.clientX, y: e.clientY })}
              onMouseMove={(e) => setTooltip({ warnings, x: e.clientX, y: e.clientY })}
              onMouseLeave={() => setTooltip(null)}
            >
              ⚠
            </span>
          )}
          {menu.button}
        </li>
        {!collapsed && hasChildren && children.map((child) => renderNode(child, depth + 1))}
      </React.Fragment>
    );
  };

  const roots = rootNodes();

  const doneResizing = () => storeHeights(heightsNow.current);
  const resetHeights = () => { resize(USUAL_HEIGHTS); doneResizing(); };

  return (
    <>
    <div className={`hierarchy-panel${sectionCollapsed ? ' left-section--collapsed' : ''}`} ref={mapsRef}
      style={sectionCollapsed ? undefined : { flexBasis: heights.maps }}>
      <div className="hierarchy-header">
        <button
          type="button"
          className="panel-section-toggle hierarchy-section-toggle"
          aria-expanded={!sectionCollapsed}
          title={sectionCollapsed ? 'Show the world set' : 'Hide the world set'}
          onClick={onToggleCollapsed}
        >
          <Caret open={!sectionCollapsed} /> World set
        </button>
        {worldSetNames.length > 1 ? (
          <select
            className="hierarchy-switcher"
            value={activeWorldSetName}
            onChange={(e) => openWorldSet(e.target.value).catch((err) => window.alert(err instanceof Error ? err.message : String(err)))}
          >
            {worldSetNames.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        ) : (
          <span className="hierarchy-switcher">{activeWorldSetName}</span>
        )}
      </div>
      {sectionCollapsed ? null : roots.length === 0 ? (
        <div className="panel-empty">No maps in this world set.</div>
      ) : (
        <ul className="hierarchy-tree">
          {roots.map((root) => renderNode(root, 0))}
        </ul>
      )}

      {contextMenu && (
        <ul
          className="hierarchy-ctx-menu"
          role="menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <li role="menuitem" onClick={() => { setContextMenu(null); onNewMap?.(contextMenu.mapName); }}>New map under this…</li>
          <li role="menuitem" onClick={() => handleAddChild(contextMenu.mapName)}>Place a map under this…</li>
          <li role="menuitem" onClick={() => handleChangeParent(contextMenu.mapName)}>Parent, position and Z level…</li>
          <li role="menuitem" className="danger" onClick={() => handleRemove(contextMenu.mapName)}>
            Remove from world set
          </li>
        </ul>
      )}

      {dirtyGuard && (
        <div className="dialog-backdrop" {...closeOnBackdrop(handleDirtyGuardCancel)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <div className="dialog-title">Unsaved Changes</div>
            <p>You have unsaved changes in the current map. What would you like to do?</p>
            <div className="dialog-buttons">
              <button className="btn-secondary" onClick={handleDirtyGuardCancel}>Keep Editing</button>
              <button className="btn-danger" onClick={handleDirtyGuardDiscard}>Discard Changes</button>
              <button className="btn-primary" onClick={handleDirtyGuardSave}>Save Map</button>
            </div>
          </div>
        </div>
      )}

      {tooltip && (
        <CursorTooltip className="hierarchy-tooltip" x={tooltip.x} y={tooltip.y}>
          {tooltip.warnings.join('\n')}
        </CursorTooltip>
      )}
    </div>
    {!sectionCollapsed && !plansCollapsed && (
      <SectionDivider label="Height of the world set's maps" value={Math.round(heights.maps)} onDone={doneResizing} onReset={resetHeights}
        onMove={(maps, floorPlans) => resize({ maps, floorPlans })} />
    )}
    <FloorPlansSection onOpen={handleNodeClick} open={!plansCollapsed} onToggle={togglePlansCollapsed} height={heights.floorPlans} />
    {/* Above Layers: it resizes the section right over it, if that's open, else the maps */}
    {!plansCollapsed ? (
      <SectionDivider label="Height of the floor plans" value={Math.round(heights.floorPlans)} onDone={doneResizing} onReset={resetHeights}
        onMove={(floorPlans) => resize({
          // As shown: in a small window that's less than what was set
          maps: sectionCollapsed ? heights.maps : mapsRef.current?.getBoundingClientRect().height ?? heights.maps,
          floorPlans,
        })} />
    ) : !sectionCollapsed && (
      <SectionDivider label="Height of the world set's maps" value={Math.round(heights.maps)} onDone={doneResizing} onReset={resetHeights}
        onMove={(maps) => resize({ ...heights, maps })} />
    )}
    </>
  );
};
