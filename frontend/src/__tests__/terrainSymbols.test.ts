import { describe, it, expect } from 'vitest';
import { SYMBOL_BY_CODE, TERRAIN_SYMBOLS, symbolInk, tileSymbol } from '../canvas/terrainSymbols';
import { COARSE_DETAIL_TILESET, FINE_DETAIL_TILESET } from '../data/defaultTilesets';
import type { TmjTileEntry } from '../types/tmj';

const entry = (props: Record<string, string>): TmjTileEntry => ({
  id: 0, type: 'T', properties: Object.entries(props).map(([name, value]) => ({ name, type: 'string' as const, value })),
});

describe('terrain symbols', () => {
  it('has a symbol for every legend code and the codes the editor adds', () => {
    expect(Object.keys(SYMBOL_BY_CODE).sort()).toEqual('MmLlHhRrTtPpDdFfWwOoIiSsvuCc'.split('').sort());
    for (const s of Object.values(SYMBOL_BY_CODE)) expect(TERRAIN_SYMBOLS).toContain(s);
  });

  it('takes the symbol property first, then the code', () => {
    expect(tileSymbol(entry({ code: 'M' }))).toBe('mountains-rocky-large');
    expect(tileSymbol(entry({ code: 'M', symbol: 'volcano' }))).toBe('volcano');
    expect(tileSymbol(entry({ code: 'M', symbol: 'no-such-symbol' }))).toBe('mountains-rocky-large');
    expect(tileSymbol(entry({ code: 'v' }))).toBe('volcano');
    expect(tileSymbol(entry({ code: '?' }))).toBeNull();
    expect(tileSymbol(entry({}))).toBeNull();
    expect(tileSymbol(null)).toBeNull();
  });

  it('falls back to built-in tile names for copies saved without codes or symbols', () => {
    const named = (type: string, props: Record<string, string> = {}) => ({ ...entry(props), type });
    // Coarse Detail's uncoded tiles, saved before they had a symbol property
    expect(tileSymbol(named('Volcano'))).toBe('volcano');
    expect(tileSymbol(named('City'))).toBe('city');
    // The 12-tile Coarse Detail of older world sets
    expect(tileSymbol(named('Mountains'))).toBe('mountains-rocky-large');
    expect(tileSymbol(named('Ocean'))).toBe('water-deep');
    expect(tileSymbol(named(' plains '))).toBe('plains');
    // A code or symbol property still wins; unknown names get none
    expect(tileSymbol(named('Volcano', { code: 'M' }))).toBe('mountains-rocky-large');
    expect(tileSymbol(named('Ocean', { symbol: 'ice-high' }))).toBe('ice-high');
    expect(tileSymbol(named('Canyon'))).toBeNull();
  });

  it('gives every Coarse Detail tile a symbol, and Fine Detail its coded tiles', () => {
    for (const t of COARSE_DETAIL_TILESET.tiles) expect(tileSymbol(t), t.type).not.toBeNull();
    const fine = FINE_DETAIL_TILESET.tiles.filter((t) => tileSymbol(t)).map((t) => t.type);
    expect(fine).toEqual(['Water', 'Deep Water', 'Snow']);
  });

  it('inks light colors dark and dark colors light', () => {
    expect(symbolInk([236, 244, 252])).toMatch(/^rgba\(0,0,0/);
    expect(symbolInk([20, 80, 30])).toMatch(/^rgba\(255,255,255/);
  });
});
