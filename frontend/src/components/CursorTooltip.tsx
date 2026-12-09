import React, { useLayoutEffect, useRef, useState } from 'react';
import { placeTooltip } from '../utils/tooltipPlacement';
import type { TooltipPlacement } from '../utils/tooltipPlacement';

interface Props {
  /** Cursor position (clientX / clientY). */
  x: number;
  y: number;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * A tooltip beside the cursor that stays on screen: it measures itself and flips to the
 * left of the cursor near the right edge, and above it near the bottom (tooltipPlacement.ts).
 */
export const CursorTooltip: React.FC<Props> = ({ x, y, className, style, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<TooltipPlacement | null>(null);

  // Measure before paint, so it never shows in the wrong place first
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const next = placeTooltip(x, y, width, height, window.innerWidth, window.innerHeight);
    setPlacement((prev) => (prev && prev.left === next.left && prev.top === next.top ? prev : next));
  }, [x, y, children]);

  return (
    <div
      ref={ref}
      className={className}
      style={{
        ...style,
        position: 'fixed',
        pointerEvents: 'none',
        left: placement?.left ?? x,
        top: placement?.top ?? y,
        visibility: placement ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>
  );
};
