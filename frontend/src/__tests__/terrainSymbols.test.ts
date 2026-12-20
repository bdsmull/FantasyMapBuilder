import { describe, it, expect } from 'vitest';
import { SYMBOL_BY_CODE, TERRAIN_SYMBOLS, symbolInk, tileSymbol } from '../canvas/terrainSymbols';
import { COARSE_DETAIL_TILESET, FINE_DETAIL_TILESET } from '../data/defaultTilesets';
import type { TmjTileEntry } from '../types/tmj';

const entry = (props: Record<string, string>): TmjTileEntry => ({
  id: 0, type: 'T', properties: Object.entries(props).map(([name, value]) => ({ name, type: 'string' as const, value })),
});

describe('terrain symbols', () => {
  it('has a symbol for every code of the built-ins, and draws every symbol for some code', () => {
    const builtinCodes = [...COARSE_DETAIL_TILESET.tiles!, ...FINE_DETAIL_TILESET.tiles!]
      .map((t) => t.properties?.find((p) => p.name === 'code')?.value);
    // Plus the codes of tiles no longer built in (door, chest, spawn: prop locations now),
    // which world sets made before still have
    const retired = ['A', 'E', 'x'];
    expect(Object.keys(SYMBOL_BY_CODE).sort()).toEqual([...new Set([...builtinCodes, ...retired])].sort());
    expect(new Set(Object.values(SYMBOL_BY_CODE))).toEqual(new Set(TERRAIN_SYMBOLS));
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
    // The 16-tile Fine Detail of older world sets
    expect(tileSymbol(named('Water'))).toBe('water-shallow');
    expect(tileSymbol(named('Stone Wall'))).toBe('wall-stone');
    expect(tileSymbol(named('Door'))).toBe('door');
    // A code or symbol property still wins; unknown names get none
    expect(tileSymbol(named('Volcano', { code: 'M' }))).toBe('mountains-rocky-large');
    expect(tileSymbol(named('Ocean', { symbol: 'ice-high' }))).toBe('ice-high');
    expect(tileSymbol(named('Canyon'))).toBeNull();
  });

  it('gives every built-in tile a symbol, different from the other tiles of its tileset but for water depth', () => {
    for (const ts of [COARSE_DETAIL_TILESET, FINE_DETAIL_TILESET]) {
      const symbols = ts.tiles!.map((t) => tileSymbol(t));
      expect(symbols, ts.name).not.toContain(null);
      // Fresh and salt water of the same depth share a symbol (their colors differ)
      const fresh = ts.tiles!.filter((t) => /Fresh Water/.test(t.type ?? '')).length;
      expect(new Set(symbols).size, ts.name).toBe(symbols.length - fresh);
    }
  });

  it('inks light colors dark and dark colors light', () => {
    expect(symbolInk([236, 244, 252])).toMatch(/^rgba\(0,0,0/);
    expect(symbolInk([20, 80, 30])).toMatch(/^rgba\(255,255,255/);
  });
});
