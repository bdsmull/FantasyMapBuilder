import React from 'react';
import { useMapStore } from '../store/mapStore';
import type { ToolName } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';

interface ToolButtonProps {
  name: ToolName;
  label: string;
  shortcut: string;
}

/** The tools, by subject (#38); each one's settings show in the tool panel (right). */
const TOOLS: ToolButtonProps[] = [
  { name: 'inspect', label: 'Inspect', shortcut: 'I' },
  { name: 'terrain', label: 'Terrain', shortcut: '1' },
  { name: 'height', label: 'Height', shortcut: '2' },
  { name: 'water', label: 'Water', shortcut: '3' },
  { name: 'roads', label: 'Roads', shortcut: '4' },
  { name: 'point', label: 'Points', shortcut: '5' },
  { name: 'regions', label: 'Regions', shortcut: '6' },
  { name: 'shapes', label: 'Shapes', shortcut: '7' },
];

interface ToolbarProps {
  onToggleLeftPanel?: () => void;
  showPanelToggle?: boolean;
}

export const Toolbar: React.FC<ToolbarProps> = ({ onToggleLeftPanel, showPanelToggle }) => {
  const { selectedTool, setTool, zoom, setZoom, setPan, showGrid, setShowGrid, mapData, undo, redo, past, future } = useMapStore();
  const showToolPanel = useViewStore((s) => s.showPalette);
  const setShowToolPanel = useViewStore((s) => s.setShowPalette);

  const zoomIn = () => setZoom(zoom * 1.2);
  const zoomOut = () => setZoom(zoom / 1.2);
  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div className="toolbar">
      {showPanelToggle && (
        <>
          <button
            className="tool-btn panel-toggle-btn"
            onClick={onToggleLeftPanel}
            title="Toggle layers panel"
            aria-label="Toggle layers panel"
          >
            ☰
          </button>
          <div className="tool-separator" />
        </>
      )}
      <div className="tool-group">
        {TOOLS.map((t) => (
          <button
            key={t.name}
            className={`tool-btn${selectedTool === t.name ? ' active' : ''}`}
            onClick={() => {
              // Choosing the active tool again brings back a hidden tool panel
              if (t.name === selectedTool && !showToolPanel) setShowToolPanel(true);
              setTool(t.name);
            }}
            title={`${t.label} (${t.shortcut})`}
            disabled={!mapData}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="tool-separator" />

      <div className="tool-group">
        <button className="tool-btn" onClick={undo} disabled={past.length === 0} title="Undo (Ctrl+Z)">
          ↩ Undo
        </button>
        <button className="tool-btn" onClick={redo} disabled={future.length === 0} title="Redo (Ctrl+Y)">
          ↪ Redo
        </button>
      </div>

      <div className="tool-separator" />

      <div className="tool-group">
        <button className="tool-btn" onClick={zoomOut} disabled={!mapData} title="Zoom out">−</button>
        <span className="zoom-label">{Math.round(zoom * 100)}%</span>
        <button className="tool-btn" onClick={zoomIn} disabled={!mapData} title="Zoom in">+</button>
        <button className="tool-btn" onClick={resetView} disabled={!mapData} title="Reset view">⤢</button>
      </div>

      <div className="tool-separator" />

      <button
        className={`tool-btn${showGrid ? ' active' : ''}`}
        onClick={() => setShowGrid(!showGrid)}
        disabled={!mapData}
        title="Toggle grid (G)"
      >
        Grid
      </button>
    </div>
  );
};
