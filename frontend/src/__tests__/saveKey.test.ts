import { describe, it, expect, vi, afterEach } from 'vitest';
import { saveKeyAction } from '../utils/keyboard';
import { saveOpenMap } from '../utils/saving';
import { useMapStore } from '../store/mapStore';
import type { TmjMap } from '../types/tmj';

const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) =>
  ({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods });

describe('Ctrl+S (#83)', () => {
  it('Ctrl+S and Cmd+S save; with a dialog open they only stop the browser', () => {
    expect(saveKeyAction(key('s', { ctrlKey: true }), false)).toBe('save');
    expect(saveKeyAction(key('S', { ctrlKey: true }), false)).toBe('save'); // with Shift or Caps Lock
    expect(saveKeyAction(key('s', { metaKey: true }), false)).toBe('save');
    expect(saveKeyAction(key('s', { ctrlKey: true }), true)).toBe('swallow');
  });

  it('other keys are not the save key', () => {
    expect(saveKeyAction(key('s'), false)).toBeNull(); // typing an s
    expect(saveKeyAction(key('z', { ctrlKey: true }), false)).toBeNull();
    expect(saveKeyAction(key('s', { ctrlKey: true, altKey: true }), false)).toBeNull();
  });
});

describe('saveOpenMap', () => {
  const map = { width: 1, height: 1, layers: [] } as unknown as TmjMap;
  const initial = useMapStore.getState();
  afterEach(() => { useMapStore.setState(initial, true); vi.unstubAllGlobals(); });

  it('saves the open map', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    useMapStore.setState({ mapData: map, mapName: 'inn', saveMapToServer: save });
    expect(await saveOpenMap()).toBe(true);
    expect(save).toHaveBeenCalledOnce();
  });

  it('a failed save is shown, not only logged', async () => {
    const alert = vi.fn();
    vi.stubGlobal('alert', alert);
    useMapStore.setState({ mapData: map, mapName: 'inn', saveMapToServer: vi.fn().mockRejectedValue(new Error('Server said 500')) });
    expect(await saveOpenMap()).toBe(false);
    expect(alert).toHaveBeenCalledWith('Save failed: Server said 500');
  });

  it('with no map open, nothing is saved', async () => {
    const save = vi.fn();
    useMapStore.setState({ mapData: null, mapName: '', saveMapToServer: save });
    expect(await saveOpenMap()).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });
});
