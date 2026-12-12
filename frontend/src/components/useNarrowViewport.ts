import { useEffect, useState } from 'react';

/** The width at and below which the left panel becomes a slide-in (matches App.css). */
export const NARROW_VIEWPORT_QUERY = '(max-width: 1024px)';

function _matches(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia(NARROW_VIEWPORT_QUERY).matches;
}

/** True while the window is narrow (an iPad in portrait): the left panel slides in from ☰. */
export function useNarrowViewport(): boolean {
  const [narrow, setNarrow] = useState<boolean>(_matches);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(NARROW_VIEWPORT_QUERY);
    const onChange = () => setNarrow(query.matches);
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return narrow;
}
