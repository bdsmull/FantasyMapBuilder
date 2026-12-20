/**
 * Closing a dialog by clicking its backdrop. A click counts only when the press started on the
 * backdrop too: selecting text in a field and letting go outside the dialog must not close it.
 */
import type React from 'react';

/** Where the last press began (one press at a time, so one is enough). */
let _pressedOn: EventTarget | null = null;

/** Props for a `.dialog-backdrop`: `close` runs on a click that began and ended on it. */
export function closeOnBackdrop(close: () => void): Pick<React.HTMLAttributes<HTMLElement>, 'onMouseDown' | 'onClick'> {
  return {
    onMouseDown: (e) => { _pressedOn = e.target; },
    onClick: (e) => {
      const started = _pressedOn;
      _pressedOn = null;
      if (e.target === e.currentTarget && started === e.currentTarget) close();
    },
  };
}
