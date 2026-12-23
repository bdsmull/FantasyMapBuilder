import React, { useRef } from 'react';

/** How long a finger rests on a row before its menu opens (ms), and how far it may drift (px). */
const _HOLD_MS = 500;
const _DRIFT_PX = 10;

/**
 * A row's menu for touch screens, which have no right-click: a long press on the row, and a
 * ⋯ button (always shown on touch screens; on hover with a mouse). Both open the same menu as
 * a right-click, at `x`, `y` on the page. Spread `hold` on the row, put `button` in it.
 */
export interface RowMenu {
  hold: Pick<React.HTMLAttributes<HTMLElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onClickCapture'>;
  button: React.ReactNode;
}

export function useRowMenu(open: (x: number, y: number) => void, label: string): RowMenu {
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const opened = useRef(false);
  const stop = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  return {
    hold: {
      onPointerDown: (e) => {
        opened.current = false;
        if (e.pointerType === 'mouse') return; // a mouse has a right button
        const { clientX: x, clientY: y } = e;
        stop();
        press.current = { x, y, timer: setTimeout(() => { press.current = null; opened.current = true; open(x, y); }, _HOLD_MS) };
      },
      onPointerMove: (e) => {
        if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > _DRIFT_PX) stop();
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      // The click that ends a long press doesn't open the row too
      onClickCapture: (e) => {
        if (!opened.current) return;
        opened.current = false;
        e.stopPropagation();
        e.preventDefault();
      },
    },
    button: (
      <button type="button" className="row-menu-btn" aria-label={label} title={label}
        onClick={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          open(Math.max(0, r.right - 180), r.bottom);
        }}>⋯</button>
    ),
  };
}

/** useRowMenu for a row drawn by a function, as in a list: `children` gets the menu. */
export const WithRowMenu: React.FC<{ label: string; open: (x: number, y: number) => void; children: (menu: RowMenu) => React.ReactNode }> = ({ label, open, children }) => (
  <>{children(useRowMenu(open, label))}</>
);
