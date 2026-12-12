/** View → Toolbar / Left Panel / Status Bar: on by default and remembered in this browser. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function fakeStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    clear: () => items.clear(),
    getItem: (k: string) => items.get(k) ?? null,
    key: (i: number) => [...items.keys()][i] ?? null,
    removeItem: (k: string) => { items.delete(k); },
    setItem: (k: string, v: string) => { items.set(k, String(v)); },
  };
}

async function freshStore() {
  vi.resetModules();
  return (await import('../store/viewStore')).useViewStore;
}

describe('view toggles', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', fakeStorage()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('shows the toolbar, left panel and status bar by default', async () => {
    const s = (await freshStore()).getState();
    expect([s.showToolbar, s.showLeftPanel, s.showStatusBar]).toEqual([true, true, true]);
  });

  it('remembers each one separately', async () => {
    const store = await freshStore();
    store.getState().setShowToolbar(false);
    store.getState().setShowStatusBar(false);
    expect(store.getState().showToolbar).toBe(false);
    const again = (await freshStore()).getState();
    expect([again.showToolbar, again.showLeftPanel, again.showStatusBar]).toEqual([false, true, false]);
    again.setShowToolbar(true);
    again.setShowLeftPanel(false);
    const third = (await freshStore()).getState();
    expect([third.showToolbar, third.showLeftPanel, third.showStatusBar]).toEqual([true, false, false]);
  });

  it('still works when storage is unavailable', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    });
    const store = await freshStore();
    expect(store.getState().showStatusBar).toBe(true);
    store.getState().setShowStatusBar(false);
    expect(store.getState().showStatusBar).toBe(false);
  });
});
