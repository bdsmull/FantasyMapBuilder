import React, { useRef, useState } from 'react';
import { GROWS } from './SpotHeightControls';

let _visits = 0;
const _NEW = '\u0000new';

/**
 * A value picked from a list, or a new one typed: a menu of `options` (and None, when `none`
 * is given), plus `newLabel` ("New type…"), which turns the menu into a text box for the new
 * value. Typing applies as you type (one undo step: `merge`); Enter or leaving the box ends
 * it; Esc goes back to the value before. A value not in `options` is listed too, so the menu
 * always shows it.
 *
 * Used where a field's values repeat across objects: shape types, location groups, kind
 * categories. (A <datalist> filters its suggestions by what's typed, so a field that already
 * holds a value offered only that value.)
 */
export const ChoiceField: React.FC<{
  value: string;
  options: string[];
  onChange: (value: string, merge?: string) => void;
  label: string;
  /** The menu entry for no value (''), e.g. "None"; leave out when a value is required. */
  none?: string;
  newLabel?: string;
  width?: number;
  title?: string;
}> = ({ value, options, onChange, label, none, newLabel = 'New…', width = 140, title }) => {
  const [typing, setTyping] = useState<string | null>(null);
  const before = useRef(value);
  const visit = useRef('');

  if (typing !== null) {
    const end = (keep: boolean) => {
      if (!keep || !typing.trim()) { if (value !== before.current) onChange(before.current, visit.current); }
      setTyping(null);
    };
    return (
      <input type="text" autoFocus value={typing} aria-label={label} title={title} placeholder={newLabel.replace(/…$/, '')} style={{ width, ...GROWS }}
        onChange={(e) => {
          setTyping(e.target.value);
          const v = e.target.value.trim();
          if (v && v !== value) onChange(v, visit.current);
        }}
        onBlur={() => end(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') end(true);
          if (e.key === 'Escape') { e.stopPropagation(); end(false); }
        }} />
    );
  }

  const listed = value && !options.includes(value) ? [...options, value] : options;
  return (
    <select value={value} aria-label={label} title={title} style={{ width: width + 6, ...GROWS }}
      onChange={(e) => {
        if (e.target.value !== _NEW) { onChange(e.target.value); return; }
        before.current = value;
        visit.current = `choice-${++_visits}`;
        setTyping('');
      }}>
      {(none !== undefined || value === '') && <option value="">{none ?? ''}</option>}
      {listed.map((o) => <option key={o} value={o}>{o}</option>)}
      <option value={_NEW}>{newLabel}</option>
    </select>
  );
};
