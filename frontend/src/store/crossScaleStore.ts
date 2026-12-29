/**
 * Maps related to the open one (ancestors and descendants), placed in its pixels, for
 * showing what they draw on it (#6, #82: acrossMaps.ts). Filled by useCrossScaleMaps.
 */

import { create } from 'zustand';
import type { RelatedMap, Rect } from '../utils/crossScale';

export interface CrossScaleStore {
  /** "<world set>/<map>" the data belongs to, or null. */
  key: string | null;
  related: RelatedMap[];
  /** The open map's area in its own pixels. */
  openRect: Rect | null;
  setRelated: (key: string | null, related: RelatedMap[], openRect: Rect | null) => void;
}

export const useCrossScaleStore = create<CrossScaleStore>((set) => ({
  key: null,
  related: [],
  openRect: null,
  setRelated: (key, related, openRect) => set({ key, related, openRect }),
}));
