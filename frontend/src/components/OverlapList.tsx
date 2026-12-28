import React from 'react';
import { useViewStore } from '../store/viewStore';
import type { GhostArea } from '../utils/crossScaleAreas';
import { relation } from './LineControls';

const _note: React.CSSProperties = { color: '#888', marginBottom: 4 };
/** Maps with more than this start folded. */
const _FOLD_OVER = 40;

interface Props<G extends GhostArea> {
  /** "shape" or "region". */
  noun: string;
  /** Those listed: what's drawn, and what covers the whole map. */
  ghosts: G[];
  /** How many more the Show panel hides. */
  hidden: number;
  swatch: (ghost: G) => React.ReactNode;
  label: (ghost: G) => string;
  selected?: string | null;
  /** What a click does besides centring the map. */
  onPick?: (ghost: G) => void;
  /** More about them (maps on other levels have regions, but no place on this map). */
  children?: React.ReactNode;
}

/** The regions or shapes of the maps above and below that overlap the open map (#82), by map, the nearest first. */
export function OverlapList<G extends GhostArea>({ noun, ghosts, hidden, swatch, label, selected, onPick, children }: Props<G>): React.ReactElement {
  const byMap = new Map<string, G[]>();
  const sorted = [...ghosts].sort((a, b) => Math.abs(a.source.depth) - Math.abs(b.source.depth) || a.source.depth - b.source.depth);
  for (const g of sorted) {
    const list = byMap.get(g.source.name);
    if (list) list.push(g); else byMap.set(g.source.name, [g]);
  }
  const nouns = (n: number) => `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;
  return (
    <div className="overlap-list" style={{ borderTop: '1px solid #333', paddingTop: 4, marginBottom: 6 }}>
      <div style={{ color: '#aaa', marginBottom: 2 }} title={`Every ${noun} of the maps above and below that reaches this map`}>
        {noun[0].toUpperCase() + noun.slice(1)}s overlapping this map
      </div>
      {!ghosts.length && !hidden && !children && <div style={_note}>None from the maps above and below.</div>}
      {[...byMap].map(([name, list]) => (
        <details key={name} open={list.length <= _FOLD_OVER || list.some((g) => g.key === selected)}>
          <summary style={{ cursor: 'pointer', color: '#bbb' }} title={`This map's ${relation(list[0].source.depth)}`}>
            {name} <span style={{ color: '#777' }}>({list.length})</span>
          </summary>
          {list.map((g) => (
            <button key={g.key} className="layer-item"
              style={{
                display: 'flex', alignItems: 'center', width: '100%', border: 'none', color: 'inherit', textAlign: 'left',
                cursor: 'pointer', padding: '2px 4px', background: g.key === selected ? '#3a3a20' : 'transparent',
              }}
              title={g.covers ? `This whole map is in it, so it has no outline here` : `Centre the map on the part of this ${noun} that's here`}
              onClick={() => { onPick?.(g); if (!g.covers) useViewStore.getState().requestCentre(g.copies[0].label); }}>
              {swatch(g)}
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontStyle: 'italic' }}>{label(g)}</span>
              {g.covers && <span style={{ color: '#888', fontSize: 11 }}>whole map</span>}
            </button>
          ))}
        </details>
      ))}
      {children}
      {hidden > 0 && <div style={_note}>{nouns(hidden)} hidden in the Show panel.</div>}
    </div>
  );
}
