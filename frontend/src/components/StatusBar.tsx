import React, { useState } from 'react';
import { useMapStore } from '../store/mapStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { planShownMirrored, shownOverlays, useViewStore } from '../store/viewStore';
import { scaleLabel, resolveUnits } from '../data/mapScales';
import { navigateToMap } from '../utils/navigation';
import { UnsavedChangesDialog } from './dialogs/UnsavedChangesDialog';
import { useCursorStore } from '../store/cursorStore';
import { heightAt, formatHeight } from '../utils/heightGrid';
import { surfaceAt } from '../utils/worldSurface';
import { useWorldSurfaceStore, surfaceKey } from '../store/worldSurfaceStore';
import { ceilingAtPixel, describeCeiling, openSkyShown, readCeilings } from '../utils/ceilings';
import { useCeilingContext } from './useCeilings';
import { useWorldFrame } from './useWorldFrame';
import { formatWorld, pixelToWorld } from '../utils/worldCoords';
import { wrapPixelX } from '../utils/worldWrap';
import { describeMapName, parseLevelMapName } from '../utils/floorPlans';
import { describeUses, planUses } from '../utils/planCopies';
import { goBy, neighbours, useMapHistory } from '../utils/mapHistory';
import type { HistoryEntry } from '../utils/mapHistory';

export const StatusBar: React.FC = () => {
  const { mapData, mapName, mapWorldSet, isDirty, zoom, heights } = useMapStore();
  const ceilingCtx = useCeilingContext();
  const frame = useWorldFrame();
  const surface = useWorldSurfaceStore();
  const childHeights = useViewStore((s) => shownOverlays(s).childHeights);
  const children = childHeights && surface.key === surfaceKey(mapWorldSet, mapName) ? surface.children : [];
  const pointer = useCursorStore((s) => s.mapPos);
  // A drag may run past the edge of a wrapped map: read out the place itself
  const cursor = pointer && mapData ? { x: wrapPixelX(mapData, pointer.x), y: pointer.y } : null;
  const worldSetStore = useWorldSetStore();
  const inActiveWorldSet = mapWorldSet === worldSetStore.activeWorldSetName;
  const parentNode = mapName && inActiveWorldSet ? worldSetStore.parentOf(mapName) : null;
  // The way back: to the map above, or from a floor plan level to the map it was opened from
  const level = parseLevelMapName(mapName);
  const openedFrom = useViewStore((s) => s.levelOpenedFrom);
  // A floor plan shown mirrored (#108): opened from a mirrored copy, or switched in the Shapes panel
  const mirrored = useViewStore((s) => planShownMirrored(s, mapName));
  const back = level ? (openedFrom && openedFrom.worldSet === mapWorldSet && inActiveWorldSet ? openedFrom.map : null) : parentNode?.mapName ?? null;
  const [dirtyGuardTarget, setDirtyGuardTarget] = useState<string | null>(null);
  // Back and forward through the maps opened (utils/mapHistory.ts)
  const history = neighbours(useMapHistory());
  const describe = (e: HistoryEntry) => describeMapName(e.map, worldSetStore.floorPlans)
    + (e.worldSet !== worldSetStore.activeWorldSetName ? ` (${e.worldSet})` : '');

  const handleBreadcrumbClick = () => {
    if (!back) return;
    if (isDirty) {
      setDirtyGuardTarget(back);
    } else {
      navigateToMap(back, { saveFirst: false }).catch(console.error);
    }
  };

  const historyButtons = (
    <span className="status-history">
      <button className="status-history-btn" disabled={!history.back} onClick={() => goBy(-1)} aria-label="Back"
        title={history.back ? `Back to ${describe(history.back)} (Alt+←)` : 'Back: the map you had open before'}>‹</button>
      <button className="status-history-btn" disabled={!history.forward} onClick={() => goBy(1)} aria-label="Forward"
        title={history.forward ? `Forward to ${describe(history.forward)} (Alt+→)` : 'Forward'}>›</button>
    </span>
  );

  if (!mapData) {
    return <div className="status-bar">{historyButtons}<span>No map open</span></div>;
  }

  return (
    <>
      <div className="status-bar">
        {historyButtons}
        {back !== null && (
          <span className="status-breadcrumb">
            <span>&#8593;</span>
            <button
              className="status-breadcrumb-link"
              onClick={handleBreadcrumbClick}
              title={level ? `Back to ${back}` : back}
            >
              {back}
            </button>
            <span style={{ color: '#666' }}>{'>'}</span>
          </span>
        )}
        {level ? (
          <span className="status-name" title="A floor plan level: edits change every copy of the floor plan">
            ⌂ {describeMapName(mapName, worldSetStore.floorPlans)}{isDirty ? ' *' : ''}
            <span style={{ color: '#888' }}> · {describeUses(planUses(worldSetStore.floorPlanUses, level.plan).total)}</span>
            {mirrored && (
              <span className="status-mirrored" title="Shown flipped left to right; the saved plan isn't. Shapes tool → Show mirrored switches it"> · ⇋ Mirrored</span>
            )}
          </span>
        ) : (
          <span className="status-name">
            {mapName || 'Untitled'}{isDirty ? ' *' : ''}
          </span>
        )}
        <span className="status-map-info">
          {mapData.width}×{mapData.height} tiles
        </span>
        {mapData.scale && (
          <span className="status-scale">
            {scaleLabel(mapData.scale, resolveUnits(mapData, worldSetStore.activeWorldSet?.units))}
          </span>
        )}
        {heights && cursor && (() => {
          const units = resolveUnits(mapData, worldSetStore.activeWorldSet?.units);
          const here = children.length > 0
            ? surfaceAt(mapData, heights, children, cursor.x, cursor.y, mapName)
            : { cm: heightAt(mapData, heights, cursor.x, cursor.y), source: mapName };
          const fromChild = here.source !== mapName;
          return (
            <span
              className="status-elevation"
              title={fromChild ? `Elevation under the cursor, from child map '${here.source}'` : 'Elevation under the cursor'}
            >
              {formatHeight(here.cm, units)}
              {fromChild && <span style={{ color: '#888' }}> · {here.source}</span>}
            </span>
          );
        })()}
        {cursor && (() => {
          // Headroom (#45): where there's a ceiling, and "open sky" on levels off the ground
          const units = resolveUnits(mapData, worldSetStore.activeWorldSet?.units);
          const ceiling = ceilingAtPixel(mapData, heights, ceilingCtx, readCeilings(mapData), cursor.x, cursor.y);
          if (!ceiling && !openSkyShown(ceilingCtx, heights)) return null;
          if (ceiling?.source === 'open') {
            return <span className="status-headroom" title="No ceiling under the cursor">open sky<span style={{ color: '#888' }}> · {describeCeiling(ceiling)}</span></span>;
          }
          return (
            <span
              className="status-headroom"
              title={ceiling ? `Headroom under the cursor: ceiling at ${formatHeight(ceiling.cm, units)}${ceilingCtx.level || !heights ? ' above the ground' : ''} (${describeCeiling(ceiling)})` : 'No ceiling under the cursor'}
            >
              {ceiling ? <>↕ {formatHeight(ceiling.headroomCm, units)}<span style={{ color: '#888' }}> · {describeCeiling(ceiling)}</span></> : <span style={{ color: '#888' }}>open sky</span>}
            </span>
          );
        })()}
        {frame && cursor && (() => {
          const units = resolveUnits(mapData, worldSetStore.activeWorldSet?.units);
          const w = pixelToWorld(frame, mapData, cursor.x, cursor.y);
          return (
            <span className="status-world" title={`World position under the cursor: east (x) and north (y) of the world origin on '${frame.root}'`}>
              {formatWorld(w, units, frame.mpu)}
            </span>
          );
        })()}
        <span className="status-zoom">
          {Math.round(zoom * 100)}%
        </span>
      </div>
      {dirtyGuardTarget !== null && (
        <UnsavedChangesDialog
          onCancel={() => setDirtyGuardTarget(null)}
          onDiscard={() => { setDirtyGuardTarget(null); navigateToMap(dirtyGuardTarget, { saveFirst: false }).catch(console.error); }}
          onSave={() => { setDirtyGuardTarget(null); navigateToMap(dirtyGuardTarget, { saveFirst: true }).catch(console.error); }}
        />
      )}
    </>
  );
};
