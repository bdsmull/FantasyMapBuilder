import { beforeEach, describe, expect, it } from 'vitest';
import { finish, goBy, mapOpened, neighbours, popped, setOpener, useMapHistory, _useForTests } from '../utils/mapHistory';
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
const where = () => { const s = useMapHistory.getState(); return { maps: s.entries.map((x) => x.map), at: s.index }; };

describe('map history', () => {
  let browser: FakeBrowser, storage: Map<string, string>, asked: HistoryEntry[];
  const store = () => ({ getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v); } });
  beforeEach(() => {
    browser = new FakeBrowser();
    storage = new Map();
    asked = [];
    _useForTests(browser, store());
    setOpener((entry) => asked.push(entry));
  });
  /** The opener opens what it's asked for, as the editor does. */
  const opening = () => setOpener((entry) => { asked.push(entry); mapOpened(entry); finish(true); });

  it('each map opened is an entry, on top of the browser page', () => {
    mapOpened(e('dungeon'));
    mapOpened(e('dungeon')); // the same one again: no entry
    mapOpened(e('House@1'));
    mapOpened(e('Bridge@0'));
    expect(where()).toEqual({ maps: ['dungeon', 'House@1', 'Bridge@0'], at: 2 });
    expect(browser.states).toHaveLength(3); // the first replaced the page's own entry
    expect(neighbours(useMapHistory.getState())).toEqual({ back: e('House@1'), forward: null });
  });

  it('back and forward open the maps one at a time; opening another drops the ones ahead', () => {
    opening();
    ['dungeon', 'House@1', 'Bridge@0'].forEach((m) => mapOpened(e(m)));
    goBy(-1);
    expect(asked.map((x) => x.map)).toEqual(['House@1']); // not all the way back to the dungeon
    expect(where().at).toBe(1);
    goBy(-1);
    goBy(-1); // nothing before the first
    expect(where().at).toBe(0);
    goBy(1);
    expect(where()).toEqual({ maps: ['dungeon', 'House@1', 'Bridge@0'], at: 1 });
    mapOpened(e('room')); // from the hierarchy, say
    expect(where()).toEqual({ maps: ['dungeon', 'House@1', 'room'], at: 2 });
    expect(browser.states).toHaveLength(3);
    goBy(1); // nothing ahead now
    expect(where().at).toBe(2);
  });

  it("the browser's own Back, several entries at once, works the same", () => {
    opening();
    ['a', 'b', 'c'].forEach((m) => mapOpened(e(m)));
    browser.at = 0;
    popped(browser.state);
    expect(where().at).toBe(0);
    expect(asked.map((x) => x.map)).toEqual(['a']);
  });

  it("a move that doesn't open its map (kept editing, or it failed) puts the browser back", () => {
    ['a', 'b'].forEach((m) => mapOpened(e(m)));
    goBy(-1);
    expect(asked).toEqual([e('a')]);
    finish(false);
    expect(browser.at).toBe(1);
    expect(where().at).toBe(1);
    expect(asked).toHaveLength(1); // going back to "b" opened nothing
    goBy(-1); // and the next try asks again
    expect(asked).toHaveLength(2);
  });

  it('remembers its entries across a reload of the page', () => {
    ['a', 'b', 'c'].forEach((m) => mapOpened(e(m, m === 'c' ? 'Other' : 'W')));
    browser.at = 1;
    _useForTests(browser, store()); // reloaded, on the second entry
    expect(where()).toEqual({ maps: ['a', 'b', 'c'], at: 1 });
    expect(useMapHistory.getState().entries[2]).toEqual(e('c', 'Other'));
    _useForTests(new FakeBrowser(), store()); // a new tab
    expect(where()).toEqual({ maps: [], at: -1 });
  });
});
