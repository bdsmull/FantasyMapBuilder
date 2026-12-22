import React, { useState, useEffect, useCallback, useRef } from 'react';
import './App.css';
import { MapCanvas } from './components/MapCanvas';
import { LayerPanel } from './components/LayerPanel';
import { useHeightsLoader } from './components/useHeightsLoader';
import { useWorldSurface } from './components/useWorldSurface';
import { useCrossScaleLines } from './components/useCrossScaleLines';
import { useTerrainChecks } from './components/useTerrainChecks';
import { useCeilings } from './components/useCeilings';
import { useFloorPlanCopies } from './components/useFloorPlanCopies';
import { MapHistoryKeeper } from './components/MapHistoryKeeper';
import { useWorldAncestors } from './components/useWorldFrame';
import { ToolPanel } from './components/ToolPanel';
import { Toolbar } from './components/Toolbar';
import { MenuBar } from './components/MenuBar';
import { StatusBar } from './components/StatusBar';
import { NewMapDialog } from './components/dialogs/NewMapDialog';
import { OpenMapDialog } from './components/dialogs/OpenMapDialog';
import { TilesetDialog } from './components/dialogs/TilesetDialog';
import { WorldSetDialog } from './components/dialogs/WorldSetDialog';
import { MapPropertiesDialog } from './components/dialogs/MapPropertiesDialog';
import { WorldHierarchyPanel } from './components/WorldHierarchyPanel';
import { PanelSizer } from './components/PanelSizer';
import { usePanelCollapsed } from './components/PanelSection';
import type { OpenWorldSetDialogArgs } from './components/WorldHierarchyPanel';
import { useMapStore } from './store/mapStore';
import { useWorldSetStore } from './store/worldSetStore';
import { useViewStore } from './store/viewStore';
import { lineToolKey } from './tools/lineTool';
import { contourKey } from './tools/contourMode';
import { ceilingKey } from './tools/ceilingMode';
import { regionKey } from './tools/regionTool';
import { shapeKey } from './tools/shapeTool';
import { waterKey } from './tools/waterMode';
import { pointKey } from './tools/pointTool';
import { keepsKeys, saveKeyAction } from './utils/keyboard';
import { saveOpenMap } from './utils/saving';
import { LineClassesDialog } from './components/dialogs/LineClassesDialog';
import { PropKindsDialog } from './components/dialogs/PropKindsDialog';

type Dialog = 'new' | 'open' | 'tilesets' | 'worldSets' | 'mapProperties' | null;

export const App: React.FC = () => {
  const [activeDialog, setActiveDialog] = useState<Dialog>(null);
  const [leftPanelOpen, setLeftPanelOpen] = useState<boolean>(false);
  const { activeWorldSetName } = useWorldSetStore();
  const [hierarchyHeight, setHierarchyHeight] = useState<number>(240);
  // The world set section collapses to its header, like Layers and Show (#4)
  const [worldSetCollapsed, toggleWorldSetCollapsed] = usePanelCollapsed('left.worldSet');
  const leftPanelRef = useRef<HTMLElement>(null);
  // New map from the map or the map tree: where it's placed
  const [newMapUnder, setNewMapUnder] = useState<{ parent: string; at?: { x: number; y: number } } | undefined>();
  const newMapAt = useCallback((parent: string, at?: { x: number; y: number }) => {
    setNewMapUnder({ parent, at });
    setLeftPanelOpen(false);
    setActiveDialog('new');
  }, []);
  const [worldSetDialogArgs, setWorldSetDialogArgs] = useState<OpenWorldSetDialogArgs>({});
  const [worldSetDialogKey, setWorldSetDialogKey] = useState<number>(0);
  const { mapData, undo, redo, setTool, setShowGrid, showGrid } = useMapStore();
  useHeightsLoader();
  const { showPalette, setShowPalette, showToolbar, showLeftPanel, showStatusBar, lineClassesOpen, setLineClassesOpen, propKindsOpen, setPropKindsOpen } = useViewStore();
  useWorldSurface();
  useCrossScaleLines();
  useTerrainChecks();
  useCeilings();
  useWorldAncestors();
  useFloorPlanCopies();

  const toggleLeftPanel = useCallback(() => {
    setLeftPanelOpen((prev) => !prev);
  }, []);

  const handleOpenWorldSetDialog = useCallback((args: OpenWorldSetDialogArgs) => {
    setWorldSetDialogArgs(args);
    setWorldSetDialogKey((k) => k + 1); // force remount so useState seeds re-init (Pitfall 5)
    setActiveDialog('worldSets');
  }, []);

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const startHeight = hierarchyHeight;
    const onMove = (moveEvent: PointerEvent) => {
      const delta = moveEvent.clientY - startY;
      const maxHeight = leftPanelRef.current
        ? leftPanelRef.current.clientHeight - 60   // 60px minimum for LayerPanel
        : 9999;
      const newHeight = Math.min(maxHeight, Math.max(80, startHeight + delta));
      setHierarchyHeight(newHeight);
    };
    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  };

  // Global keyboard shortcuts
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    // Ctrl+Z / Ctrl+Y in a field stay the field's own (undo its typing); Ctrl+S is handled
    // before any field sees it (handleSaveKey)
    if (keepsKeys(e.target)) return;

    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); undo(); return; }
      if (e.key === 'y' || e.key === 'Y') { e.preventDefault(); redo(); return; }
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); setActiveDialog('new'); return; }
      if (e.key === 'o' || e.key === 'O') { e.preventDefault(); setActiveDialog('open'); return; }
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      // The active tool's keys (Enter, Esc, Backspace, Delete) come first
      const state = useMapStore.getState();
      const view = useViewStore.getState();
      if (state.selectedTool === 'roads' && lineToolKey(e.key, state, 'road')) { e.preventDefault(); return; }
      if (state.selectedTool === 'height' && state.heightBrush.mode === 'contour' && contourKey(e.key, state)) { e.preventDefault(); return; }
      if (state.selectedTool === 'height' && state.heightBrush.mode === 'ceiling' && ceilingKey(e.key, state)) { e.preventDefault(); return; }
      if (state.selectedTool === 'point' && pointKey(e.key, state)) { e.preventDefault(); return; }
      if (state.selectedTool === 'regions' && regionKey(e.key, state)) { e.preventDefault(); return; }
      if (state.selectedTool === 'shapes' && shapeKey(e.key, state)) { e.preventDefault(); return; }
      if (state.selectedTool === 'water') {
        // Esc stops Convert to River first, in either mode
        const used = view.waterMode === 'rivers'
          ? (view.convertingStream && e.key === 'Escape' ? (view.setConvertingStream(false), true) : lineToolKey(e.key, state, 'water'))
          : waterKey(e.key, state);
        if (used) { e.preventDefault(); return; }
      }
      if (e.key === 'i' || e.key === 'I') { setTool('inspect'); return; }
      if (e.key === 'p' || e.key === 'P') { setShowPalette(!view.showPalette); return; }
      if (e.key === '1') { setTool('terrain'); return; }
      if (e.key === '2') { setTool('height'); return; }
      if (e.key === '3') { setTool('water'); return; }
      if (e.key === '4') { setTool('roads'); return; }
      if (e.key === '5') { setTool('point'); return; }
      if (e.key === '6') { setTool('regions'); return; }
      if (e.key === '7') { setTool('shapes'); return; }
      if (e.key === 'g' || e.key === 'G') { setShowGrid(!showGrid); return; }
      if (e.key === 'Escape') { setActiveDialog(null); useViewStore.getState().setInspected(null); return; }
    }
  }, [undo, redo, setTool, setShowGrid, showGrid, setShowPalette]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Ctrl+S / Cmd+S (#83), on the way down (capture), so a field that keeps its keys or stops
  // them can't hide it: it saves from a panel field too, and the browser's own "Save page
  // as…" never opens, even in a dialog
  useEffect(() => {
    const handleSaveKey = (e: KeyboardEvent) => {
      const save = saveKeyAction(e, !!document.querySelector('.dialog-backdrop'));
      if (!save) return;
      e.preventDefault();
      if (save === 'save' && !e.repeat) void saveOpenMap();
    };
    document.addEventListener('keydown', handleSaveKey, true);
    return () => document.removeEventListener('keydown', handleSaveKey, true);
  }, []);

  useEffect(() => {
    if (!leftPanelOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Element;
      if (leftPanelRef.current && !leftPanelRef.current.contains(target) && !target.closest?.('.panel-sizer--left')) {
        setLeftPanelOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [leftPanelOpen]);

  return (
    <div className="app-layout">
      <MenuBar
        onNew={() => setActiveDialog('new')}
        onOpen={() => setActiveDialog('open')}
        onManageTilesets={() => setActiveDialog('tilesets')}
        onWorldSets={() => {
          setWorldSetDialogArgs({});
          setWorldSetDialogKey((k) => k + 1);
          setActiveDialog('worldSets');
        }}
        onMapProperties={() => setActiveDialog('mapProperties')}
        onOpenLeftPanel={() => setLeftPanelOpen(true)}
      />
      {showToolbar && <Toolbar onToggleLeftPanel={toggleLeftPanel} showPanelToggle={true} />}
      <div className={`editor-body${showPalette ? '' : ' editor-body--no-palette'}${showLeftPanel ? '' : ' editor-body--no-left'}`}>
        {leftPanelOpen && (
          <div className="left-panel-backdrop" onClick={() => setLeftPanelOpen(false)} />
        )}
        <aside
          className={`left-panel${leftPanelOpen ? ' left-panel--open' : ''}`}
          ref={leftPanelRef}
        >
          {activeWorldSetName !== null && (
            <>
              <div style={{ flex: worldSetCollapsed ? 'none' : `0 0 ${hierarchyHeight}px`, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <WorldHierarchyPanel
                  onOpenWorldSetDialog={handleOpenWorldSetDialog}
                  onNewMap={(parent) => newMapAt(parent)}
                  collapsed={worldSetCollapsed}
                  onToggleCollapsed={toggleWorldSetCollapsed}
                />
              </div>
              {!worldSetCollapsed && <div className="panel-resize-handle" onPointerDown={handleResizePointerDown} />}
            </>
          )}
          <div style={{ flex: '1 1 60px', minHeight: 60, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <LayerPanel />
          </div>
        </aside>
        <main className="canvas-area">
          <MapCanvas onOpenWorldSetDialog={handleOpenWorldSetDialog} onNewMap={newMapAt} />
          {!mapData && (
            <div className="canvas-placeholder">
              <div>
                <p>No map open</p>
                <button className="btn-primary" onClick={() => setActiveDialog('new')}>New Map</button>
                <button style={{ marginLeft: 8 }} onClick={() => setActiveDialog('open')}>Open Map</button>
              </div>
            </div>
          )}
        </main>
        {showPalette && (
          <aside className="right-panel">
            <ToolPanel />
          </aside>
        )}
        <PanelSizer id="left" label="Left panel width" />
        {showPalette && <PanelSizer id="right" label="Tool panel width" />}
        {showPalette && <PanelSizer id="tools" label="Tool panel height" />}
      </div>
      {showStatusBar && <StatusBar />}
      <MapHistoryKeeper />

      {activeDialog === 'new' && (
        <NewMapDialog onClose={() => { setActiveDialog(null); setNewMapUnder(undefined); }} placeUnder={newMapUnder} />
      )}
      {activeDialog === 'open' && <OpenMapDialog onClose={() => setActiveDialog(null)} />}
      {activeDialog === 'tilesets' && mapData && <TilesetDialog onClose={() => setActiveDialog(null)} />}
      {activeDialog === 'worldSets' && (
        <WorldSetDialog
          key={worldSetDialogKey}
          onClose={() => { setActiveDialog(null); setWorldSetDialogArgs({}); }}
          initialView={worldSetDialogArgs.initialView}
          initialParentMapName={worldSetDialogArgs.initialParentMapName}
          initialMapName={worldSetDialogArgs.initialMapName}
          initialAnchor={worldSetDialogArgs.initialAnchor}
          hideParent={worldSetDialogArgs.hideParent}
          onNewMap={() => { setWorldSetDialogArgs({}); setActiveDialog('new'); }}
        />
      )}
      {lineClassesOpen && <LineClassesDialog onClose={() => setLineClassesOpen(false)} />}
      {propKindsOpen && <PropKindsDialog onClose={() => setPropKindsOpen(false)} />}
      {activeDialog === 'mapProperties' && mapData && (
        <MapPropertiesDialog onClose={() => setActiveDialog(null)} />
      )}
    </div>
  );
};
