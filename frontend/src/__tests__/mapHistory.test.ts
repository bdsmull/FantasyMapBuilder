import { beforeEach, describe, expect, it } from 'vitest';
import {
  finish, goBy, isCurrent, mapClosed, mapOpened, neighbours, popped, renameMaps, shownMirrored, reopen, setOpener, useMapHistory, _useForTests,
} from '../utils/mapHistory';
import type { BrowserHistory, HistoryEntry } from '../utils/mapHistory';

/** A browser's history: its entries' states and where it is; `go` moves and pops, as a browser does. */
class FakeBrowser implements BrowserHistory {
  states: unknown[] = [null];
  at = 0;
  get state() { return this.states[this.at]; }
  pushState(data: unknown) { this.states = [...this.states.slice(0, this.at + 1), data]; this.at++; }
  replaceState(data: unknown) { this.states[this.at] = data; }
  go(delta: number) { this.at += delta; popped(this.state); }
}

const e = (map: string, worldSet = 'W'): HistoryEntry => ({ worldSet, map });
const maps = () => useMapHistory.getState().entries.map((x) => x.map);
const state = () => useMapHistory.getState();
const near = () => { const n = neighbours(state()); return [n.back?.map ?? null, n.forward?.map ?? null]; };

describe('map history', () => {
  let browser: FakeBrowser, storage: Map<string, string>;
  /** Moves asked of the opener, not yet finished: the editor loading those maps. */
  let loading: { entry: HistoryEntry; token: number }[];
  /** The map the editor has open. */
  let open: string | null;
  const store = () => ({ getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v); } });
  /** A load finishing: the map opens, if the move is still wanted (as openMapIn checks). */
  const load = (map: string) => {
    const i = loading.findIndex((x) => x.entry.map === map);
    const { entry, token } = loading.splice(i, 1)[0];
    if (isCurrent(token)) { open = entry.map; mapOpened(entry); } else finish(token, 'kept');
  };
  const openNew = (map: string) => { open = map; mapOpened(e(map)); }; // from the hierarchy, say
  beforeEach(() => {
    browser = new FakeBrowser();
    storage = new Map();
    loading = [];
    open = null;
    _useForTests(browser, store());
    setOpener((entry, token) => loading.push({ entry, token }));
  });

  it('each map opened is an entry, on top of the browser page', () => {
    ['dungeon', 'dungeon', 'House@1', 'Bridge@0'].forEach(openNew);
    expect(maps()).toEqual(['dungeon', 'House@1', 'Bridge@0']);
    expect(browser.states).toHaveLength(3); // the first replaced the page's own entry
    expect(near()).toEqual(['House@1', null]);
  });

  it('back and forward go one map at a time; opening another drops the ones ahead', () => {
    ['dungeon', 'House@1', 'Bridge@0'].forEach(openNew);
    goBy(-1);
    load('House@1');
    expect([open, state().shown, near()]).toEqual(['House@1', 1, ['dungeon', 'Bridge@0']]);
    goBy(1);
    load('Bridge@0');
    goBy(-1);
    load('House@1');
    openNew('room');
    expect(maps()).toEqual(['dungeon', 'House@1', 'room']);
    expect(browser.states).toHaveLength(3);
    expect(near()).toEqual(['House@1', null]);
  });

  it('a floor plan switched to mirrored, or back, is reopened the way it was left', () => {
    ['town', 'House@0'].forEach(openNew);
    shownMirrored(true);
    openNew('dungeon');
    goBy(-1);
    expect(loading[0].entry).toEqual({ ...e('House@0'), mirrored: true });
    load('House@0');
    shownMirrored(false);
    expect(state().entries.map((x) => !!x.mirrored)).toEqual([false, false, false]);
  });

  it('a second Back before the first map has loaded goes on, and only its map opens, in either order', () => {
    for (const order of [['b', 'a'], ['a', 'b']]) {
      browser = new FakeBrowser();
      _useForTests(browser, store());
      setOpener((entry, token) => loading.push({ entry, token }));
      loading = [];
      ['a', 'b', 'c'].forEach(openNew);
      goBy(-1);
      goBy(-1);
      expect(state().index).toBe(0);
      order.forEach(load);
      expect([open, maps(), state().shown, browser.at]).toEqual(['a', ['a', 'b', 'c'], 0, 0]);
      expect(near()).toEqual([null, 'b']);
    }
  });

  it('opening a map another way while a Back is loading wins, and the Back is dropped', () => {
    ['a', 'b', 'c'].forEach(openNew);
    goBy(-1);
    openNew('d');
    load('b'); // arrives late: not opened
    expect([open, maps(), state().index]).toEqual(['d', ['a', 'b', 'd'], 2]);
  });

  it("a move that doesn't open its map (kept editing, or it failed) puts the browser back", () => {
    ['a', 'b'].forEach(openNew);
    goBy(-1);
    finish(loading[0].token, 'kept');
    expect([browser.at, state().index, state().shown, loading.length]).toEqual([1, 1, 1, 1]);
    goBy(-1); // and the next try asks again
    expect(loading.map((x) => x.entry.map)).toEqual(['a', 'a']);
  });

  it('going back where the open map is, while its question is up, drops the move', () => {
    let dropped = 0;
    setOpener((entry, token) => loading.push({ entry, token }), () => dropped++);
    ['a', 'b', 'c'].forEach(openNew);
    goBy(-1); // "Unsaved changes?"…
    browser.go(1); // …and the browser's Forward meanwhile
    expect([dropped, state().index, isCurrent(loading[0].token)]).toEqual([1, 2, false]);
    expect(near()).toEqual(['b', null]);
  });

  it('an entry for the map already open just moves there: nothing is read again', () => {
    ['a', 'b', 'a'].forEach(openNew); // a again, from the hierarchy
    browser.go(-2);
    expect([loading.length, state().index, state().shown, near()]).toEqual([0, 0, 0, [null, 'b']]);
    renameMaps('W', (m) => (m === 'b' ? null : undefined));
    goBy(1); // over b, gone, to the other entry for a
    expect([loading.length, state().shown]).toEqual([0, 2]);
  });

  it('a map that no longer exists is passed over, and marked so the buttons skip it', () => {
    ['a', 'b', 'c'].forEach(openNew);
    goBy(-1);
    finish(loading[0].token, 'missing'); // b was deleted
    expect(loading.map((x) => x.entry.map)).toEqual(['b', 'a']);
    load('a');
    expect([open, near()]).toEqual(['a', [null, 'c']]);
  });

  it('follows maps that are renamed, without taking the open one for another map', () => {
    ['dungeon', 'House@0', 'House@1'].forEach(openNew);
    renameMaps('W', (m) => (m.startsWith('House@') ? m.replace('House', 'Manor') : undefined));
    openNew('Manor@1'); // the open level, renamed
    expect(maps()).toEqual(['dungeon', 'Manor@0', 'Manor@1']);
    renameMaps('W', (m) => (m === 'Manor@0' ? null : undefined)); // deleted
    expect(near()).toEqual(['dungeon', null]);
    renameMaps('Other', () => null);
    expect(maps()).toHaveLength(3);
  });

  it('with no map open, Back reopens the last one', () => {
    ['a', 'b'].forEach(openNew);
    open = null;
    mapClosed();
    expect(near()).toEqual(['b', null]);
    goBy(-1);
    load('b');
    expect([open, browser.at, near()]).toEqual(['b', 1, ['a', null]]);
  });

  it('after a reload: the same list, and the map that was open, unless it was closed', () => {
    ['a', 'b', 'c'].forEach((m) => { open = m; mapOpened(e(m, m === 'c' ? 'Other' : 'W')); });
    browser.go(-1);
    load('b');
    _useForTests(browser, store()); // reloaded, on b
    setOpener((entry, token) => loading.push({ entry, token }));
    expect([maps(), state().index, state().entries[2]]).toEqual([['a', 'b', 'c'], 1, e('c', 'Other')]);
    reopen();
    load('b');
    expect([open, state().shown]).toEqual(['b', 1]);
    mapClosed();
    _useForTests(browser, store());
    reopen();
    expect(loading).toHaveLength(0);
    _useForTests(new FakeBrowser(), store()); // a new tab
    expect(maps()).toEqual([]);
  });
});
