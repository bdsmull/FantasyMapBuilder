import React, { useState, useRef, useEffect } from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { closeWorldSet } from '../utils/navigation';
import { hexLayout, hexMapPixelSize } from '../canvas/hexGeometry';
import { useNarrowViewport } from './useNarrowViewport';

interface MenuBarProps {
  onNew: () => void;
  onOpen: () => void;
  onManageTilesets: () => void;
  onWorldSets: () => void;
  onMapProperties: () => void;
  /** Slide the left panel in (narrow screens, where View → Left Panel opens it instead of toggling it). */
  onOpenLeftPanel: () => void;
}

type MenuName = 'file' | 'edit' | 'view' | null;

export const MenuBar: React.FC<MenuBarProps> = ({ onNew, onOpen, onManageTilesets, onWorldSets, onMapProperties, onOpenLeftPanel }) => {
  const [openMenu, setOpenMenu] = useState<MenuName>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const { mapData, mapName, isDirty, saveMapToServer, closeMap, undo, redo, past, future, showGrid, setShowGrid, zoom, setZoom, setPan } = useMapStore();

  // Close menu on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const {
    showPalette, setShowPalette,
    showToolbar, setShowToolbar, showLeftPanel, setShowLeftPanel, showStatusBar, setShowStatusBar,
  } = useViewStore();
  const narrow = useNarrowViewport();
  const activeWorldSetName = useWorldSetStore((s) => s.activeWorldSetName);
  const toggle = (name: MenuName) => setOpenMenu((prev) => (prev === name ? null : name));
  const close = () => setOpenMenu(null);

  // File → Close Map and Close World Set (which closes its open map too). A map's
  // unsaved changes are asked about first (closeGuard: what is being closed), not discarded.
  const [closeGuard, setCloseGuard] = useState<'map' | 'worldSet' | null>(null);
  const finishClose = (what: 'map' | 'worldSet') => {
    if (what === 'map') closeMap();
    else closeWorldSet().catch((e: unknown) => alert(e instanceof Error ? e.message : String(e)));
  };
  const handleClose = (what: 'map' | 'worldSet') => {
    close();
    if (mapData && isDirty) setCloseGuard(what);
    else finishClose(what);
  };
  const handleCloseGuardDiscard = () => {
    const what = closeGuard;
    setCloseGuard(null);
    closeMap();
    if (what === 'worldSet') finishClose(what);
  };
  const handleCloseGuardSave = async () => {
    const what = closeGuard;
    setCloseGuard(null);
    if (!what) return;
    try {
      await saveMapToServer();
    } catch (e) {
      alert(`Save failed: ${e}`);
      return;
    }
    finishClose(what);
  };

  const handleSave = async () => {
    close();
    if (!mapData) return;
    if (!mapName) return; // should not happen — new map creates a name
    try {
      await saveMapToServer();
    } catch (e) {
      alert(`Save failed: ${e}`);
    }
  };

  const handleDownload = () => {
    close();
    if (!mapData) return;
    const blob = new Blob([JSON.stringify(mapData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mapName || 'map'}.tmj`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = () => {
    close();
    // Create an offscreen canvas and render the full map to it
    const canvas = document.createElement('canvas');
    if (!mapData) return;
    const isHex = mapData.orientation === 'hexagonal';
    const size = isHex
      ? hexMapPixelSize(hexLayout(mapData), mapData.width, mapData.height)
      : { width: mapData.width * mapData.tilewidth, height: mapData.height * mapData.tileheight };
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Render at zoom=1 from origin
    Promise.all([import('../canvas/tileRenderer'), import('../canvas/hexRenderer')]).then(([{ renderTileMap }, { renderHexMap }]) => {
      (isHex ? renderHexMap : renderTileMap)(ctx, mapData, {
        view: { zoom: 1, pan: { x: 0, y: 0 } },
        showGrid: false,
        onImageLoad: () => {
          canvas.toBlob((blob) => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${mapName || 'map'}.png`;
            a.click();
            URL.revokeObjectURL(url);
          });
        },
      });
      // Trigger immediately (in case all images were cached)
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${mapName || 'map'}.png`;
        a.click();
        URL.revokeObjectURL(url);
      });
    });
  };

  const hasMap = !!mapData;

  return (
    <nav className="menu-bar" ref={barRef}>
      <span className="app-title">Map Editor</span>

      {/* File */}
      <div className="menu-item">
        <button className="menu-btn" onClick={() => toggle('file')}>File</button>
        {openMenu === 'file' && (
          <ul className="menu-dropdown">
            <li onClick={() => { close(); onNew(); }}>New Map…</li>
            <li onClick={() => { close(); onOpen(); }}>Open…</li>
            <li onClick={() => { close(); onWorldSets(); }}>World Sets…</li>
            <li className="menu-sep" />
            <li onClick={handleSave} className={!hasMap ? 'disabled' : ''}>
              Save {isDirty ? '*' : ''} <kbd>Ctrl+S</kbd>
            </li>
            <li onClick={handleDownload} className={!hasMap ? 'disabled' : ''}>Download .tmj</li>
            <li className="menu-sep" />
            <li onClick={handleExportPng} className={!hasMap ? 'disabled' : ''}>Export as PNG</li>
            <li className="menu-sep" />
            <li onClick={() => { close(); onMapProperties(); }} className={!hasMap ? 'disabled' : ''}>Map Properties…</li>
            <li className="menu-sep" />
            <li onClick={() => handleClose('map')} className={!hasMap ? 'disabled' : ''}>Close Map</li>
            <li
              onClick={() => handleClose('worldSet')}
              className={!activeWorldSetName ? 'disabled' : ''}
              title="Close the world set and its open map"
            >
              Close World Set
            </li>
          </ul>
        )}
      </div>

      {/* Edit */}
      <div className="menu-item">
        <button className="menu-btn" onClick={() => toggle('edit')}>Edit</button>
        {openMenu === 'edit' && (
          <ul className="menu-dropdown">
            <li onClick={() => { close(); undo(); }} className={past.length === 0 ? 'disabled' : ''}>
              Undo <kbd>Ctrl+Z</kbd>
            </li>
            <li onClick={() => { close(); redo(); }} className={future.length === 0 ? 'disabled' : ''}>
              Redo <kbd>Ctrl+Y</kbd>
            </li>
            <li className="menu-sep" />
            <li onClick={() => { close(); onManageTilesets(); }} className={!hasMap ? 'disabled' : ''}>
              Manage Tilesets…
            </li>
            <li
              onClick={() => { close(); useViewStore.getState().setLineClassesOpen(true); }}
              className={!activeWorldSetName ? 'disabled' : ''}
              title={activeWorldSetName ? "The active world set's road and river classes" : 'Open a world set first (File → World Sets…)'}
            >
              Road &amp; River Classes…
            </li>
            <li
              onClick={() => { close(); useViewStore.getState().setPropKindsOpen(true); }}
              className={!activeWorldSetName ? 'disabled' : ''}
              title={activeWorldSetName ? "The active world set's prop location kinds: doors, chests, beds…" : 'Open a world set first (File → World Sets…)'}
            >
              Prop Kinds…
            </li>
          </ul>
        )}
      </div>

      {/* View */}
      <div className="menu-item">
        <button className="menu-btn" onClick={() => toggle('view')}>View</button>
        {openMenu === 'view' && (
          <ul className="menu-dropdown">
            <li onClick={() => { close(); setZoom(zoom * 1.2); }} className={!hasMap ? 'disabled' : ''}>
              Zoom In <kbd>Ctrl++</kbd>
            </li>
            <li onClick={() => { close(); setZoom(zoom / 1.2); }} className={!hasMap ? 'disabled' : ''}>
              Zoom Out <kbd>Ctrl+−</kbd>
            </li>
            <li onClick={() => { close(); setZoom(1); setPan({ x: 0, y: 0 }); }} className={!hasMap ? 'disabled' : ''}>
              Reset Zoom <kbd>Ctrl+0</kbd>
            </li>
            <li className="menu-sep" />
            <li onClick={() => { close(); setShowGrid(!showGrid); }} className={!hasMap ? 'disabled' : ''}>
              {showGrid ? '✓ ' : '  '}Show Grid <kbd>G</kbd>
            </li>
            <li onClick={() => { close(); setShowToolbar(!showToolbar); }} title="Tools, undo/redo, zoom and grid (the tool keys work without it)">
              {showToolbar ? '✓ ' : '  '}Toolbar
            </li>
            {narrow ? (
              <li onClick={() => { close(); onOpenLeftPanel(); }} title="The world set hierarchy, Layers and Show">
                {'  '}Left Panel
              </li>
            ) : (
              <li onClick={() => { close(); setShowLeftPanel(!showLeftPanel); }} title="The world set hierarchy, Layers and Show">
                {showLeftPanel ? '✓ ' : '  '}Left Panel
              </li>
            )}
            <li onClick={() => { close(); setShowPalette(!showPalette); }}>
              {showPalette ? '✓ ' : '  '}Tool Panel <kbd>P</kbd>
            </li>
            <li onClick={() => { close(); setShowStatusBar(!showStatusBar); }} title="Parent map link, map name, size, scale and zoom">
              {showStatusBar ? '✓ ' : '  '}Status Bar
            </li>
          </ul>
        )}
      </div>
      {closeGuard && (
        <div className="dialog-backdrop" onClick={() => setCloseGuard(null)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <div className="dialog-title">Unsaved Changes</div>
            <p>"{mapName}" has unsaved changes. Save them before closing {closeGuard === 'map' ? 'it' : 'the world set'}?</p>
            <div className="dialog-buttons">
              <button className="btn-secondary" onClick={() => setCloseGuard(null)}>Keep Editing</button>
              <button className="btn-danger" onClick={handleCloseGuardDiscard}>Discard Changes</button>
              <button className="btn-primary" onClick={handleCloseGuardSave}>Save &amp; Close</button>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
};
