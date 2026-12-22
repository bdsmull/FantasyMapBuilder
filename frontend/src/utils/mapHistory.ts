/**
 * Back and forward between the maps opened in this browser tab, like pages in a browser.
 *
 * Each map opened adds an entry to the browser's own history (history.pushState), so the
 * browser's Back and Forward move between maps too: its buttons, Alt+← / Alt+→, a mouse's side
 * buttons and a tablet's edge swipe. The status bar's ‹ › go the same way (history.go), and a
 * `popstate` opens the map of the entry the browser moved to. The list is kept in
 * sessionStorage, beside the browser's entries, so it survives a reload.
 *
 * The page's code feeds it: `mapOpened` whenever a map opens (by any route), `popped` on each
 * `popstate`. Opening a map, and asking about unsaved changes first, is left to `open`, set with
 * `setOpener`; it reports back with `finish`.
 */
import { create } from 'zustand';

/** A map: its world set and name. */
export interface HistoryEntry { worldSet: string; map: string }

/** The browser's history, as used here (window.history; a stand-in in tests). */
export interface BrowserHistory {
  readonly state: unknown;
  pushState(data: unknown, unused: string): void;
  replaceState(data: unknown, unused: string): void;
  go(delta: number): void;
}

interface MapHistoryState {
  entries: HistoryEntry[];
  /** The entry of the open map; -1 before any. */
  index: number;
}

/** The key of this app's number in a browser history entry's state. */
const _STATE = 'mapEditorHistory';
const _STORE_KEY = 'mapEditor.history';

const _same = (a: HistoryEntry | undefined, b: HistoryEntry) => !!a && a.worldSet === b.worldSet && a.map === b.map;
const _ourIndex = (state: unknown): number | null => {
  const i = (state as Record<string, unknown> | null)?.[_STATE];
  return typeof i === 'number' ? i : null;
};

let _browser: BrowserHistory | null = typeof window !== 'undefined' ? window.history : null;
let _storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof sessionStorage !== 'undefined' ? sessionStorage : null;

/** After a reload, the list that goes with the browser's entries, else none. */
function _restored(): MapHistoryState {
  const at = _ourIndex(_browser?.state);
  try {
    const entries = JSON.parse(_storage?.getItem(_STORE_KEY) ?? 'null') as HistoryEntry[] | null;
    if (at !== null && Array.isArray(entries) && at < entries.length) return { entries, index: at };
  } catch { /* none kept */ }
  return { entries: [], index: -1 };
}

export const useMapHistory = create<MapHistoryState>(() => _restored());

function _set(next: MapHistoryState): void {
  useMapHistory.setState(next);
  try { _storage?.setItem(_STORE_KEY, JSON.stringify(next.entries)); } catch { /* not kept */ }
}

/** Opens a map, or asks first; then calls `finish`. */
export type Opener = (entry: HistoryEntry) => void;
let _open: Opener | null = null;
/** The entry a move is opening, and the one it left (to go back to if it doesn't open). */
let _moving: { to: number; from: number } | null = null;
/** The entry the browser is being sent back to after a move that didn't happen: its popstate is ignored. */
let _undoing: number | null = null;

export function setOpener(open: Opener | null): void {
  _open = open;
}

/** A map was opened, by any route: a new entry, unless it's the one a move asked for. */
export function mapOpened(entry: HistoryEntry): void {
  const { entries, index } = useMapHistory.getState();
  if (_moving && _same(entries[_moving.to], entry)) {
    _set({ entries, index: _moving.to });
    _moving = null;
    return;
  }
  _moving = null;
  if (_same(entries[index], entry)) return;
  const next = [...entries.slice(0, index + 1), entry];
  if (index < 0 && _ourIndex(_browser?.state) === null) _browser?.replaceState({ [_STATE]: 0 }, '');
  else _browser?.pushState({ [_STATE]: next.length - 1 }, '');
  _set({ entries: next, index: next.length - 1 });
}

/** The browser moved to another entry (`state` is its state): open that entry's map. */
export function popped(state: unknown): void {
  const to = _ourIndex(state);
  if (to === null) return;
  if (_undoing !== null) {
    if (to === _undoing) { _undoing = null; return; }
    _undoing = null;
  }
  const { entries, index } = useMapHistory.getState();
  const entry = entries[to];
  if (!entry || to === index) return;
  if (_same(entries[index], entry)) { _set({ entries, index: to }); return; }
  _moving = { to, from: index };
  _open?.(entry);
}

/**
 * The opener is done: `opened` false when it didn't open the map (unsaved changes kept, or it
 * failed), which sends the browser back to the entry it came from.
 */
export function finish(opened: boolean): void {
  if (opened || !_moving) return;
  const { to, from } = _moving;
  _moving = null;
  _undoing = from;
  _browser?.go(from - to);
}

/** Moves `delta` entries (-1: back, 1: forward), when there's one there. */
export function goBy(delta: number): void {
  const { entries, index } = useMapHistory.getState();
  if (index + delta >= 0 && index + delta < entries.length) _browser?.go(delta);
}

/** The entries back and forward from the open map, nearest first. */
export function neighbours(state: MapHistoryState): { back: HistoryEntry | null; forward: HistoryEntry | null } {
  return { back: state.entries[state.index - 1] ?? null, forward: state.entries[state.index + 1] ?? null };
}

/** For tests: a stand-in browser history and storage, and a fresh list. */
export function _useForTests(browser: BrowserHistory | null, storage: Pick<Storage, 'getItem' | 'setItem'> | null): void {
  _browser = browser;
  _storage = storage;
  _moving = null;
  _undoing = null;
  useMapHistory.setState(_restored());
}
