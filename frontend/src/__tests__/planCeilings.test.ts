import { describe, it, expect } from 'vitest';
import type { FloorPlan } from '../types/floorPlan';
import type { TmjMap, TmjObject } from '../types/tmj';
import { NO_CEILING_CONTEXT, OPEN_SKY, buildingAt, ceilingAtPixel, describeCeiling, floorAt, headroomGrid, openSkyShown, readCeilings, usualHeadroomCm } from '../utils/ceilings';
import type { CeilingContext } from '../utils/ceilings';
import { createPatch } from '../utils/heightGrid';
import { DEFAULT_STORY_CM, buildingsOn, levelCeilings, levelFloorCm, levelHeightCm, storyCm } from '../utils/planCeilings';
import type { PlanLevel } from '../utils/planCeilings';
import { levelToPlan } from '../utils/planCoords';
import { planCopy } from '../utils/planCopies';
import { cellCentrePixel } from '../utils/worldCoords';

/** A level from rows of '#' (filled) and '.', 10 px cells. */
function level(z: number, rows: string[], extra: Partial<PlanLevel> & { objects?: TmjObject[]; properties?: TmjMap['properties'] } = {}): PlanLevel {
  const { objects = [], properties, ...rest } = extra;
  const width = rows[0].length, height = rows.length;
  const map = {
    type: 'map', orientation: 'orthogonal', width, height, tilewidth: 10, tileheight: 10, tilesets: [], properties,
    layers: [
      { id: 1, name: 'Ground', type: 'tilelayer', visible: true, opacity: 1, x: 0, y: 0, width, height, data: rows.join('').split('').map((c) => (c === '#' ? 1 : 0)) },
      { id: 2, name: 'Objects', type: 'objectgroup', visible: true, opacity: 1, x: 0, y: 0, objects },
    ],
  } as unknown as TmjMap;
  return { z, map, mpu: 1, patch: null, ...rest };
}

const at = (own: PlanLevel, ctx: CeilingContext, col: number, row: number) =>
  ceilingAtPixel(own.map, own.patch, ctx, readCeilings(own.map), (col + 0.5) * 10, (row + 0.5) * 10);
const say = (own: PlanLevel, ctx: CeilingContext, col: number, row: number) => {
  const c = at(own, ctx, col, row);
  return c && [c.headroomCm, c.cm, describeCeiling(c)];
};

// A house: cellar, ground floor with a one-story wing (right) and a hall open to the top floor (left)
const cellar = level(-1, ['....', '####', '....']);
const ground = level(0, ['####', '####', '..#.']);
const first = level(1, ['.##.', '.##.', '....'], { label: 'Upstairs' });
const attic = level(2, ['##..', '##..', '....']);
const house = [cellar, ground, first, attic];

/** Levels a story (3 m) high. */
const usual = { levels: [] };

describe('storyCm', () => {
  it('is the plan’s, or 3 m', () => {
    expect(storyCm({ storyM: 2.5 })).toBe(250);
    for (const bad of [undefined, 0, -1, NaN, 'x' as unknown as number]) expect(storyCm({ storyM: bad })).toBe(DEFAULT_STORY_CM);
  });
});

describe('ceilings of a floor plan’s levels', () => {
  const ctx = (own: PlanLevel, story = 300, slab?: number) => levelCeilings(own, house, { storyM: story / 100, levels: [] }, slab);

  it('is the next floor up with something there, else the roof', () => {
    const c = ctx(ground);
    expect(say(ground, c, 1, 0)).toEqual([270, 270, "floor of 'Level 1 (Upstairs)'"]);
    expect(say(ground, c, 0, 0)).toEqual([570, 570, "floor of 'Level 2'"]); // the hall
    expect(say(ground, c, 3, 0)).toEqual([270, 270, 'roof']);                // the wing
    expect(at(ground, c, 0, 2)).toBeNull();                                  // outside the house
    expect(say(attic, ctx(attic), 0, 0)).toEqual([270, 870, 'roof']);
  });

  it('puts the ground over a cellar that reaches past the house', () => {
    expect(say(cellar, ctx(cellar), 0, 1)).toEqual([270, -30, "floor of 'Level 0'"]);
    const wide = level(-1, ['####', '####', '####']);
    expect(say(wide, ctx(wide), 0, 2)).toEqual([270, -30, 'the ground']);
    // Under an overhang there's still ground over it
    const porch = [level(0, ['.###', '####', '..#.']), first, attic];
    expect(say(wide, levelCeilings(wide, porch, usual), 0, 0)).toEqual([270, -30, 'the ground']);
    expect(at(cellar, ctx(cellar), 0, 0)).toBeNull(); // no cellar there
    // As much as under the house, so none of it is shaded
    const c = ctx(wide);
    expect(new Set(headroomGrid(wide.map, null, c, []))).toEqual(new Set([usualHeadroomCm(wide.map, c)]));
    expect(say(wide, ctx(wide, 300, 0.5), 0, 2)).toEqual([250, -50, 'the ground']);
  });

  it('follows the story height and floor thicknesses', () => {
    expect(say(ground, ctx(ground, 400), 1, 0)).toEqual([370, 370, "floor of 'Level 1 (Upstairs)'"]);
    expect(say(ground, ctx(ground, 300, 0.5), 3, 0)).toEqual([250, 250, 'roof']);
  });

  it('stacks levels with heights of their own: a low cellar, a tall lobby', () => {
    const plan = { storyM: 3, levels: [{ z: -1, heightM: 2.2 }, { z: 0, heightM: 4.5 }, { z: 1 }, { z: 2, heightM: 0 }] };
    expect([-2, -1, 0, 1, 2, 3].map((z) => levelFloorCm(plan, z))).toEqual([-520, -220, 0, 450, 750, 1050]); // 0 isn't a height
    expect([-1, 0, 1, 2].map((z) => levelHeightCm(plan, z))).toEqual([220, 450, 300, 300]);
    const on = (own: PlanLevel) => levelCeilings(own, house, plan);
    expect(say(cellar, on(cellar), 0, 1)).toEqual([190, -30, "floor of 'Level 0'"]);
    expect(say(ground, on(ground), 1, 0)).toEqual([420, 420, "floor of 'Level 1 (Upstairs)'"]);
    expect(say(ground, on(ground), 0, 0)).toEqual([720, 720, "floor of 'Level 2'"]); // the hall
    expect(say(ground, on(ground), 3, 0)).toEqual([420, 420, 'roof']);               // the wing
    expect(say(attic, on(attic), 0, 0)).toEqual([270, 1020, 'roof']);
    // Each level is shaded against its own height, so a low cellar isn't shaded all over
    expect(usualHeadroomCm(cellar.map, on(cellar))).toBe(190);
  });

  it('takes a floor’s own thickness off the level below, under its floor, the roof and the ground', () => {
    const plan = { levels: [{ z: -1 }, { z: 0, slabM: 0.5 }, { z: 1, slabM: 1 }, { z: 2, slabM: 0 }] };
    const on = (own: PlanLevel) => levelCeilings(own, house, plan, 0.4);
    expect(say(ground, on(ground), 1, 0)).toEqual([200, 200, "floor of 'Level 1 (Upstairs)'"]);
    expect(say(ground, on(ground), 3, 0)).toEqual([200, 200, 'roof']); // the wing is as high as the rest
    expect(on(ground).floorAbove).toEqual({ cm: 100, name: 'Level 1' });
    expect(say(first, on(first), 2, 1)).toEqual([300, 600, 'roof']);   // under a floor of no thickness
    expect(say(attic, on(attic), 0, 0)?.[0]).toBe(260);                // nothing above: the world set's
    expect(on(attic).floorAbove).toEqual({ cm: 40, name: '' });
    const wide = level(-1, ['####', '####', '####']);
    expect([say(wide, on(wide), 0, 1), say(wide, on(wide), 0, 2)]).toEqual([[250, -50, "floor of 'Level 0'"], [250, -50, 'the ground']]);
  });

  it('takes heights from each level’s own floor', () => {
    const raised = { ...first, patch: createPatch(first.map, 50) };
    const stage = { ...ground, patch: createPatch(ground.map, 20) };
    const c = levelCeilings(stage, [raised], usual);
    expect(say(stage, c, 1, 0)).toEqual([300, 320, "floor of 'Level 1 (Upstairs)'"]);
    expect(say(stage, c, 3, 0)).toEqual([270, 290, 'roof']);
    expect(floorAt(raised.map, raised.patch, levelCeilings(raised, [], usual), 15, 5)).toBe(350);
  });

  it('lets ceiling shapes replace the roof, under the floor above; the height is the plan’s, not the map’s', () => {
    const shape = { id: 1, name: 'Vault', type: 'ceiling', x: 0, y: 0, polygon: [{ x: 20, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 20, y: 20 }], properties: [{ name: 'headroom', type: 'float', value: 5 }] } as unknown as TmjObject;
    const own = level(0, ['####', '####', '####'], { objects: [shape], properties: [{ name: 'headroom', type: 'float', value: 2 }, { name: 'levelHeight', type: 'float', value: 2 }] });
    const c = ctx(own);
    expect(say(own, c, 3, 0)).toEqual([500, 500, "ceiling shape 'Vault'"]);
    expect(say(own, c, 2, 0)?.[0]).toBe(270);
    expect(say(own, c, 0, 2)).toEqual([270, 270, 'roof']);
  });

  it('has no roof inside an open ceiling: a patio partly under an overhang, and a porch', () => {
    const open = (cols: number, rows: number) => ({ id: 1, name: '', type: 'ceiling (open)', x: 0, y: 0, polygon: [{ x: 0, y: 0 }, { x: cols * 10, y: 0 }, { x: cols * 10, y: rows * 10 }, { x: 0, y: rows * 10 }] }) as unknown as TmjObject;
    const patio = level(0, ['####', '####'], { objects: [open(3, 2)] });
    const porch = level(1, ['.##.', '....'], { objects: [open(2, 1)] });
    const levels = [patio, porch], down = levelCeilings(patio, levels, usual), up = levelCeilings(porch, levels, usual);
    expect(at(patio, down, 0, 0)).toMatchObject({ source: 'open' });
    expect(say(patio, down, 1, 0)).toEqual([270, 270, "floor of 'Level 1'"]); // under the overhang
    expect(say(patio, down, 3, 0)).toEqual([270, 270, 'roof']);                // indoors
    expect([at(porch, up, 1, 0)?.source, at(porch, up, 2, 0)?.source]).toEqual(['open', 'roof']);
    expect(at(porch, up, 0, 0)).toBeNull(); // the shape reaches past the porch: still not the building
    const grid = headroomGrid(patio.map, null, down, readCeilings(patio.map));
    expect([...grid]).toEqual([OPEN_SKY, 270, 270, 270, OPEN_SKY, OPEN_SKY, OPEN_SKY, 270]);
  });

  it('opens a sunken yard to the sky, up to what overhangs it', () => {
    const yard = { id: 1, name: '', type: 'ceiling (open)', x: 0, y: 0, polygon: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 10 }, { x: 0, y: 10 }] } as unknown as TmjObject;
    const own = level(-1, ['####'], { objects: [yard] });
    const c = levelCeilings(own, [own, level(0, ['..##']), level(1, ['.###'])], usual);
    expect([0, 1, 2].map((col) => at(own, c, col, 0)?.source)).toEqual(['open', 'level', 'level']);
    expect([1, 2].map((col) => at(own, c, col, 0)?.headroomCm)).toEqual([570, 270]);
  });

  it('finds what is over each hex of a hex plan, on its levels and on a map', () => {
    const hex = (l: PlanLevel): PlanLevel => ({ ...l, map: { ...l.map, orientation: 'hexagonal', tilewidth: 80, tileheight: 70, hexsidelength: 40, staggeraxis: 'x', staggerindex: 'odd' } as TmjMap });
    // The upper floor covers the top row only: its shifted hexes reach half a row into the one below
    const low = hex(level(0, ['####', '####', '.##.'])), high = hex(level(1, ['####', '....', '....']));
    const levels = [low, high], c = levelCeilings(low, levels, usual);
    const over = (col: number, row: number) => { const p = cellCentrePixel(low.map, col, row); return ceilingAtPixel(low.map, null, c, [], p.x, p.y)?.source ?? null; };
    expect([0, 1, 2, 3].map((col) => over(col, 0))).toEqual(['level', 'level', 'level', 'level']);
    expect([0, 1, 2, 3].map((col) => over(col, 1))).toEqual(['roof', 'roof', 'roof', 'roof']);
    expect([0, 1, 2, 3].map((col) => over(col, 2))).toEqual([null, 'roof', 'roof', null]); // the last row's shifted hex too
    // A copy, mirrored and turned: each hex has the same over it on the map
    const plan: FloorPlan = { name: 'Keep', levels: [{ z: 0 }, { z: 1 }], outline: [{ outer: [[0, 0], [1, 0], [0, 1]], holes: [] }] };
    const o = { id: 1, name: '', type: '', x: 300, y: 200, rotation: 65, polygon: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 0, y: 9 }], properties: [{ name: 'floorplan', type: 'string', value: 'Keep' }, { name: 'mirror', type: 'bool', value: true }] } as unknown as TmjObject;
    const town = level(0, ['....'], { objects: [o] }).map;
    const [building] = buildingsOn(town, 20, new Map([['Keep', { plan, levels }]]));
    const a = (65 * Math.PI) / 180;
    for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
      const p = cellCentrePixel(low.map, col, row), [east, north] = levelToPlan(low, p.x, p.y), dx = -east * 20, dy = -north * 20;
      const found = building.ceilingAt(300 + dx * Math.cos(a) - dy * Math.sin(a), 200 + dx * Math.sin(a) + dy * Math.cos(a));
      expect(found?.ceiling?.source ?? null).toBe(over(col, row));
    }
  });

  it('says "open sky" only on a level off the ground whose heights are known', () => {
    const patch = createPatch(ground.map, 0);
    expect(openSkyShown({ ...NO_CEILING_CONTEXT, z: 1 }, patch)).toBe(true);
    expect(openSkyShown({ ...NO_CEILING_CONTEXT, z: 1 }, null)).toBe(false);
    expect(openSkyShown({ ...NO_CEILING_CONTEXT, z: -1 }, null)).toBe(false); // e.g. a cave without elevation
    expect(openSkyShown(NO_CEILING_CONTEXT, patch)).toBe(false);
    expect(openSkyShown(ctx(attic), patch)).toBe(false);
  });

  it('shades a level without heights', () => {
    const c = ctx(ground), grid = headroomGrid(ground.map, null, c, []);
    expect(usualHeadroomCm(ground.map, c)).toBe(270); // so only the hall is shaded
    expect([...grid.slice(0, 5)]).toEqual([570, 270, 270, 270, 570]);
    expect(grid[8]).toBe(270); // outside the house
  });
});

describe('buildings on a map', () => {
  const plan: FloorPlan = { name: 'House', levels: [], outline: [{ outer: [[-2, -0.5], [2, -0.5], [2, 1.5], [-2, 1.5]], holes: [] }] };
  const plans = new Map([['House', { plan, levels: house }]]);
  const town = (rotation: number, mirror: boolean, name = '') => {
    const copy = planCopy(plan, 5, { x: 100, y: 100 }, { plan: 'House', rotation, mirror })!;
    return level(0, Array(20).fill('#'.repeat(20)), { mpu: 2, objects: [{ id: 7, name, visible: true, width: 0, height: 0, ...copy } as TmjObject] }).map;
  };
  /** The headroom at each cell of the house's top row, asked for on the map: 5 px a meter. */
  const row = (map: TmjMap, spot: (east: number, north: number) => [number, number]) => {
    const ctx = { ...NO_CEILING_CONTEXT, buildings: buildingsOn(map, 5, plans) };
    return [-1.5, -0.5, 0.5, 1.5].map((e) => ceilingAtPixel(map, null, ctx, [], ...spot(e, 1))?.headroomCm ?? null);
  };

  it('have their ground floor’s headroom, turned and mirrored with them', () => {
    // The outline's middle, (0, 0.5) on the plan, is at (100, 100)
    expect(row(town(0, false), (e, n) => [100 + e * 5, 100 - (n - 0.5) * 5])).toEqual([570, 270, 270, 270]);
    expect(row(town(0, true), (e, n) => [100 - e * 5, 100 - (n - 0.5) * 5])).toEqual([570, 270, 270, 270]);
    expect(row(town(90, false), (e, n) => [100 + (n - 0.5) * 5, 100 + e * 5])).toEqual([570, 270, 270, 270]);
    expect(row(town(0, false), (e) => [100 + e * 5, 60])).toEqual([null, null, null, null]);
  });

  it('stand on the ground at their middle', () => {
    const map = town(0, false, 'The Old Hall'), ctx = { ...NO_CEILING_CONTEXT, buildings: buildingsOn(map, 5, plans) };
    const ground = createPatch(map, 1000);
    const c = ceilingAtPixel(map, ground, ctx, [], 97.5, 97.5)!;
    expect([c.headroomCm, c.cm, describeCeiling(c)]).toEqual([270, 1270, "in 'The Old Hall', floor of 'Level 1 (Upstairs)'"]);
    expect(describeCeiling(ceilingAtPixel(map, ground, ctx, [], 107.5, 97.5)!)).toBe("roof of 'The Old Hall'");
    expect(buildingAt(ctx, 97.5, 97.5)!.building.centre).toEqual({ x: 100, y: 100 });
    expect(buildingAt(ctx, 10, 10)).toBeNull();
  });

  it('are under the map’s own ceiling where it’s lower: a patio in a cave, not one in a field', () => {
    const shape = (type: string, headroom?: number) => ({ id: 1, name: '', type, x: 0, y: 0, polygon: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 }], properties: headroom ? [{ name: 'headroom', type: 'float', value: headroom }] : [] }) as unknown as TmjObject;
    const patio = level(0, ['####', '####', '..#.'], { objects: [{ ...shape('ceiling (open)'), polygon: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }, { x: 0, y: 30 }] }] });
    const yard = new Map([['House', { plan: { name: 'House', levels: [{ z: 0 }] }, levels: [patio] }]]);
    /** The patio and the room beside it, on the map with a level height and ceiling shapes, its ground at `ground`. */
    const spots = (heightM: number | null, shapes: TmjObject[] = [], ground: number | null = null, stage = 0) => {
      const map = { ...town(0, false), properties: heightM ? [{ name: 'levelHeight', type: 'float', value: heightM }] : [] } as TmjMap;
      const plans = stage ? new Map([['House', { ...yard.get('House')!, levels: [{ ...patio, patch: createPatch(patio.map, stage) }] }]]) : yard;
      const ctx = { ...NO_CEILING_CONTEXT, z: -1, buildings: buildingsOn(map, 5, plans) };
      const areas = readCeilings({ ...map, layers: [{ id: 9, name: 'C', type: 'objectgroup', visible: true, opacity: 1, objects: shapes }] } as unknown as TmjMap);
      return [92.5, 97.5].map((x) => { const c = ceilingAtPixel(map, ground === null ? null : createPatch(map, ground), ctx, areas, x, 97.5); return c && [c.headroomCm, c.cm, describeCeiling(c)]; });
    };
    const room = [270, 270, "roof of 'House'"], sky = [OPEN_SKY, OPEN_SKY, "in 'House', open ceiling"];
    expect(spots(null)).toEqual([sky, room]);                                                           // in a field
    expect(spots(7.5)).toEqual([[720, 720, "this map's level height"], room]);                          // in a cave
    expect(spots(7.5, [shape('ceiling', 5)])).toEqual([[500, 500, 'ceiling shape'], room]);             // in a lower room of it
    expect(spots(7.5, [shape('ceiling (open)')])).toEqual([sky, room]);                                 // under a hole in it
    expect(spots(2.3)).toEqual([[200, 200, "this map's level height"], [200, 200, "this map's level height"]]); // too tall for it
    expect(spots(7.5, [], -1000)).toEqual([[720, -280, "this map's level height"], [270, -730, "roof of 'House'"]]);
    expect(spots(7.5, [], null, 50)[0]).toEqual([670, 720, "this map's level height"]);                 // from a raised patio
  });

  it('are left out while their plan isn’t known', () => {
    expect(buildingsOn(town(0, false), 5, new Map())).toEqual([]);
  });
});
