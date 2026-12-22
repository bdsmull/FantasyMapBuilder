import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  listFloorPlans: vi.fn(async () => []),
  listFloorPlanUses: vi.fn(async () => ({})),
  addFloorPlanLevel: vi.fn(),
  deleteFloorPlanLevel: vi.fn(),
  renameFloorPlan: vi.fn(async (_ws: string, _name: string, newName: string) => ({ name: newName, levels: [{ z: 2 }] })),
  saveFloorPlan: vi.fn(async (_ws: string, plan: unknown) => plan),
}));

import { addFloorPlanLevel, deleteFloorPlanLevel } from '../api/client';
import { useMapStore } from '../store/mapStore';
import { useWorldSetStore } from '../store/worldSetStore';
import type { TmjMap } from '../types/tmj';
import { addLevel, deleteLevel, editFloorPlan } from '../utils/floorPlanLibrary';

const level = (z: number) => ({
  layers: [], tilesets: [], width: 1, height: 1, tilewidth: 32, tileheight: 32,
  properties: [{ name: 'heights', type: 'file', value: `../heights/House A@${z}.tif` }],
}) as unknown as TmjMap;

const open = () => {
  const s = useMapStore.getState();
  return { name: s.mapName, heights: s.mapData?.properties?.[0].value, dirty: s.isDirty };
};

describe('the open level when levels are renumbered', () => {
  beforeEach(() => {
    useWorldSetStore.setState({ activeWorldSetName: 'WS', floorPlans: [{ name: 'House A', levels: [{ z: 0 }, { z: 1 }, { z: 2 }] }] });
    useMapStore.setState({ mapName: 'House A@2', mapWorldSet: 'WS', mapData: level(2), isDirty: true });
  });

  it('follows its new number when a level under it is deleted, with its unsaved changes', async () => {
    vi.mocked(deleteFloorPlanLevel).mockResolvedValue({ 2: 1 });
    await deleteLevel('House A', 1);
    expect(deleteFloorPlanLevel).toHaveBeenCalledWith('WS', 'House A@1');
    expect(open()).toEqual({ name: 'House A@1', heights: '../heights/House A@1.tif', dirty: true });
  });

  it('stays when it did not move, or is of another plan', async () => {
    vi.mocked(deleteFloorPlanLevel).mockResolvedValue({ '-2': -1 });
    await deleteLevel('House A', -1);
    expect(open().name).toBe('House A@2');
    vi.mocked(deleteFloorPlanLevel).mockResolvedValue({ 2: 1 });
    await deleteLevel('Shop', 1);
    expect(open().name).toBe('House A@2');
  });

  it('closes when it is the one deleted', async () => {
    vi.mocked(deleteFloorPlanLevel).mockResolvedValue({});
    await deleteLevel('House A', 2);
    expect(useMapStore.getState().mapData).toBeNull();
  });

  it('follows when a level is added under it, and when its plan is renamed', async () => {
    useMapStore.setState({ isDirty: false });
    vi.mocked(addFloorPlanLevel).mockResolvedValue({ z: 1, moved: { 1: 2, 2: 3 } });
    expect(await addLevel('House A', 0, 'above')).toBe('House A@1');
    expect(open()).toEqual({ name: 'House A@3', heights: '../heights/House A@3.tif', dirty: false });
    useWorldSetStore.setState({ floorPlans: [{ name: 'House A', levels: [{ z: 3 }] }] });
    await editFloorPlan('House A', { name: 'Cottage', type: '', labels: {} });
    expect(open()).toMatchObject({ name: 'Cottage@3', heights: '../heights/Cottage@3.tif' });
  });
});
