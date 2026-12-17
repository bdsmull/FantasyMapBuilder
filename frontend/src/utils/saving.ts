/**
 * Saving the open map from the keyboard or the menu (#83).
 */
import { useMapStore } from '../store/mapStore';

/**
 * Saves the open map. A field whose edit applies on Enter or on leaving it (a layer's name, a
 * road's width…) applies it first; focus then goes back to it. A failed save says so in a
 * message, not only in the console. Returns whether the map was saved.
 */
export async function saveOpenMap(): Promise<boolean> {
  const focused = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
  const field = focused && focused !== document.body ? focused : null;
  field?.blur();
  await Promise.resolve();
  const { mapData, mapName, saveMapToServer } = useMapStore.getState();
  if (!mapData || !mapName) return false;
  try {
    await saveMapToServer();
    return true;
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (typeof alert === 'function') alert(`Save failed: ${why}`);
    else console.error('Save failed:', why);
    return false;
  } finally {
    if (field?.isConnected) field.focus();
  }
}
