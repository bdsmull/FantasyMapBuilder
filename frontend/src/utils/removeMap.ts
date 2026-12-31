/** Taking a map out of the world set (#116): asks first when maps below it would go too. */
import { useWorldSetStore } from '../store/worldSetStore';
import { mapsBelow } from './worldSetUtils';

/** Names listed in the question; more are counted. */
const _LISTED = 15;

/** What to ask before removing a map with `below` under it. */
export function removeQuestion(mapName: string, below: string[]): string {
  const one = below.length === 1, more = below.length - _LISTED;
  return `Remove "${mapName}" from the world set, with the ${one ? 'map' : `${below.length} maps`} below it?\n\n`
    + below.slice(0, _LISTED).map((n) => `  • ${n}\n`).join('') + (more > 0 ? `  … and ${more} more\n` : '')
    + `\nThe map files are kept, but where each map was placed is lost. This can't be undone.\n\n`
    + `To keep ${one ? 'the map' : 'maps'} below it, cancel and give ${one ? 'it' : 'them'} another parent first.`;
}

/**
 * Take a map out of the active world set, with every map below it, and save. Asks first if there
 * are any. False when it's cancelled or can't be saved; the world set is then as it was.
 */
export async function removeFromWorldSet(mapName: string): Promise<boolean> {
  const { activeWorldSetName, activeWorldSet, removeNode, saveWorldSet } = useWorldSetStore.getState();
  if (!activeWorldSet) return false;
  const below = mapsBelow(activeWorldSet.nodes, mapName);
  if (below.length && !window.confirm(removeQuestion(mapName, below))) return false;
  removeNode(mapName);
  try {
    await saveWorldSet();
    return true;
  } catch (e) {
    useWorldSetStore.setState((s) => (s.activeWorldSet && s.activeWorldSetName === activeWorldSetName
      ? { activeWorldSet: { ...s.activeWorldSet, nodes: activeWorldSet.nodes } } : s));
    window.alert(`Couldn't remove "${mapName}": ${e instanceof Error ? e.message : e}`);
    return false;
  }
}
