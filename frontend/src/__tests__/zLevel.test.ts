import { describe, expect, it } from 'vitest';
import { parseZ, zLevelName } from '../utils/zLevel';

describe('Z levels', () => {
  it('are read as typed, with either minus sign; a half-typed one is not a level', () => {
    expect(['-1', '−2', ' 3 ', '+1', '0', '-0'].map(parseZ)).toEqual([-1, -2, 3, 1, 0, 0]);
    expect(['', '-', '1.5', 'x', '1000'].map(parseZ)).toEqual([null, null, null, null, null]);
  });

  it('are named by where they are', () => {
    expect([0, -1, 2].map(zLevelName)).toEqual(['ground', '1 below ground', '2 above ground']);
  });
});
