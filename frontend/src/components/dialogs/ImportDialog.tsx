import React, { useEffect, useState } from 'react';
import {
  listWorldSets, listMaps, listFloorPlans, inspectMapset, planImport, runImport,
} from '../../api/client';
import type { ImportKind, ImportSource, ImportPlan, TilesetChoice } from '../../api/client';
import { describeClash, describeFloorPlans, defaultChoices, kindsToAdd, suggestedName } from '../../utils/importPlan';
import { resolveLocationKinds, withKindsAdded } from '../../data/locationKinds';
import { useWorldSetStore } from '../../store/worldSetStore';
import { closeOnBackdrop } from '../../utils/backdrop';

interface Props {
  /** What to import: a map (the default), or a floor plan with its levels. */
  kind?: ImportKind;
  /** World set to import into: the open one. */
  target: string;
  onClose: () => void;
  /** Called with the name it was imported under (a map arrives unplaced). */
  onImported: (name: string) => void;
}

const _CHOICE_LABELS: Record<TilesetChoice, string> = {
  merge: 'Merge',
  keep_both: 'Keep both',
  use_target: "Use this world set's",
};

const _TEXT: Record<ImportKind, { title: string; label: string; what: string; arrives: string }> = {
  map: { title: 'Import Map', label: 'Map', what: 'map', arrives: 'The map arrives unplaced; use "Add map node" to place it.' },
  floorplan: { title: 'Import Floor Plan', label: 'Floor plan', what: 'floor plan', arrives: 'The floor plan joins the library, with all its levels.' },
};

/**
 * Import one map, or a floor plan with its levels, and the tilesets it uses, from another
 * world set or a .mapset. Step 1 picks the source and name; step 2 reviews name and tileset clashes.
 */
export const ImportDialog: React.FC<Props> = ({ kind = 'map', target, onClose, onImported }) => {
  const text = _TEXT[kind];
  const [worldSets, setWorldSets] = useState<string[]>([]);
  const [source, setSource] = useState<ImportSource | null>(null);
  const [sourceLabel, setSourceLabel] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [newName, setNewName] = useState('');
  const [choices, setChoices] = useState<Record<string, TilesetChoice>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    listWorldSets()
      .then((names) => setWorldSets(names.filter((n) => n !== target)))
      .catch((e) => setError(String(e)));
  }, [target]);

  const run = async (action: () => Promise<void>) => {
    setLoading(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  // The only one there is (an exported floor plan's file has one) is picked already
  const offer = (found: string[]) => { setNames(found); setName(found.length === 1 ? found[0] : ''); };

  const chooseWorldSet = (worldSet: string) => {
    setPlan(null);
    offer([]);
    if (!worldSet) { setSource(null); return; }
    run(async () => {
      offer(kind === 'map' ? await listMaps(worldSet) : (await listFloorPlans(worldSet)).map((p) => p.name));
      setSource({ worldSet });
      setSourceLabel(worldSet);
    });
  };

  const chooseMapset = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPlan(null);
    offer([]);
    run(async () => {
      const staged = await inspectMapset(file);
      offer(kind === 'map' ? staged.maps : staged.floorPlans);
      setSource({ staging: staged.staging });
      setSourceLabel(`${file.name} (${staged.worldSet})`);
    });
  };

  const checkImport = () => {
    if (!source || !name) return;
    run(async () => {
      const result = await planImport(target, kind, source, name);
      setPlan(result);
      setNewName(suggestedName(result, 'worldSet' in source ? source.worldSet : 'imported'));
      setChoices(defaultChoices(result));
    });
  };

  const doImport = () => {
    if (!source || !plan) return;
    run(async () => {
      const result = await runImport(target, kind, source, plan.name, newName.trim(), choices);
      onImported(result.imported);
      if (kinds.length > 0) {
        try {
          const store = useWorldSetStore.getState();
          store.setLocationKinds(withKindsAdded(resolveLocationKinds(store.activeWorldSet?.locationKinds), kinds));
          await store.saveWorldSet();
        } catch (e) {
          setPlan(null); // it is imported: don't offer to do it again
          throw new Error(`Imported "${result.imported}", but saving its prop kinds failed: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      onClose();
    });
  };

  const worldSetKinds = useWorldSetStore((s) => s.activeWorldSet?.locationKinds);
  const kinds = plan ? kindsToAdd(plan, resolveLocationKinds(worldSetKinds)) : [];
  const buildings = plan ? describeFloorPlans(plan) : '';
  const sourceWorldSet = source && 'worldSet' in source ? source.worldSet : '';

  return (
    <div className="dialog-backdrop" {...closeOnBackdrop(onClose)}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-title">{text.title} into {target}</div>

        <div className="dialog-row">
          <label>From</label>
          <select value={sourceWorldSet} onChange={(e) => chooseWorldSet(e.target.value)} disabled={loading}>
            <option value="">{source && !sourceWorldSet ? sourceLabel : 'Choose a world set…'}</option>
            {worldSets.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <label className="btn-secondary" style={{ marginLeft: 8, cursor: 'pointer' }}>
            .mapset file…
            <input type="file" accept=".mapset,.zip" onChange={chooseMapset} disabled={loading} style={{ display: 'none' }} />
          </label>
        </div>

        {source && (
          <div className="dialog-row">
            <label>{text.label}</label>
            <select value={name} onChange={(e) => { setName(e.target.value); setPlan(null); }} disabled={loading}>
              <option value="">{names.length ? `Choose a ${text.what}…` : `No ${text.what}s`}</option>
              {names.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <button className="btn-secondary" onClick={checkImport} disabled={!name || loading} style={{ marginLeft: 8 }}>
              Check
            </button>
          </div>
        )}

        {plan && (
          <>
            <div className="dialog-row">
              <label>Import as</label>
              <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} disabled={loading} />
            </div>
            {plan.exists && newName.trim() === plan.name && (
              <div className="dialog-warn"><p>A {text.what} named "{plan.name}" already exists here. Choose another name.</p></div>
            )}
            {plan.unitsPinned && (
              <p style={{ color: '#aaa', fontSize: 12, margin: '4px 0' }}>
                The {text.what} will keep {plan.unitsPinned} units so it stays the same size here.
              </p>
            )}

            {kinds.length > 0 && (
              <p style={{ color: '#aaa', fontSize: 12, margin: '4px 0' }}>
                Prop kinds that will be added here: {kinds.map((k) => `${k.icon} ${k.name}`).join(', ')}.
              </p>
            )}
            {buildings && <p style={{ color: '#aaa', fontSize: 12, margin: '4px 0' }}>{buildings}</p>}

            <div className="dialog-section-label" style={{ marginTop: 8 }}>Tilesets</div>
            <ul className="map-list">
              {plan.tilesets.map((t) => (
                <li key={t.name} className="map-list-item" style={{ display: 'block' }}>
                  <div>
                    <strong>{t.name}</strong>{' — '}
                    {t.status === 'new' && 'will be added'}
                    {t.status === 'identical' && 'already here; will be shared'}
                    {t.status === 'conflict' && 'differs from the one here'}
                  </div>
                  {t.status === 'conflict' && t.summary && (
                    <>
                      <div style={{ color: '#aaa', fontSize: 12, margin: '4px 0' }}>{describeClash(t.summary)}</div>
                      <div>
                        {(Object.keys(_CHOICE_LABELS) as TilesetChoice[]).map((c) => (
                          <label
                            key={c}
                            style={{ marginRight: 12 }}
                            title={c === 'merge' && !t.canMerge ? 'Only color-only tilesets with the same tile size can be merged' : undefined}
                          >
                            <input
                              type="radio"
                              name={`choice-${t.name}`}
                              checked={choices[t.name] === c}
                              disabled={loading || (c === 'merge' && !t.canMerge)}
                              onChange={() => setChoices((prev) => ({ ...prev, [t.name]: c }))}
                            />{' '}
                            {_CHOICE_LABELS[c]}
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </li>
              ))}
              {plan.tilesets.length === 0 && <li className="map-list-item">None</li>}
            </ul>
            <p style={{ color: '#888', fontSize: 12 }}>
              Merge adds the imported tiles to this world set's tileset without changing how existing maps look.{' '}
              {text.arrives}
            </p>
          </>
        )}

        {error && <div className="dialog-error">{error}</div>}

        <div className="dialog-buttons">
          <button onClick={onClose} disabled={loading}>Cancel</button>
          <button
            className="btn-primary"
            onClick={doImport}
            disabled={!plan || !newName.trim() || loading || (plan.exists && newName.trim() === plan.name)}
          >
            {loading ? 'Working…' : 'Import'}
          </button>
        </div>
      </div>
    </div>
  );
};
