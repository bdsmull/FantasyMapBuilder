import React, { useRef } from 'react';
import { MIN_SECTION_PX, moveDivider } from '../utils/sectionHeights';

const _KEY_STEP = 10;

/** The height of the nearest section before or after a divider that isn't collapsed to its header. */
function _heightNextTo(divider: HTMLElement, side: 'previousElementSibling' | 'nextElementSibling'): number {
  let el = divider[side];
  while (el?.classList.contains('left-section--collapsed')) el = el[side];
  return el?.getBoundingClientRect().height ?? 0;
}

/**
 * The divider between two sections of the left panel, the open ones nearest to it: drag it
 * to give one more of the height and the other less, or use the up and down arrow keys.
 */
export const SectionDivider: React.FC<{
  label: string;
  /** The height it sets, for screen readers. */
  value: number;
  /** The sections' heights as it moves. */
  onMove: (above: number, below: number) => void;
  /** Moved: remember the heights. */
  onDone: () => void;
  /** Double-clicked: back to the usual heights. */
  onReset: () => void;
}> = ({ label, value, onMove, onDone, onReset }) => {
  const drag = useRef<{ from: number; above: number; below: number } | null>(null);
  const measured = (el: HTMLElement) => ({
    above: _heightNextTo(el, 'previousElementSibling'),
    below: _heightNextTo(el, 'nextElementSibling'),
  });
  const move = (from: { above: number; below: number }, by: number) => {
    const { above, below } = moveDivider(from.above, from.below, by);
    onMove(above, below);
  };
  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    onDone();
  };

  return (
    <div
      className="panel-resize-handle"
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={MIN_SECTION_PX}
      aria-valuetext={`${value} pixels`}
      tabIndex={0}
      title="Drag to resize; double-click for the usual size"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault(); // no text selection
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { from: e.clientY, ...measured(e.currentTarget) };
      }}
      onPointerMove={(e) => {
        if (drag.current && e.clientY !== drag.current.from) move(drag.current, e.clientY - drag.current.from);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        e.stopPropagation();
        move(measured(e.currentTarget), e.key === 'ArrowDown' ? _KEY_STEP : -_KEY_STEP);
        onDone();
      }}
    />
  );
};
