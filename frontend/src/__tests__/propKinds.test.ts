import { describe, it, expect, beforeEach } from 'vitest';
import { BUILTIN_LOCATION_KINDS, kindsMissing, newKindId, sameKinds, withKindsAdded } from '../data/locationKinds';
import type { LocationKind } from '../data/locationKinds';
import { useWorldSetStore } from '../store/worldSetStore';
import type { WorldSet } from '../types/worldSet';

const kind = (id: string, category?: string): LocationKind => ({ id, name: id, icon: id[0], color: '#ffffff', ...(category ? { category } : {}) });

describe('editing prop kinds', () => {
  it("a new kind's ID comes from its name, unique ignoring case", () => {
    expect(newKindId('Weapon rack', [])).toBe('weapon-rack');
    expect(newKindId('  Bed ', BUILTIN_LOCATION_KINDS)).toBe('bed-2');
    expect(newKindId('Altar', [kind('ALTAR'), kind('altar-2')])).toBe('altar-3');
    expect(newKindId('!!!', [])).toBe('kind');
  });

  it('missing kinds: those of the other list whose IDs this one lacks, in its order', () => {
    const mine = [kind('Door'), kind('altar')];
    const missing = kindsMissing(mine, BUILTIN_LOCATION_KINDS);
    expect(missing.map((k) => k.id)).toEqual(BUILTIN_LOCATION_KINDS.map((k) => k.id).filter((id) => id !== 'door'));
    expect(kindsMissing(BUILTIN_LOCATION_KINDS, BUILTIN_LOCATION_KINDS)).toEqual([]);
  });

  it('added kinds go after the last of their category, else at the end', () => {
    const list = [kind('door', 'Openings'), kind('bed', 'Furniture'), kind('altar')];
    const out = withKindsAdded(list, [kind('window', 'openings'), kind('npc', 'Characters'), kind('chair', 'Furniture')]);
    expect(out.map((k) => k.id)).toEqual(['door', 'window', 'bed', 'chair', 'altar', 'npc']);
  });

  it('adding the missing built-ins to an edited list keeps the edits and the order', () => {
    const edited = BUILTIN_LOCATION_KINDS.filter((k) => k.id !== 'window' && k.id !== 'npc').map((k) => (k.id === 'bed' ? { ...k, name: 'Cot' } : k));
    const out = withKindsAdded(edited, kindsMissing(edited, BUILTIN_LOCATION_KINDS));
    expect(out.map((k) => k.id)).toEqual(BUILTIN_LOCATION_KINDS.map((k) => k.id));
    expect(out.find((k) => k.id === 'bed')!.name).toBe('Cot');
  });

  it('the same list (blank category, no properties, colour case aside) is the same; a change or new order is not', () => {
    const copy = BUILTIN_LOCATION_KINDS.map((k) => ({ ...k, color: k.color.toUpperCase(), properties: [] }));
    expect(sameKinds(copy, BUILTIN_LOCATION_KINDS)).toBe(true);
    expect(sameKinds([kind('a'), kind('b')], [kind('b'), kind('a')])).toBe(false);
    expect(sameKinds([{ ...kind('a'), footprintM: { w: 1, l: 2 } }], [kind('a')])).toBe(false);
  });
});

describe("the world set's kinds", () => {
  const ws = (): WorldSet => ({ name: 'W', version: '1.0', nodes: [] } as unknown as WorldSet);
  beforeEach(() => useWorldSetStore.setState({ activeWorldSet: ws(), activeWorldSetName: 'W' }));

  it('are set, and removed again with null (back to the built-ins)', () => {
    useWorldSetStore.getState().setLocationKinds([kind('altar')]);
    expect(useWorldSetStore.getState().activeWorldSet!.locationKinds).toEqual([kind('altar')]);
    useWorldSetStore.getState().setLocationKinds(null);
    expect('locationKinds' in useWorldSetStore.getState().activeWorldSet!).toBe(false);
  });
});
