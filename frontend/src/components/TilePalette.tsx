import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useMapStore } from '../store/mapStore';
import { tilesetImageUrl } from '../api/client';
import { CursorTooltip } from './CursorTooltip';
import { drawTerrainSymbol, symbolInk, tileSymbol } from '../canvas/terrainSymbols';
import { TILE_CODE } from '../data/defaultTilesets';
import type { TmjTileset } from '../types/tmj';

/** Palette canvas pixels per tile pixel. */
const _RESOLUTION = 2;

/** Every tileset of the open map, each under its name when there are several. */
export const TilePalette: React.FC = () => {
  const tilesets = useMapStore((s) => s.mapData?.tilesets);
  if (!tilesets || tilesets.length === 0) {
    return (
      <div className="panel-empty" style={{ padding: '8px' }}>
        No tileset loaded
      </div>
    );
  }
  return (
    <>
      {tilesets.map((ts) => (
        <div key={`${ts.firstgid}-${ts.name}`}>
          {tilesets.length > 1 && <div className="tile-palette-name">{ts.name}</div>}
          <TilesetPalette tileset={ts} />
        </div>
      ))}
    </>
  );
};

/** One tileset's tiles; clicking one makes it the tile to paint. */
const TilesetPalette: React.FC<{ tileset: TmjTileset }> = ({ tileset }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeGid = useMapStore((s) => s.activeGid);
  const setActiveGid = useMapStore((s) => s.setActiveGid);
  const [tooltip, setTooltip] = useState<{ label: string; x: number; y: number } | null>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cols = tileset.columns || 8;
    const rows = Math.ceil(tileset.tilecount / cols);
    const tw = tileset.tilewidth;
    const th = tileset.tileheight;

    // Drawn at twice the tiles' size, so symbols stay sharp when the panel stretches it
    canvas.width = cols * tw * _RESOLUTION;
    canvas.height = rows * th * _RESOLUTION;
    ctx.setTransform(_RESOLUTION, 0, 0, _RESOLUTION, 0, 0);

    if (tileset.image) {
      const img = new Image();
      img.onload = () => {
        ctx.imageSmoothingEnabled = false; // sprite art stays crisp at 2×
        ctx.drawImage(img, 0, 0);
        highlightSelected(ctx, tileset, tw, th);
      };
      img.src = tilesetImageUrl(tileset.image);
    } else {
      // Placeholder: draw colored rectangles
      ctx.fillStyle = '#222';
      ctx.fillRect(0, 0, cols * tw, rows * th);
      for (const tile of tileset.tiles) {
        const lid = tile.id;
        const tx = (lid % cols) * tw;
        const ty = Math.floor(lid / cols) * th;
        const props = Object.fromEntries(tile.properties.map((p) => [p.name, p.value]));
        const r = Number(props['color_r'] ?? 200);
        const g = Number(props['color_g'] ?? 200);
        const b = Number(props['color_b'] ?? 200);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(tx + 1, ty + 1, tw - 2, th - 2);
        const symbol = tileSymbol(tile);
        if (symbol) {
          const size = Math.min(tw, th) * 0.8;
          drawTerrainSymbol(ctx, symbol, tx + (tw - size) / 2, ty + (th - size) / 2, size, symbolInk([r, g, b]));
        }
      }
      highlightSelected(ctx, tileset, tw, th);
    }
  }, [tileset, activeGid]);

  function highlightSelected(
    ctx: CanvasRenderingContext2D,
    ts: TmjTileset,
    tw: number,
    th: number,
  ) {
    // Find the local ID for the active GID within this tileset
    const lid = activeGid - ts.firstgid;
    if (lid < 0 || lid >= ts.tilecount) return;
    const cols = ts.columns || 8;
    const tx = (lid % cols) * tw;
    const ty = Math.floor(lid / cols) * th;
    ctx.strokeStyle = 'rgba(255,220,0,0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(tx + 1, ty + 1, tw - 2, th - 2);
  }

  useEffect(() => { draw(); }, [draw]);

  const tileAtEvent = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const cols = tileset.columns || 8;
    const rows = Math.ceil(tileset.tilecount / cols);
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * cols);
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * rows);
    const lid = row * cols + col;
    return (col >= 0 && col < cols && lid >= 0 && lid < tileset.tilecount) ? lid : null;
  };

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const lid = tileAtEvent(e);
    if (lid === null) { setTooltip(null); return; }
    const entry = tileset.tiles.find((t) => t.id === lid);
    if (entry?.type) {
      const code = entry.properties.find((p) => p.name === TILE_CODE)?.value;
      setTooltip({ label: typeof code === 'string' ? `${entry.type} (${code})` : entry.type, x: e.clientX, y: e.clientY });
    } else {
      setTooltip(null);
    }
  }, [tileset]);

  const onMouseLeave = useCallback(() => setTooltip(null), []);

  const onClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const lid = tileAtEvent(e);
    if (lid !== null) setActiveGid(tileset.firstgid + lid);
  }, [tileset, setActiveGid]);

  return (
    <>
      <div className="tile-palette">
        <div>
          <canvas
            ref={canvasRef}
            onClick={onClick}
            onMouseMove={onMouseMove}
            onMouseLeave={onMouseLeave}
            style={{ display: 'block', width: '100%', cursor: 'pointer', imageRendering: tileset.image ? 'pixelated' : 'auto' }}
          />
        </div>
      </div>
      {tooltip && (
        <CursorTooltip x={tooltip.x} y={tooltip.y} style={{
          background: 'rgba(0,0,0,0.82)',
          color: '#fff',
          padding: '2px 7px',
          borderRadius: 3,
          fontSize: 11,
          zIndex: 1000,
          whiteSpace: 'nowrap',
        }}>
          {tooltip.label}
        </CursorTooltip>
      )}
    </>
  );
};
