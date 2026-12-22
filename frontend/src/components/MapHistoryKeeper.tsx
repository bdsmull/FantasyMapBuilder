import React, { useEffect, useState } from 'react';
import { useMapStore } from '../store/mapStore';
import { finish, mapOpened, popped, setOpener, useMapHistory } from '../utils/mapHistory';
import type { HistoryEntry } from '../utils/mapHistory';
import { openMapIn } from '../utils/navigation';
import { UnsavedChangesDialog } from './dialogs/UnsavedChangesDialog';

/** Opens an entry's map, then tells the history whether it did. */
function _open(entry: HistoryEntry, saveFirst: boolean): void {
  openMapIn(entry.worldSet, entry.map, { saveFirst }).then(() => finish(true), (e) => {
    finish(false);
    window.alert(`Couldn't open "${entry.map}": ${e instanceof Error ? e.message : String(e)}`);
  });
}

/**
 * Keeps the map history (utils/mapHistory.ts): records each map opened, and opens the map of
 * the entry the browser goes back or forward to, asking first about unsaved changes. After a
 * reload it reopens the map the tab had open.
 */
export const MapHistoryKeeper: React.FC = () => {
  const [asking, setAsking] = useState<HistoryEntry | null>(null);

  useEffect(() => {
    const record = (s: { mapName: string; mapWorldSet: string }) => {
      if (s.mapName) mapOpened({ worldSet: s.mapWorldSet, map: s.mapName });
    };
    record(useMapStore.getState());
    // After a reload, the map that was open in this tab
    const { entries, index } = useMapHistory.getState();
    if (!useMapStore.getState().mapData && entries[index]) {
      openMapIn(entries[index].worldSet, entries[index].map, { saveFirst: false }).catch(console.error);
    }
    const unsubscribe = useMapStore.subscribe((s, before) => {
      if (s.mapName !== before.mapName || s.mapWorldSet !== before.mapWorldSet) record(s);
    });
    setOpener((entry) => (useMapStore.getState().isDirty ? setAsking(entry) : _open(entry, false)));
    const onPop = (e: PopStateEvent) => popped(e.state);
    window.addEventListener('popstate', onPop);
    return () => { unsubscribe(); setOpener(null); window.removeEventListener('popstate', onPop); };
  }, []);

  if (!asking) return null;
  const answer = (saveFirst: boolean | null) => {
    setAsking(null);
    if (saveFirst === null) { finish(false); return; }
    _open(asking, saveFirst);
  };
  return <UnsavedChangesDialog onCancel={() => answer(null)} onDiscard={() => answer(false)} onSave={() => answer(true)} />;
};
