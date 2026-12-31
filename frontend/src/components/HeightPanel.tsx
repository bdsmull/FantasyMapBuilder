import React, { useState, useEffect, useRef } from 'react';
import { useMapStore } from '../store/mapStore';
import { useWorldSetStore } from '../store/worldSetStore';
import { parseLevelMapName } from '../utils/floorPlans';
import { resolveUnits } from '../data/mapScales';
import { createPatch, formatHeight, hasHeightsProperty, parseHeightToCm } from '../utils/heightGrid';
import { CeilingControls } from './CeilingControls';
import { HeightBrushControls } from './HeightBrushControls';
import { GenerateControls } from './GenerateControls';
import { HeightmapExport, HeightmapImport } from './HeightmapControls';
import { useEdgeFits } from './useEdgeFits';
import { edgeFit, groundUnder, rebasedHeights, rebaseShiftRange } from '../utils/elevationFit';
import {
  hasAbsoluteTerrain, hasRelativeTerrain, hasTerrainHeights, heightsFromTerrain, terrainGaps, describeTerrainGaps,
} from '../utils/terrainHeights';
import type { HeightPatch } from '../utils/heightGrid';
import { generateHeights, tooCoarse, variationFeatureSizeM } from '../utils/heightGeneration';
import { useWorldSurfaceStore, surfaceKey } from '../store/worldSurfaceStore';
import { resolveMetersPerUnit } from '../data/mapScales';
import { generationPlacement, worldGenerationSettings } from './generationPlacement';
import { readSpots, spotTargets } from '../utils/spotHeights';
import { readContours, contourTargets } from '../utils/contours';
import { fitHeights } from '../utils/surfaceFit';
import { PanelSection } from './PanelSection';

/**
 * The Height tool's panel (#38): add or remove the map's elevation, build it (from
 * terrain, generated detail, spot heights and contours, fitting it to the parent map),
 * export or import it as an engine heightmap (#46), and the height brush. Heights are saved with the map (Ctrl+S). How the elevation is
 * shown is in the left panel's Show section.
 */
export const HeightPanel: React.FC = () => {
  const { mapData, mapName, mapWorldSet, heights, addElevation, removeElevation } = useMapStore();
  const worldSetUnits = useWorldSetStore((s) => s.activeWorldSet?.units);
  const activeWorldSetName = useWorldSetStore((s) => s.activeWorldSetName);
  const surface = useWorldSurfaceStore();
  // Heights from terrain options (#66 follow-up): relative terrain, re-base, variation
  const [keepToParent, setKeepToParent] = useState(true);
  const [addVariation, setAddVariation] = useState(true);
  const [groundLevel, setGroundLevel] = useState('0');
  const [working, setWorking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [startHeight, setStartHeight] = useState('0');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [tilt, setTilt] = useState(false);
  const { self: parentFit } = useEdgeFits();
  const replaceHeights = useMapStore((s) => s.replaceHeights);
  const [terrainNote, setTerrainNoteOnly] = useState('');
  const [addNote, setAddNote] = useState('');
  // Painted terrain that heights from terrain couldn't set (shown as a warning)
  const [gapNote, setGapNote] = useState('');
  // A gap note to show once the map's new elevation is in place (adding clears the notes)
  const pendingGapNote = useRef<string | null>(null);
  /** A note under the action buttons; a new one replaces any gap warning. */
  const setTerrainNote = (text: string) => { setTerrainNoteOnly(text); setGapNote(''); };
  const [generating, setGenerating] = useState(false);
  const [fitting, setFitting] = useState(false);
  const [heightmap, setHeightmap] = useState<'export' | 'import' | null>(null);
  useEffect(() => {
    setTerrainNoteOnly('');
    setAddNote('');
    setGapNote(pendingGapNote.current ?? '');
    pendingGapNote.current = null;
  }, [mapName, heights]);

  if (!mapData) return null;
  const units = resolveUnits(mapData, worldSetUnits);
  const unitLabel = units === 'imperial' ? 'ft' : 'm';
  const startCm = parseHeightToCm(startHeight, units);
  const terrainReady = hasTerrainHeights(mapData);
  const setUpHint = 'Set them under Edit → Manage Tilesets → Heights… ("Suggest values" fills in common types).';
  /** What heights from terrain left at their current height, with where to fix it; '' when nothing. */
  const gapsAfterTerrain = () => {
    const { gaps, emptyCells } = terrainGaps(mapData);
    const note = describeTerrainGaps(gaps, emptyCells);
    return note && gaps.length ? `${note} ${setUpHint}` : note;
  };
  /** Why heights from terrain set nothing. */
  const terrainProblem = () => (terrainReady
    ? `None of the terrain painted on this map has a height setting (base or offset). ${setUpHint}`
    : `This map's terrain types have no height settings yet. ${setUpHint}`);

  // The parent's ground, which relative terrain (offsets) is measured from
  const parent = surface.parentKey === surfaceKey(mapWorldSet, mapName) ? surface.parent : null;
  const relative = hasRelativeTerrain(mapData);
  const absolute = hasAbsoluteTerrain(mapData);
  const groundCm = parseHeightToCm(groundLevel, units);
  const mpu = resolveMetersPerUnit(mapData, worldSetUnits);
  const canVary = relative && mapWorldSet === activeWorldSetName && !!mpu
    && !tooCoarse({ seed: 0, featureSizeM: variationFeatureSizeM(mpu) }, mpu);

  /**
   * Heights from the painted terrain, as one result: relative types on the parent's ground
   * (or `levelCm` without a parent), then re-based to the parent's ground and varied as the
   * options say. Returns the heights, how many samples terrain set, and what was done.
   */
  const terrainHeights = async (map: typeof mapData, patch: HeightPatch, levelCm: number) => {
    const ground = parent ? groundUnder(map, patch.cols, patch.rows, parent.place, parent.map, parent.patch) : null;
    let { cm, changed } = heightsFromTerrain(map, patch, ground ? (i) => ground[i] : () => levelCm);
    const done: string[] = [];
    if (changed > 0 && relative && parent) done.push(`relative types on the ground of '${parent.name}'`);
    if (changed > 0 && keepToParent && parent && absolute) {
      const fit = edgeFit(map, { ...patch, cm }, parent.place, parent.map, parent.patch);
      if (fit && Math.round(fit.meanAbsDiffCm) > 0) {
        cm = rebasedHeights(map, { ...patch, cm }, fit, tilt);
        done.push(`re-based to '${parent.name}'`);
      }
    }
    if (changed > 0 && addVariation && canVary && mpu) {
      const stored = await worldGenerationSettings();
      const { origin, circumferenceM } = await generationPlacement(mapName, map, mpu);
      const varied = generateHeights(map, { ...patch, cm }, {
        settings: { ...stored, featureSizeM: variationFeatureSizeM(mpu) },
        mpu, origin, strength: 1, fallbackReliefCm: 0, circumferenceM,
      });
      if (varied.changed > 0) { cm = varied.cm; done.push('variation added'); }
    }
    return { cm, changed, done };
  };

  /** Set heights from the painted terrain (one undo step); returns how many samples it set and what was done. */
  const fromTerrain = async (): Promise<{ changed: number; done: string[] }> => {
    const { mapData: map, heights: patch } = useMapStore.getState();
    if (!map || !patch || groundCm === null) return { changed: 0, done: [] };
    const result = await terrainHeights(map, patch, groundCm);
    if (result.changed > 0) replaceHeights(result.cm);
    return result;
  };

  /** Add elevation starting from the terrain; explains instead when there's nothing to start from. */
  const addFromTerrain = async () => {
    if (startCm === null) return;
    // Without a parent, relative terrain sits on the starting height
    const result = await terrainHeights(mapData, createPatch(mapData, startCm), startCm);
    if (result.changed === 0) { setAddNote(terrainProblem()); return; }
    pendingGapNote.current = gapsAfterTerrain();
    addElevation(startCm);
    replaceHeights(result.cm);
    setAdding(false);
  };

  if (!heights) {
    if (hasHeightsProperty(mapData)) {
      return <div className="elevation-panel"><span className="layer-name" style={{ color: '#888' }}>Loading elevation…</span></div>;
    }
    return (
      <>
      <div className="elevation-panel">
        <div style={{ color: '#888', fontSize: 12, marginBottom: 6 }}>
          This map has no elevation yet. Add a height surface to shape the ground, and for lakes, the sea and flow.
        </div>
        {parseLevelMapName(mapName) && (
          <div style={{ color: '#888', fontSize: 12, marginBottom: 6 }}>
            On a floor plan, 0 is this level's own floor: use heights for steps and slopes, not to raise the level. Its height above the ground comes from the levels' heights, in the plan's Edit… dialog.
          </div>
        )}
        {!adding ? (
          <button className="btn-secondary" onClick={() => setAdding(true)} title="Give this map a height surface">
            Add elevation…
          </button>
        ) : (
          <div>
            <label style={{ display: 'block', marginBottom: 4 }}>
              Starting height ({unitLabel}){' '}
              <input
                type="text"
                value={startHeight}
                onChange={(e) => setStartHeight(e.target.value)}
                style={{ width: 80 }}
              />
            </label>
            <button className="btn-primary" disabled={startCm === null} onClick={() => { addElevation(startCm ?? 0); setAdding(false); }}>
              Add
            </button>{' '}
            <button
              className="btn-secondary"
              disabled={startCm === null}
              title="Start from the painted terrain types' heights; places without one get the starting height"
              onClick={() => { addFromTerrain().catch((e) => setAddNote(String(e))); }}
            >
              Add from terrain
            </button>{' '}
            <button onClick={() => { setAdding(false); setAddNote(''); }}>Cancel</button>
            {addNote && <div style={{ color: '#fbbf24', fontSize: 12, marginTop: 4 }}>{addNote}</div>}
          </div>
        )}
      </div>
      {/* Headroom needs no elevation */}
      <PanelSection id="height.ceiling" title="Ceiling">
        <div style={{ padding: '4px 8px', fontSize: 12 }}><CeilingControls units={units} /></div>
      </PanelSection>
      </>
    );
  }

  return (
    <>
    <PanelSection id="height.brush" title="Brush">
      <HeightBrushControls units={units} />
    </PanelSection>
    <PanelSection id="height.elevation" title="Elevation">
    <div className="elevation-panel">
      {parentFit && (() => {
        const shift = rebaseShiftRange(mapData, heights, parentFit.fit, tilt);
        const fmt = (cm: number) => formatHeight(Math.round(Math.abs(cm)), units);
        const preview = Math.round(shift.min) === Math.round(shift.max)
          ? `${shift.min >= 0 ? 'Raises' : 'Lowers'} the map by ${fmt(shift.min)}`
          : `Moves it by ${shift.min < 0 ? '−' : '+'}${fmt(shift.min)} to ${shift.max < 0 ? '−' : '+'}${fmt(shift.max)} across the map`;
        const nothingToDo = Math.round(shift.min) === 0 && Math.round(shift.max) === 0;
        const note = !nothingToDo ? preview + '.'
          : !parentFit.mismatch ? 'Already fits.'
          : tilt ? "Shifting and tilting can't improve this: the parent's ground isn't even under this map."
          : "Shifting can't improve this; try Tilt to match.";
        return (
          <div className="elevation-fit" style={{ padding: '4px 8px', fontSize: 12, borderTop: '1px solid #333' }}>
            <div style={{ color: parentFit.mismatch ? '#fbbf24' : '#aaa', marginBottom: 4 }} title="Compares this map's edge band with the parent's own heights under it">
              {parentFit.mismatch ? '⚠ ' : ''}Fit to parent: {parentFit.summary}
            </div>
            <label title="Also tilt the map to follow the slope of the parent around it" style={{ marginRight: 8 }}>
              <input type="checkbox" checked={tilt} onChange={(e) => setTilt(e.target.checked)} /> Tilt to match
            </label>
            <button
              className="btn-secondary"
              style={{ fontSize: 11 }}
              disabled={nothingToDo}
              title={`${preview}. Changes this map's heights (undoable); hand-set marks are kept.`}
              onClick={() => replaceHeights(rebasedHeights(mapData, heights, parentFit.fit, tilt))}
            >
              Re-base
            </button>
            <div style={{ color: '#888', marginTop: 2 }}>{note}</div>
          </div>
        );
      })()}
      <div style={{ padding: '2px 8px', fontSize: 12 }}>
        <button
          className="btn-secondary"
          style={{ fontSize: 11 }}
          disabled={working || groundCm === null}
          title="Set heights from the painted terrain types' heights, smoothed between types. Relative types sit on the parent map's ground. Hand-set heights are kept. Undoable."
          onClick={() => {
            setWorking(true);
            fromTerrain().then(({ changed: n, done }) => {
              const allHandSet = terrainReady && heightsFromTerrain(mapData, { ...heights, mask: new Uint8Array(heights.mask.length) }).changed > 0;
              const gaps = n > 0 ? gapsAfterTerrain() : '';
              setTerrainNote(n > 0 ? `Set ${n.toLocaleString('en-US')} heights from terrain${done.length ? ` (${done.join('; ')})` : ''}.`
                : allHandSet ? 'All the terrain with heights is under hand-set heights (Release unprotects them).'
                : terrainProblem());
              setGapNote(gaps);
            }).catch((e) => setTerrainNote(`Heights from terrain failed: ${e instanceof Error ? e.message : String(e)}`))
              .finally(() => setWorking(false));
          }}
        >
          {working ? 'Working…' : 'Heights from terrain'}
        </button>{' '}
        <button
          className={`btn-secondary${generating ? ' active' : ''}`}
          style={{ fontSize: 11 }}
          title="Add natural-looking detail on top of the current heights"
          onClick={() => setGenerating(!generating)}
        >
          Generate…
        </button>{' '}
        {(() => {
          const spots = readSpots(mapData);
          const contours = readContours(mapData);
          const n = spots.length + contours.length;
          const plural = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`;
          const what = [spots.length ? plural(spots.length, 'spot height') : '', contours.length ? plural(contours.length, 'contour') : '']
            .filter(Boolean).join(' and ');
          return (
            <button
              className="btn-secondary"
              style={{ fontSize: 11 }}
              disabled={n === 0 || fitting}
              title={n
                ? 'Bend the surface so it passes through every spot height and follows every contour, keeping its shape. Hand-set heights are kept. Undoable.'
                : 'No spot heights or contours yet: add them with the Height tool in Spot or Contour mode'}
              onClick={() => {
                // Let the button show "Fitting…" before the work (a second or two on a large map)
                setFitting(true);
                setTimeout(() => {
                  setFitting(false);
                  const { mapData: map, heights: patch } = useMapStore.getState();
                  if (!map || !patch) return;
                  const result = fitHeights(map, patch, [...spotTargets(spots), ...contourTargets(map, contours)]);
                  if (result.changed > 0) replaceHeights(result.cm);
                  const miss = result.maxMissCm >= 50
                    ? ` Largest remaining difference ${formatHeight(result.maxMissCm, units)} (hand-set heights, or contours that cross or crowd each other).`
                    : '';
                  setTerrainNote(result.changed > 0
                    ? `Fitted to ${what}.${miss}`
                    : `The surface already matches the ${what}.${miss}`);
                }, 30);
              }}
            >
              {fitting ? 'Fitting…' : <>Fit to spots &amp; contours ({n})</>}
            </button>
          );
        })()}
        {(relative || (parent && absolute)) && (
          <div style={{ marginTop: 4, color: '#aaa' }}>
            {relative && !parent && (
              <label title="Relative terrain (offsets such as a pond's −1.5 m) is measured from this height: this map has no parent with heights to follow" style={{ marginRight: 8 }}>
                Ground level ({unitLabel}){' '}
                <input type="text" value={groundLevel} onChange={(e) => setGroundLevel(e.target.value)}
                  style={{ width: 60, borderColor: groundCm === null ? '#c44' : undefined }} />
              </label>
            )}
            {parent && absolute && (
              <label title={`After setting heights, shift (or with Tilt to match, tilt) this map so its edges meet '${parent.name}''s ground`} style={{ marginRight: 8 }}>
                <input type="checkbox" checked={keepToParent} onChange={(e) => setKeepToParent(e.target.checked)} /> Keep to the parent's ground
              </label>
            )}
            {relative && (
              <label title={canVary
                ? "Also add bumps of each type's relief, up to 16 cells across, from the world set's pattern (as Generate does)"
                : "Needs this map's scale and its world set open"}>
                <input type="checkbox" checked={addVariation && canVary} disabled={!canVary} onChange={(e) => setAddVariation(e.target.checked)} /> Add variation
              </label>
            )}
          </div>
        )}
        {terrainNote && <div style={{ color: '#888', marginTop: 4 }}>{terrainNote}</div>}
        {gapNote && <div style={{ color: '#fbbf24', marginTop: 4 }}>⚠ {gapNote}</div>}
      </div>
      {generating && <GenerateControls units={units} onClose={() => setGenerating(false)} />}
      <div style={{ padding: '2px 8px', fontSize: 12 }}>
        <button
          className={`btn-secondary${heightmap === 'export' ? ' active' : ''}`}
          style={{ fontSize: 11 }}
          title="Save the heights as a 16-bit PNG or RAW heightmap for a game engine"
          onClick={() => setHeightmap(heightmap === 'export' ? null : 'export')}
        >
          Export heightmap…
        </button>{' '}
        <button
          className={`btn-secondary${heightmap === 'import' ? ' active' : ''}`}
          style={{ fontSize: 11 }}
          title="Set the heights from a heightmap image or RAW file"
          onClick={() => setHeightmap(heightmap === 'import' ? null : 'import')}
        >
          Import heightmap…
        </button>
      </div>
      {heightmap === 'export' && <HeightmapExport units={units} onClose={() => setHeightmap(null)} />}
      {heightmap === 'import' && <HeightmapImport units={units} onClose={() => setHeightmap(null)} />}
      <div style={{ padding: '2px 8px' }}>
        {!confirmRemove ? (
          <button className="btn-secondary" onClick={() => setConfirmRemove(true)} style={{ fontSize: 11 }}>
            Remove elevation…
          </button>
        ) : (
          <span style={{ fontSize: 12 }}>
            Remove this map's elevation? (Takes effect when you save.){' '}
            <button className="btn-danger" onClick={() => { removeElevation(); setConfirmRemove(false); }}>Remove</button>{' '}
            <button onClick={() => setConfirmRemove(false)}>Cancel</button>
          </span>
        )}
      </div>
    </div>
    </PanelSection>
    </>
  );
};
