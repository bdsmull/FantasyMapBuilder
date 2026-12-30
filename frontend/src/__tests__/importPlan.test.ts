import { describe, it, expect } from 'vitest';
import { describeClash, describeFloorPlans, defaultChoices, kindsToAdd, suggestedName } from '../utils/importPlan';
import type { ImportPlan } from '../api/client';
import { BUILTIN_LOCATION_KINDS } from '../data/locationKinds';
import type { LocationKind } from '../data/locationKinds';

const plan = (overrides: Partial<ImportPlan> = {}): ImportPlan => ({
  name: 'nauram-town', exists: false, unitsPinned: null,
  tilesets: [
    { name: 'Default Tile', status: 'identical' },
    { name: 'Nauram Town', status: 'conflict', canMerge: true },
    { name: 'Art', status: 'conflict', canMerge: false },
    { name: 'New', status: 'new' },
  ],
  ...overrides,
});

describe('defaultChoices', () => {
  it('merges where possible, otherwise keeps both; only for conflicts', () => {
    expect(defaultChoices(plan())).toEqual({ 'Nauram Town': 'merge', Art: 'keep_both' });
  });
});

describe('suggestedName', () => {
  it("keeps the map's name when it's free", () => {
    expect(suggestedName(plan(), 'Brakka')).toBe('nauram-town');
  });
  it('adds the source when the name is taken', () => {
    expect(suggestedName(plan({ exists: true }), 'Brakka')).toBe('nauram-town (Brakka)');
  });
});

describe('describeClash', () => {
  it('summarizes same, different and extra tiles', () => {
    expect(describeClash({
      targetTiles: 2, importedTiles: 3, sameTiles: 1,
      differingTiles: [{ id: 1, target: 'Sea', imported: 'Lava' }],
      onlyImported: [2],
    })).toBe(
      "This world set's version has 2 tiles, the imported one 3: 1 same, " +
      '1 different (#1: "Sea" here vs "Lava" imported), 1 only in the imported one.',
    );
  });

  it('lists at most three differing tiles', () => {
    const differing = [0, 1, 2, 3, 4].map((id) => ({ id, target: `T${id}`, imported: `I${id}` }));
    const text = describeClash({ targetTiles: 5, importedTiles: 5, sameTiles: 0, differingTiles: differing, onlyImported: [] });
    expect(text).toContain('#2: "T2" here vs "I2" imported; +2 more');
    expect(text).not.toContain('#3');
  });
});

describe('kindsToAdd', () => {
  const kind = (id: string): LocationKind => ({ id, name: id, icon: '?', color: '#fff' });
  it('adds the kinds in use that are missing here, and no others', () => {
    const own = plan({ pointTypes: ['Rack', 'Shrine', 'chest', 'npc?'], sourceKinds: [kind('shrine'), kind('rack'), kind('unused')] });
    expect(kindsToAdd(own, [kind('chest'), kind('RACK')]).map((k) => k.id)).toEqual(['shrine']);
    expect(kindsToAdd(plan(), BUILTIN_LOCATION_KINDS)).toEqual([]);
  });
  it('knows the built-in kinds of a world set without its own', () => {
    const builtin = plan({ pointTypes: ['chest'], sourceKinds: null });
    expect(kindsToAdd(builtin, BUILTIN_LOCATION_KINDS)).toEqual([]);
    expect(kindsToAdd(builtin, [kind('shrine')]).map((k) => k.id)).toEqual(['chest']);
  });
});

describe('describeFloorPlans', () => {
  it('says which floor plans a map of buildings still needs', () => {
    expect(describeFloorPlans(plan())).toBe('');
    expect(describeFloorPlans(plan({ floorPlans: [{ name: 'House', here: true }] })))
      .toBe('Its buildings use this world set\'s floor plan "House".');
    expect(describeFloorPlans(plan({ floorPlans: ['Inn', 'Shop', 'Mill'].map((name) => ({ name, here: false })) })))
      .toBe('Import the floor plans "Inn", "Shop" and "Mill" too, under the same names: until then, those buildings only show their outlines.');
  });
});
