import React, { useEffect, useState } from 'react';
import { useWorldSetStore } from '../store/worldSetStore';
import { useMapStore } from '../store/mapStore';
import { floorPlanDownloadUrl } from '../api/client';
import { addLevel, deleteFloorPlan, deleteLevel } from '../utils/floorPlanLibrary';
import { levelMapName, levelTitle, parseLevelMapName } from '../utils/floorPlans';
import { describeUses, planUses } from '../utils/planCopies';
import { useViewStore } from '../store/viewStore';
import { Caret } from './Caret';
import { WithRowMenu } from './RowMenu';
import { FloorPlanDialog } from './dialogs/FloorPlanDialog';
import { ImportDialog } from './dialogs/ImportDialog';

const _OPEN_KEY = 'floorPlansOpen';

type Menu = { plan: string; z: number | null; x: number; y: number } | null;

/**
 * The floor plan library (#86), under the world set's map tree: each plan with its levels,
 * top floor first. Click a level to open it; right-click for more. Plans are outside the
 * tree: they're placed on maps as copies.
 */
export const FloorPlansSection: React.FC<{ onOpen: (mapName: string) => void }> = ({ onOpen }) => {
  const plans = useWorldSetStore((s) => s.floorPlans);
  const openName = useMapStore((s) => s.mapName);
  const openMap = useMapStore((s) => s.mapData);
  const openSet = useMapStore((s) => s.mapWorldSet);
  const activeSet = useWorldSetStore((s) => s.activeWorldSetName);
  const savedUses = useWorldSetStore((s) => s.floorPlanUses);
  const onMap = openMap && openName && openSet === activeSet && !parseLevelMapName(openName) ? { name: openName, map: openMap } : undefined;
  const usesOf = (plan: string) => planUses(savedUses, plan, onMap);
  const openLevel = parseLevelMapName(openName);
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(_OPEN_KEY) !== '0'; } catch { return true; }
  });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<Menu>(null);
  const [dialog, setDialog] = useState<{ plan?: string } | null>(null);
  const [importing, setImporting] = useState(false);

  // The plan being edited shows its levels
  useEffect(() => {
    if (openLevel) setExpanded((prev) => (prev.has(openLevel.plan) ? prev : new Set([...prev, openLevel.plan])));
  }, [openLevel?.plan]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const t = setTimeout(() => document.addEventListener('mousedown', close), 0);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', close); };
  }, [menu]);

  const toggleOpen = () => {
    setOpen(!open);
    try { localStorage.setItem(_OPEN_KEY, open ? '0' : '1'); } catch { /* not remembered */ }
  };
  const toggle = (plan: string) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(plan)) next.delete(plan); else next.add(plan);
    return next;
  });
  const run = (action: () => Promise<unknown>) => {
    setMenu(null);
    action().catch((e) => window.alert(e instanceof Error ? e.message : String(e)));
  };
  // Next to a level, or (from the plan's menu) above its top or below its bottom
  const addAndOpen = (plan: string, side: 'above' | 'below', nextTo?: number) => run(async () => {
    const zs = plans.find((p) => p.name === plan)?.levels.map((l) => l.z) ?? [0];
    const name = await addLevel(plan, nextTo ?? (side === 'above' ? Math.max(...zs) : Math.min(...zs)), side);
    setExpanded((prev) => new Set([...prev, plan]));
    onOpen(name);
  });
  const removePlan = (plan: string) => {
    const levels = plans.find((p) => p.name === plan)?.levels.length ?? 0;
    const { total, maps } = usesOf(plan);
    const used = total ? ` It's ${describeUses(total)}, on ${Object.keys(maps).join(', ')}: those copies keep their outlines, but nothing opens from them.` : '';
    if (!window.confirm(`Delete the floor plan "${plan}" and its ${levels} level${levels === 1 ? '' : 's'}?${used} This can't be undone.`)) { setMenu(null); return; }
    run(() => deleteFloorPlan(plan));
  };
  const exportPlan = (plan: string) => {
    setMenu(null);
    if (!activeSet) return;
    const unsaved = openLevel?.plan === plan && openSet === activeSet && useMapStore.getState().isDirty;
    if (unsaved && !window.confirm(`"${plan}" has unsaved changes. Export it as it was last saved?`)) return;
    const a = document.createElement('a');
    a.href = floorPlanDownloadUrl(activeSet, plan);
    a.download = `${plan}.mapset`;
    a.click();
  };
  const place = (plan: string) => {
    setMenu(null);
    useMapStore.getState().setTool('shapes');
    const view = useViewStore.getState();
    view.selectShape(null);
    view.setPlacingPlan(plan);
    view.setShapeMode('floorplan');
  };
  const removeLevel = (plan: string, z: number) => {
    const beyond = plans.find((p) => p.name === plan)?.levels.some((l) => (z > 0 ? l.z > z : l.z < z));
    const note = beyond ? ` The levels ${z > 0 ? 'above it move down' : 'below it move up'} one.` : '';
    if (!window.confirm(`Delete ${levelTitle({ z })} of "${plan}"?${note} This can't be undone.`)) { setMenu(null); return; }
    run(() => deleteLevel(plan, z));
  };

  return (
    <div className="floorplans-section">
      <div className="hierarchy-header floorplans-header">
        <button type="button" className="panel-section-toggle hierarchy-section-toggle" aria-expanded={open} onClick={toggleOpen}
          title={open ? 'Hide the floor plans' : 'Show the floor plans'}>
          <Caret open={open} /> Floor plans
          {plans.length > 0 && <span className="floorplans-count">{plans.length}</span>}
        </button>
        <div className="floorplans-buttons">
        <button type="button" className="btn-secondary btn-small" title="Import a floor plan from another world set or a .mapset file"
          disabled={!activeSet} onClick={() => setImporting(true)}>Import…</button>
        <button type="button" className="btn-secondary btn-small" title="New floor plan: a building to place on maps as copies"
          onClick={() => setDialog({})}>+ New</button>
        </div>
      </div>
      {open && (plans.length === 0 ? (
        <div className="panel-empty">No floor plans yet. A floor plan is a building of one or more levels, placed on maps as copies.</div>
      ) : (
        <ul className="hierarchy-tree" aria-label="Floor plans">
          {plans.map((plan) => {
            const isExpanded = expanded.has(plan.name);
            const uses = usesOf(plan.name);
            return (
              <WithRowMenu key={plan.name} label={`More for ${plan.name}`} open={(x, y) => setMenu({ plan: plan.name, z: null, x, y })}>
                {(planMenu) => <>
                <li {...planMenu.hold} className={`hierarchy-node${openLevel?.plan === plan.name && !isExpanded ? ' active' : ''}`}
                  style={{ paddingLeft: 12 }} onClick={() => toggle(plan.name)}
                  onContextMenu={(e) => { e.preventDefault(); setMenu({ plan: plan.name, z: null, x: e.clientX, y: e.clientY }); }}
                  title="Click to show its levels; right-click for more">
                  <span className="hierarchy-toggle" aria-hidden><Caret open={isExpanded} /></span>
                  <span className="layer-name">⌂ {plan.name}</span>
                  {plan.type && <span className="floorplans-type">{plan.type}</span>}
                  {uses.total > 0 && (
                    <span className="floorplans-type" title={`${describeUses(uses.total)[0].toUpperCase()}${describeUses(uses.total).slice(1)}: ${Object.entries(uses.maps).map(([m, n]) => `${m} (${n})`).join(', ')}`}>×{uses.total}</span>
                  )}
                  {planMenu.button}
                </li>
                {isExpanded && [...plan.levels].reverse().map((level) => {
                  const name = levelMapName(plan.name, level.z);
                  return (
                    <WithRowMenu key={name} label={`More for ${levelTitle(level)}`} open={(x, y) => setMenu({ plan: plan.name, z: level.z, x, y })}>
                    {(levelMenu) => <li {...levelMenu.hold} className={`hierarchy-node${openName === name ? ' active' : ''}`}
                      style={{ paddingLeft: 'calc(12px + 16px)' }} onClick={() => onOpen(name)}
                      onContextMenu={(e) => { e.preventDefault(); setMenu({ plan: plan.name, z: level.z, x: e.clientX, y: e.clientY }); }}>
                      <span className="hierarchy-toggle" style={{ visibility: 'hidden' }} aria-hidden />
                      <span className="layer-name">{levelTitle(level)}</span>
                      {levelMenu.button}
                    </li>}
                    </WithRowMenu>
                  );
                })}
                </>}
              </WithRowMenu>
            );
          })}
        </ul>
      ))}

      {menu && (
        <ul className="hierarchy-ctx-menu" role="menu" style={{ top: menu.y, left: menu.x }}
          onMouseDown={(e) => e.stopPropagation()}>
          {menu.z === null ? (
            <>
              <li role="menuitem" onClick={() => { setMenu(null); onOpen(levelMapName(menu.plan, 0)); }}>Open level 0</li>
              {onMap && <li role="menuitem" onClick={() => place(menu.plan)}>Place on this map</li>}
              <li role="menuitem" onClick={() => addAndOpen(menu.plan, 'above')}>Add level on top</li>
              <li role="menuitem" onClick={() => addAndOpen(menu.plan, 'below')}>Add level at the bottom</li>
              <li role="menuitem" onClick={() => { setMenu(null); setDialog({ plan: menu.plan }); }}>Edit…</li>
              <li role="menuitem" title="Save it, with the tilesets it uses, as a .mapset file" onClick={() => exportPlan(menu.plan)}>Export…</li>
              <li role="menuitem" className="danger" onClick={() => removePlan(menu.plan)}>Delete floor plan</li>
            </>
          ) : (
            <>
              <li role="menuitem" onClick={() => { setMenu(null); onOpen(levelMapName(menu.plan, menu.z!)); }}>Open</li>
              <li role="menuitem" onClick={() => addAndOpen(menu.plan, 'above', menu.z!)}>Add level above</li>
              <li role="menuitem" onClick={() => addAndOpen(menu.plan, 'below', menu.z!)}>Add level below</li>
              <li role="menuitem" onClick={() => { setMenu(null); setDialog({ plan: menu.plan }); }}>Edit labels…</li>
              {menu.z !== 0 && <li role="menuitem" className="danger" onClick={() => removeLevel(menu.plan, menu.z!)}>Delete level</li>}
            </>
          )}
        </ul>
      )}
      {importing && activeSet && (
        <ImportDialog kind="floorplan" target={activeSet} onClose={() => setImporting(false)}
          onImported={(name) => run(async () => {
            await useWorldSetStore.getState().loadFloorPlans();
            setExpanded((prev) => new Set([...prev, name]));
          })} />
      )}
      {dialog && <FloorPlanDialog plan={dialog.plan} onClose={() => setDialog(null)} />}
    </div>
  );
};
