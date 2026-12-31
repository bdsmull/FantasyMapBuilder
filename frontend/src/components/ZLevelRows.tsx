import React, { useEffect, useState } from 'react';
import { parseZ, zLevelName } from '../utils/zLevel';

interface Props {
  z: number;
  /** The level's optional name ('' for none). */
  label: string;
  onZ: (z: number) => void;
  onLabel: (label: string) => void;
  disabled?: boolean;
}

/**
 * Dialog rows for where a map sits among others on the same spot: its Z level, typed or
 * stepped with − and + (tablet number pads have no minus sign), and its label.
 */
export const ZLevelRows: React.FC<Props> = ({ z, label, onZ, onLabel, disabled }) => {
  const [text, setText] = useState(String(z));
  useEffect(() => { setText((t) => (parseZ(t) === z ? t : String(z))); }, [z]);
  return (
    <>
      <div className="dialog-row" title="Maps on the same spot at different heights: 0 is the ground, −1, −2 … are below it, and 1, 2 … above it">
        <label>Z level</label>
        <button type="button" className="btn-secondary" aria-label="Z level down" disabled={disabled} onClick={() => onZ(z - 1)}>−</button>
        <input
          type="text" value={text} aria-label="Z level" disabled={disabled}
          style={{ width: 48, textAlign: 'center', borderColor: parseZ(text) === null ? '#c44' : undefined }}
          onChange={(e) => {
            setText(e.target.value);
            const v = parseZ(e.target.value);
            if (v !== null) onZ(v);
          }}
          onBlur={() => setText(String(z))}
        />
        <button type="button" className="btn-secondary" aria-label="Z level up" disabled={disabled} onClick={() => onZ(z + 1)}>+</button>
        <span style={{ color: '#888', fontSize: 12 }}>{zLevelName(z)}</span>
      </div>
      <div className="dialog-row">
        <label>Z label</label>
        <input type="text" value={label} aria-label="Z label" disabled={disabled}
          placeholder={z < 0 ? 'Cellar (optional)' : '(optional)'} onChange={(e) => onLabel(e.target.value)} />
      </div>
    </>
  );
};
