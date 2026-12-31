import React, { useEffect, useRef, useState } from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import type { UnitSystem } from '../data/mapScales';
import { formatHeight, parseHeightToCm } from '../utils/heightGrid';
import { readSpots, DEFAULT_REACH_CELLS, MIN_REACH_CELLS } from '../utils/spotHeights';

export const parseReach = (text: string): number | null => {
  const v = Number(text.replace(/,/g, '').trim());
  return text.trim() !== '' && Number.isFinite(v) && v >= MIN_REACH_CELLS ? v : null;
};

let _visits = 0;

/** A field for text, in a row: it takes up a wider panel's room (short fields, for numbers, don't). */
export const GROWS: React.CSSProperties = { flexGrow: 1, minWidth: 0, maxWidth: 360 };

/**
 * A text field holding a value, applied as you type: no Enter needed, and nothing waits
 * to be applied when you select something else. Text that doesn't parse (a half-typed
 * number) is shown in red and not applied. The field shows the value again when it
 * changes from elsewhere (undo, another selection).
 *
 * - `commit="change"`: settings. Each valid edit calls `onChange(value)`.
 * - `commit="live"`: editing an object. `onChange(value, merge)` also gets a key that's new
 *   each time the field is focused; passed on to the store, a visit to the field is one undo
 *   step however much you type. Give the field a `key` per object, so it starts afresh on
 *   each one.
 */
export function ValueField<T>({ value, format, parse, onChange, commit, title, width = 70, label, placeholder }: {
  value: T; format: (v: T) => string; parse: (text: string) => T | null;
  onChange: (v: T, merge?: string) => void; commit: 'change' | 'live' | 'done'; title: string; width?: number;
  /** Accessible name, when there's no label around the field. */
  label?: string;
  /** Shown grayed while it's blank: what blank means. */
  placeholder?: string;
}) {
  const [text, setText] = useState(format(value));
  const visit = useRef(`field-${++_visits}`);
  // Show the value when it changes from elsewhere, but not over text that means it already
  // (a trailing space in a name, "1.25" for a value shown as "1.3")
  useEffect(() => {
    const p = parse(text);
    if (p === null || format(p) !== format(value)) setText(format(value));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const parsed = parse(text);
  return (
    <input
      type="text" value={text} title={title} aria-label={label} placeholder={placeholder}
      style={{ width, ...(width >= 100 ? GROWS : {}), borderColor: parsed === null ? '#c44' : undefined }}
      onFocus={() => { visit.current = `field-${++_visits}`; }}
      onChange={(e) => {
        setText(e.target.value);
        const v = parse(e.target.value);
        if (commit === 'done' || v === null || format(v) === format(value)) return;
        if (commit === 'live') onChange(v, visit.current);
        else onChange(v);
      }}
      onKeyDown={(e) => { if (commit === 'done' && e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={() => { if (commit === 'done' && parsed !== null && format(parsed) !== format(value)) onChange(parsed); }}
    />
  );
}

/**
 * Spot mode of the Height tool: settings for new spot heights, and editing of the
 * selected one (each edit is one undo step).
 */
export const SpotHeightControls: React.FC<{ units: UnitSystem }> = ({ units }) => {
  const { mapData, heightBrush, setHeightBrush, updateSpotHeight, deleteSpotHeight } = useMapStore();
  const selectedId = useViewStore((s) => s.selectedSpotId);
  const setSelected = useViewStore((s) => s.setSelectedSpotId);
  const unit = units === 'imperial' ? 'ft' : 'm';
  const spots = mapData ? readSpots(mapData) : [];
  const selected = spots.find((s) => s.id === selectedId) ?? null;
  const heightText = (cm: number) => formatHeight(cm, units).replace(/ (m|ft)$/, '').replace(/,/g, '');
  const parseHeight = (t: string) => parseHeightToCm(t, units);

  return (
    <div className="spot-controls">
      <div style={{ color: '#888', marginBottom: 4 }}>
        Click the map to add a spot height; click a spot to edit it. Right-click picks the height under the pointer.
      </div>
      <label style={{ display: 'block', marginBottom: 4 }}>
        New spots: height ({unit}){' '}
        <ValueField value={heightBrush.targetCm} format={heightText} parse={parseHeight} commit="change"
          title="Height for new spots" onChange={(v) => setHeightBrush({ targetCm: v })} />
      </label>
      <label style={{ display: 'block', marginBottom: 6 }}>
        reach (cells){' '}
        <ValueField value={heightBrush.spotReachCells ?? DEFAULT_REACH_CELLS} format={String} parse={parseReach} commit="change" width={50}
          title="How far new spots pull the surface when fitting, in cells" onChange={(c) => setHeightBrush({ spotReachCells: c })} />
      </label>

      {selected ? (
        <div style={{ borderTop: '1px solid #333', paddingTop: 4 }}>
          <div style={{ color: '#aaa', marginBottom: 4 }}>Selected spot</div>
          <label style={{ display: 'block', marginBottom: 4 }}>
            Name{' '}
            <ValueField key={selected.id} value={selected.name} format={(s) => s} parse={(t) => t.trim()} commit="live" width={110}
              title="Optional name, e.g. a summit or a ford" onChange={(n, merge) => updateSpotHeight(selected.id, { name: n }, merge)} />
          </label>
          <label style={{ display: 'block', marginBottom: 4 }}>
            Height ({unit}){' '}
            <ValueField key={selected.id} value={selected.cm} format={heightText} parse={parseHeight} commit="live"
              title="This spot's height" onChange={(v, merge) => updateSpotHeight(selected.id, { cm: v }, merge)} />
          </label>
          <label style={{ display: 'block', marginBottom: 4 }}>
            Reach (cells){' '}
            <ValueField key={selected.id} value={selected.reachCells} format={String} parse={parseReach} commit="live" width={50}
              title="How far this spot pulls the surface" onChange={(c, merge) => updateSpotHeight(selected.id, { reachCells: c }, merge)} />
          </label>
          <button className="btn-danger" style={{ fontSize: 11 }} onClick={() => { deleteSpotHeight(selected.id); setSelected(null); }}>
            Delete spot
          </button>
        </div>
      ) : (
        <div style={{ color: '#888' }}>{spots.length} spot height{spots.length === 1 ? '' : 's'} on this map.</div>
      )}
      <div style={{ color: '#888', marginTop: 4 }}>
        Spots change nothing until you use "Fit to spots &amp; contours" above.
      </div>
    </div>
  );
};
