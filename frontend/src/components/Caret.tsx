import React from 'react';

/**
 * The arrow on anything in a panel that folds: right when closed, down when open. Drawn, not a
 * text character (▸ ▾), so it's the same size in every font and clear on a small screen.
 */
export const Caret: React.FC<{ open: boolean }> = ({ open }) => (
  <svg className="caret" viewBox="0 0 12 12" aria-hidden="true">
    <path d={open ? 'M0.5 3 H11.5 L6 10 Z' : 'M3 0.5 V11.5 L10 6 Z'} />
  </svg>
);
