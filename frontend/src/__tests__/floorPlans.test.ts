import { describe, it, expect } from 'vitest';
import { describeMapName, levelMapName, levelTitle, parseLevelMapName } from '../utils/floorPlans';

describe('floor plan levels', () => {
  it('level map names', () => {
    expect(levelMapName('House A', 0)).toBe('House A@0');
    expect(parseLevelMapName('House A@-1')).toEqual({ plan: 'House A', z: -1 });
    expect(parseLevelMapName('nauram-town')).toBeNull();
    expect(parseLevelMapName('x@y')).toBeNull();
    expect(parseLevelMapName(null)).toBeNull();
  });

  it('titles', () => {
    expect(levelTitle({ z: 0, label: 'Ground' })).toBe('Level 0 (Ground)');
    expect(levelTitle({ z: -2 })).toBe('Level −2');
    const plans = [{ name: 'House A', levels: [{ z: 0, label: 'Ground' }] }];
    expect(describeMapName('House A@0', plans)).toBe('House A · Level 0 (Ground)');
    expect(describeMapName('House A@1', plans)).toBe('House A · Level 1');
    expect(describeMapName('town', plans)).toBe('town');
  });
});
