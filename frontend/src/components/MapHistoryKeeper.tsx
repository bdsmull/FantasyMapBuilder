import React, { useEffect, useState } from 'react';
import { useMapStore } from '../store/mapStore';
import { useViewStore } from '../store/viewStore';
import { finish, isCurrent, mapClosed, mapOpened, popped, reopen, setOpener } from '../utils/mapHistory';
import type { HistoryEntry } from '../utils/mapHistory';
import { openMapIn } from '../utils/navigation';
import { UnsavedChangesDialog } from './dialogs/UnsavedChangesDialog';

/** Opens an entry's map for history move `token`, then tells the history if it didn't. */
function _open(entry: HistoryEntry, token: number, saveFirst: boolean): void {
  openMapIn(entry.worldSet, entry.map, { saveFirst, mirrored: !!entry.mirrored, stillWanted: () => isCurrent(token) }).then(
    (opened) => { if (!opened) finish(token, 'kept'); },
    (e) => {
      const message = e instanceof Error ? e.message : String(e);
      if (message.startsWith('HTTP 404')) { finish(token, 'missing'); return; }
      finish(token, 'kept');
      window.alert(`Couldn't open "${entry.map}": ${message}`);
    },
  );
}

/**
 * Keeps the map history (utils/mapHistory.ts): records each map opened or closed, and opens
 * the map of the entry the browser goes back or forward to, asking first about unsaved
 * changes. After a reload it reopens the map the tab had open.
 */
export const MapHistoryKeeper: React.FC = () => {
  const [asking, setAsking] = useState<{ entry: HistoryEntry; token: number } | null>(null);

  useEffect(() => {
    const record = (s: { mapName: string; mapWorldSet: string }) => {
      if (s.mapName) mapOpened({ worldSet: s.mapWorldSet, map: s.mapName, ...(useViewStore.getState().planMirrored ? { mirrored: true } : {}) });
      else mapClosed();
    };
    const unsubscribe = useMapStore.subscribe((s, before) => {
      if (s.mapName !== before.mapName || s.mapWorldSet !== before.mapWorldSet) record(s);
    });
    setOpener(
      (entry, token) => (useMapStore.getState().isDirty ? setAsking({ entry, token }) : _open(entry, token, false)),
      () => setAsking(null),
    );
    const onPop = (e: PopStateEvent) => popped(e.state);
    window.addEventListener('popstate', onPop);
    if (useMapStore.getState().mapName) record(useMapStore.getState());
    else reopen();
    return () => { unsubscribe(); setOpener(null); window.removeEventListener('popstate', onPop); };
  }, []);

  if (!asking) return null;
  const answer = (saveFirst: boolean | null) => {
    setAsking(null);
    if (saveFirst === null) finish(asking.token, 'kept');
    else _open(asking.entry, asking.token, saveFirst);
  };
  return <UnsavedChangesDialog onCancel={() => answer(null)} onDiscard={() => answer(false)} onSave={() => answer(true)} />;
};
