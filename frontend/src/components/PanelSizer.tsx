import React, { useLayoutEffect, useRef, useState } from 'react';
import { PANEL_SIZES, applyPanelSize, clampPanelSize, storePanelSize, storedPanelSize } from '../utils/panelSizes';
import type { PanelId } from '../utils/panelSizes';

/** Which way each panel grows: the pointer's axis, and the direction along it. */
const _GROWS: Record<PanelId, { axis: 'x' | 'y'; sign: 1 | -1 }> = {
  left: { axis: 'x', sign: 1 },
  right: { axis: 'x', sign: -1 },
  tools: { axis: 'y', sign: -1 },
};
const _KEY_STEP = 10;

/**
 * The edge of a side panel: drag it to resize the panel, double-click it for the usual size.
 * With the keyboard: the arrow keys. App.css places it over the edge, wider than it looks,
 * for a finger.
 */
export const PanelSizer: React.FC<{ id: PanelId; label: string }> = ({ id, label }) => {
  const [size, setSize] = useState<number | null>(() => storedPanelSize(id));
  const drag = useRef<{ from: number; size: number } | null>(null);
  const { axis, sign } = _GROWS[id];
  const windowSize = () => (axis === 'x' ? window.innerWidth : window.innerHeight);
  const shown = clampPanelSize(id, size ?? PANEL_SIZES[id].initial(windowSize()), windowSize());
  /** The panel's size on screen now, which a change starts from. */
  const measured = () => {
    const box = document.querySelector(id === 'left' ? '.left-panel' : '.right-panel')?.getBoundingClientRect();
    return box ? (axis === 'x' ? box.width : box.height) : shown;
  };

  useLayoutEffect(() => applyPanelSize(id, size), [id, size]);

  const set = (next: number | null) => { setSize(next); storePanelSize(id, next); };
  const at = (e: React.PointerEvent) => (axis === 'x' ? e.clientX : e.clientY);
  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    if (size !== null) storePanelSize(id, size);
  };

  return (
    <div
      className={`panel-sizer panel-sizer--${id}`}
      role="separator"
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-label={label}
      aria-valuenow={shown}
      aria-valuemin={PANEL_SIZES[id].min}
      tabIndex={0}
      title="Drag to resize; double-click for the usual size"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault(); // no text selection
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { from: at(e), size: measured() };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const by = at(e) - drag.current.from;
        if (by !== 0 || size !== null) setSize(clampPanelSize(id, drag.current.size + sign * by, windowSize()));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => set(null)}
      onKeyDown={(e) => {
        const [less, more] = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
        if (e.key !== less && e.key !== more) return;
        e.preventDefault();
        e.stopPropagation();
        set(clampPanelSize(id, measured() + sign * (e.key === more ? _KEY_STEP : -_KEY_STEP), windowSize()));
      }}
    />
  );
};
