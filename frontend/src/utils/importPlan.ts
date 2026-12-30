/**
 * Pure helpers for the Import dialog: describing a tileset clash and
 * choosing sensible defaults.
 */

import type { ImportPlan, TilesetChoice, TilesetImportPlan } from '../api/client';
import { kindFor, kindsMissing, resolveLocationKinds } from '../data/locationKinds';
import type { LocationKind } from '../data/locationKinds';

/** One-line description of how two same-named tilesets differ. */
export function describeClash(summary: NonNullable<TilesetImportPlan['summary']>): string {
  const parts = [`${summary.sameTiles} same`];
  if (summary.differingTiles.length > 0) {
    const examples = summary.differingTiles
      .slice(0, 3)
      .map((d) => `#${d.id}: "${d.target}" here vs "${d.imported}" imported`)
      .join('; ');
    const more = summary.differingTiles.length > 3 ? `; +${summary.differingTiles.length - 3} more` : '';
    parts.push(`${summary.differingTiles.length} different (${examples}${more})`);
  }
  if (summary.onlyImported.length > 0) parts.push(`${summary.onlyImported.length} only in the imported one`);
  return `This world set's version has ${summary.targetTiles} tiles, the imported one ${summary.importedTiles}: ${parts.join(', ')}.`;
}

/** Default choice per conflicting tileset: merge where possible, otherwise keep both. */
export function defaultChoices(plan: ImportPlan): Record<string, TilesetChoice> {
  const choices: Record<string, TilesetChoice> = {};
  for (const t of plan.tilesets) {
    if (t.status === 'conflict') choices[t.name] = t.canMerge ? 'merge' : 'keep_both';
  }
  return choices;
}

/** Name to import it under: its own, unless it's taken. */
export function suggestedName(plan: ImportPlan, sourceLabel: string): string {
  return plan.exists ? `${plan.name} (${sourceLabel})` : plan.name;
}

/** The prop kinds an import uses that the world set (whose kinds are `here`) lacks, as its old world set has them. */
export function kindsToAdd(plan: ImportPlan, here: LocationKind[]): LocationKind[] {
  const used = (plan.pointTypes ?? []).map((t) => kindFor(t, resolveLocationKinds(plan.sourceKinds ?? undefined)));
  return kindsMissing(here, [...new Set(used)].filter((k) => k !== null));
}

const _list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** What becomes of an imported map's buildings: its copies go by their floor plan's name. '' when it has none. */
export function describeFloorPlans(plan: ImportPlan): string {
  const names = (here: boolean) => (plan.floorPlans ?? []).filter((p) => p.here === here).map((p) => `"${p.name}"`);
  const [here, missing] = [names(true), names(false)];
  return [
    here.length ? `Its buildings use this world set's floor plan${here.length === 1 ? '' : 's'} ${_list(here)}.` : '',
    missing.length ? `Import the floor plan${missing.length === 1 ? '' : 's'} ${_list(missing)} too, under the same name${missing.length === 1 ? '' : 's'}: until then, those buildings only show their outlines.` : '',
  ].filter(Boolean).join(' ');
}
