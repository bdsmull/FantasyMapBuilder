import { describe, it, expect, vi, afterEach } from 'vitest';
import { floorPlanDownloadUrl, importMapset, mapsetDownloadUrl, planImport, runImport } from '../api/client';

function respond(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('importMapset', () => {
  const file = new File(['zip bytes'], 'Brakka.mapset');

  it('returns the imported world set on success', async () => {
    vi.stubGlobal('fetch', respond(201, { imported: 'Brakka', maps: ['world'] }));
    expect(await importMapset(file)).toEqual({ ok: true, imported: 'Brakka', maps: ['world'] });
  });

  it('reports a name conflict instead of throwing, so the user can pick another name', async () => {
    vi.stubGlobal('fetch', respond(409, { detail: "A world set named 'Brakka' already exists" }));
    expect(await importMapset(file)).toEqual({ ok: false, conflict: "A world set named 'Brakka' already exists" });
  });

  it('sends the new name with the file', async () => {
    const fetchMock = respond(201, { imported: 'Brakka copy', maps: [] });
    vi.stubGlobal('fetch', fetchMock);
    await importMapset(file, 'Brakka copy');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/mapsets');
    const form = init.body as FormData;
    expect(form.get('name')).toBe('Brakka copy');
    expect((form.get('file') as File).name).toBe('Brakka.mapset');
  });

  it('throws on other errors (e.g. an invalid package)', async () => {
    vi.stubGlobal('fetch', respond(400, { detail: 'Not a valid .mapset: no mapset.json' }));
    await expect(importMapset(file)).rejects.toThrow(/400/);
  });
});

describe('mapsetDownloadUrl', () => {
  it('encodes the world set name', () => {
    expect(mapsetDownloadUrl('Full World')).toBe('/api/mapsets/Full%20World');
  });
});

describe('importing one map or floor plan', () => {
  it('asks and runs the endpoint for its kind', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ imported: 'Inn' }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await planImport('My World', 'floorplan', { worldSet: 'Brakka' }, 'Inn');
    await runImport('My World', 'floorplan', { staging: 'abc' }, 'Inn', 'Inn 2', { Terrain: 'merge' });
    await planImport('My World', 'map', { worldSet: 'Brakka' }, 'town');
    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url, init]) => [url, JSON.parse(String(init.body))])).toEqual([
      ['/api/world_sets/My%20World/import_floorplan/plan', { source: { worldSet: 'Brakka' }, name: 'Inn' }],
      ['/api/world_sets/My%20World/import_floorplan', { source: { staging: 'abc' }, name: 'Inn', newName: 'Inn 2', tilesetChoices: { Terrain: 'merge' } }],
      ['/api/world_sets/My%20World/import_map/plan', { source: { worldSet: 'Brakka' }, name: 'town' }],
    ]);
  });

  it('links to a floor plan as a file', () => {
    expect(floorPlanDownloadUrl('My World', "Smith's")).toBe("/api/world_sets/My%20World/floorplans/Smith's/export");
  });
});
