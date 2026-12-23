/**
 * Back and forward between the maps opened in this browser tab, like pages in a browser.
 *
 * Each map opened adds an entry to the browser's own history (history.pushState), so the
 * browser's Back and Forward move between maps too: its buttons, Alt+← / Alt+→, a mouse's side
 * buttons and a tablet's edge swipe. The status bar's ‹ › go the same way (history.go). The
 * list follows the browser at once (`index`); the map of the entry it moved to opens after, so
 * a second Back before the first map has loaded goes on from there, and the first load is
 * dropped (`isCurrent`). The list is kept in sessionStorage, beside the browser's entries, so
 * it survives a reload.
 *
 * The page feeds it: `mapOpened` / `mapClosed` whenever a map opens or closes by any route,
 * `popped` on each `popstate`, `renameMaps` when maps are renamed. Opening a map, and asking
 * about unsaved changes first, is left to the opener (`setOpener`), which reports with `finish`.
 */
import { create } from 'zustand';

/** A map: its world set and name, and whether it's a floor plan level that was shown mirrored (#108). */
export interface HistoryEntry { worldSet: string; map: string; mirrored?: boolean }

/** An entry in the list; `gone` when its map couldn't be found, so moves pass over it. */
interface Entry extends HistoryEntry { gone?: boolean }

/** The browser's history, as used here (window.history; a stand-in in tests). */
export interface BrowserHistory {
  readonly state: unknown;
  pushState(data: unknown, unused: string): void;
  replaceState(data: unknown, unused: string): void;
  go(delta: number): void;
}

export interface MapHistoryState {
  entries: Entry[];
  /** The browser's entry; -1 before any. */
  index: number;
  /** The entry of the open map; null when no map is open. */
  shown: number | null;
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
/** Whether a map was open when the list was last kept (so a reload reopens it). */
let _wasOpen = false;

/** After a reload, the list that goes with the browser's entries, else none. No map is open yet. */
function _restored(): MapHistoryState {
  const at = _ourIndex(_browser?.state);
  _wasOpen = false;
  try {
    const kept = JSON.parse(_storage?.getItem(_STORE_KEY) ?? 'null') as { entries: Entry[]; open: boolean } | null;
    if (at !== null && kept && Array.isArray(kept.entries) && at < kept.entries.length) {
      _wasOpen = kept.open;
      return { entries: kept.entries, index: at, shown: null };
    }
  } catch { /* none kept */ }
  return { entries: [], index: -1, shown: null };
}

export const useMapHistory = create<MapHistoryState>(() => _restored());

function _set(change: Partial<MapHistoryState>): void {
  useMapHistory.setState(change);
  const { entries, shown } = useMapHistory.getState();
  try { _storage?.setItem(_STORE_KEY, JSON.stringify({ entries, open: shown !== null })); } catch { /* not kept */ }
}

/** Opens `entry`'s map, or asks first, for move `token`; then calls `finish(token, …)`. */
export type Opener = (entry: HistoryEntry, token: number) => void;
let _open: Opener | null = null;
/** Called when a move is given up before its map opened (to close its Unsaved Changes question). */
let _dropped: (() => void) | null = null;
/** The entry whose map is being opened, and its move's number. */
let _target: number | null = null;
let _token = 0;
/** The entry the browser is being sent back to after a move that didn't happen: its popstate is ignored. */
let _undoing: number | null = null;

export function setOpener(open: Opener | null, dropped: (() => void) | null = null): void {
  _open = open;
  _dropped = dropped;
}

/** Whether move `token` is still wanted: no later move, or map opened another way, since. */
export const isCurrent = (token: number): boolean => token === _token && _target !== null;

function _drop(): void {
  if (_target === null) return;
  _target = null;
  _token++;
  _dropped?.();
}

function _start(to: number): void {
  _drop();
  _target = to;
  _open?.(useMapHistory.getState().entries[to], ++_token);
}

/** A map was opened, by any route: a new entry, unless it's the one a move asked for. */
export function mapOpened(entry: HistoryEntry): void {
  const { entries, index } = useMapHistory.getState();
  if (_target !== null && _same(entries[_target], entry)) {
    const shown = _target;
    _target = null;
    _set({ shown, entries: entries.map((e, i) => (i === shown ? { ...entry } : e)) });
    return;
  }
  _drop(); // opened another way: a move still loading is no longer wanted
  if (_same(entries[index], entry)) { _set({ shown: index }); return; }
  const next = [...entries.slice(0, index + 1), entry];
  if (index < 0 && _ourIndex(_browser?.state) === null) _browser?.replaceState({ [_STATE]: 0 }, '');
  else _browser?.pushState({ [_STATE]: next.length - 1 }, '');
  _set({ entries: next, index: next.length - 1, shown: next.length - 1 });
}

/** The open map, a floor plan level, is now shown mirrored or not: going back to it, or a reload, shows it so. */
export function shownMirrored(mirrored: boolean): void {
  const { entries, shown } = useMapHistory.getState();
  if (shown !== null) _set({ entries: entries.map((e, i) => (i === shown ? { ...e, mirrored } : e)) });
}

/** The open map was closed. Its entry stays, so Back reopens it. */
export function mapClosed(): void {
  _drop();
  _set({ shown: null });
}

/** The browser moved to another entry (`state` is its state): open that entry's map. */
export function popped(state: unknown): void {
  const to = _ourIndex(state);
  if (to === null || !useMapHistory.getState().entries[to]) return;
  if (_undoing !== null) {
    const undone = to === _undoing;
    _undoing = null;
    if (undone) return;
  }
  const { entries, shown } = useMapHistory.getState();
  if (to === shown || (shown !== null && _same(entries[shown], entries[to]))) {
    // The open map's own entry, or another entry for it: nothing to open (reading it again
    // would lose its unsaved changes)
    _drop();
    _set({ index: to, shown: to });
  } else {
    _set({ index: to });
    _start(to);
  }
}

/** The next entry from `from` in direction `dir` whose map isn't known to be gone; null if none. */
function _next(entries: Entry[], from: number, dir: number): number | null {
  for (let i = from + dir; i >= 0 && i < entries.length; i += dir) if (!entries[i].gone) return i;
  return null;
}

/**
 * The opener is done with move `token` without opening its map: 'kept' when the open map stays
 * (its unsaved changes kept, or loading failed), which sends the browser back to it; 'missing'
 * when the map no longer exists, which marks it and goes on past it the same way.
 */
export function finish(token: number, outcome: 'kept' | 'missing'): void {
  if (!isCurrent(token)) return;
  const { entries, index, shown } = useMapHistory.getState();
  const to = _target!;
  _target = null;
  if (outcome === 'missing') {
    const marked = entries.map((e, i) => (i === to ? { ...e, gone: true } : e));
    _set({ entries: marked });
    const past = _next(marked, to, shown !== null && shown > to ? -1 : 1);
    if (past !== null && past !== shown) { _browser?.go(past - index); return; }
  }
  if (shown !== null && shown !== index) {
    _undoing = shown;
    _set({ index: shown });
    _browser?.go(shown - index);
  }
}

/** Moves back (-1) or forward (1), over maps that are gone. With no map open, Back reopens the last one. */
export function goBy(dir: -1 | 1): void {
  const { entries, index, shown } = useMapHistory.getState();
  if (shown === null && dir < 0 && entries[index] && !entries[index].gone) { _start(index); return; }
  const to = _next(entries, index, dir);
  if (to !== null) _browser?.go(to - index);
}

/** Where ‹ and › go: the maps back and forward from the open one, or with none open, the last one. */
export function neighbours(state: MapHistoryState): { back: HistoryEntry | null; forward: HistoryEntry | null } {
  const { entries, index, shown } = state;
  const back = shown === null && entries[index] && !entries[index].gone ? index : _next(entries, index, -1);
  const forward = _next(entries, index, 1);
  return { back: back === null ? null : entries[back], forward: forward === null ? null : entries[forward] };
}

/**
 * Maps of `worldSet` were renamed (a floor plan or its levels): `rename` gives an entry's new
 * name, null when the map is gone, or undefined when it's unchanged. Call it before the open
 * map takes its new name, so that isn't taken for opening another map.
 */
export function renameMaps(worldSet: string, rename: (map: string) => string | null | undefined): void {
  const { entries } = useMapHistory.getState();
  _set({
    entries: entries.map((e) => {
      const to = e.worldSet === worldSet ? rename(e.map) : undefined;
      return to === undefined ? e : to === null ? { ...e, gone: true } : { ...e, map: to };
    }),
  });
}

/** After a reload: reopens the map that was open, if one was. */
export function reopen(): void {
  const { entries, index, shown } = useMapHistory.getState();
  if (_wasOpen && shown === null && entries[index]) _start(index);
  _wasOpen = false;
}

/** For tests: a stand-in browser history and storage, and the list they hold. */
export function _useForTests(browser: BrowserHistory | null, storage: Pick<Storage, 'getItem' | 'setItem'> | null): void {
  _browser = browser;
  _storage = storage;
  _target = null;
  _undoing = null;
  _open = null;
  _dropped = null;
  useMapHistory.setState(_restored());
}
