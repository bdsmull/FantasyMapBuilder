/**
 * Copies of floor plans on maps (#86). A copy is a polygon object with these properties:
 *
 * - `floorplan`: the plan's name;
 * - `mirror`: flipped left to right, as on the plan, before turning (left out when false).
 *   Flipped top to bottom is the same as this and a half turn, so there's no option for it.
 *
 * The object's position is the plan's origin (the centre of level 0) and its `rotation` is
 * Tiled's. Its corners are the largest piece of the plan's outline, scaled to the map and
 * mirrored, and its type is the plan's, so it looks right in Tiled; both are a cache, which
 * the editor refreshes from the plan (`refreshedCopies`). Moving, turning and mirroring keep
 * or use the centre of the outline, not the origin: a building may stand off its map's centre.
 */
import type { TmjMap, TmjObject, TmjProperty } from '../types/tmj';
import { isObjectLayer } from '../types/tmj';
import type { FloorPlan, PlanPoint } from '../types/floorPlan';
import type { Pt } from './lines';
import { polygonPoints } from './shapes';
import type { FreeShape } from './shapes';

export const FLOORPLAN_PROPERTY = 'floorplan';
export const MIRROR_PROPERTY = 'mirror';
const _OWN = new Set([FLOORPLAN_PROPERTY, MIRROR_PROPERTY]);

/** What a copy's object says about itself. */
export interface PlanCopy {
  plan: string;
  mirror: boolean;
  /** Degrees clockwise. */
  rotation: number;
}

/** The fields of a copy's object that placing it sets. */
export type CopyFields = Partial<Pick<TmjObject, 'x' | 'y' | 'polygon' | 'rotation' | 'type' | 'properties'>>;

const _prop = (o: TmjObject, name: string) => o.properties?.find((p) => p.name === name)?.value;

/** The plan an object is a copy of, or null when it isn't a copy. */
export function planOf(o: TmjObject): string | null {
  if (!o.polygon || o.polygon.length < 3) return null;
  const plan = _prop(o, FLOORPLAN_PROPERTY);
  return typeof plan === 'string' && plan.trim() ? plan : null;
}

export function readCopy(o: TmjObject): PlanCopy | null {
  const plan = planOf(o);
  return plan === null ? null : { plan, rotation: o.rotation ?? 0, mirror: _prop(o, MIRROR_PROPERTY) === true };
}

/** A copy's properties other than those that make it one. */
export function otherProperties(o: TmjObject): TmjProperty[] {
  return (o.properties ?? []).filter((p) => !_OWN.has(p.name));
}

/** The properties for a copy of `plan`, with `others` after them. */
export function copyProperties(plan: string, mirror: boolean, others: TmjProperty[] = []): TmjProperty[] {
  return [
    { name: FLOORPLAN_PROPERTY, type: 'string', value: plan },
    ...(mirror ? [{ name: MIRROR_PROPERTY, type: 'bool', value: true } as TmjProperty] : []),
    ...others.filter((p) => !_OWN.has(p.name)),
  ];
}

/** Degrees brought into 0 up to 360, to a tenth. */
export function normalTurn(degrees: number): number {
  const d = Math.round((((degrees % 360) + 360) % 360) * 10) / 10;
  return d === 360 ? 0 : d;
}

const _round = (v: number) => Math.round(v * 1e4) / 1e4 || 0; // no -0

/** A ring of plan meters (x east, y north) as map pixels from the copy's position, not yet turned. */
function _ring(ring: PlanPoint[], ppm: number, mirror: boolean): Pt[] {
  return ring.map(([x, y]) => ({ x: _round((mirror ? -x : x) * ppm), y: _round(-y * ppm) }));
}

function _turn(p: Pt, degrees: number): Pt {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

function _middle(points: Pt[]): Pt {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** The middle of a copy's outline, in map pixels: what it turns and mirrors about. */
export function copyCentre(o: TmjObject): Pt {
  const c = _turn(_middle(o.polygon ?? [{ x: 0, y: 0 }]), o.rotation ?? 0);
  return { x: o.x + c.x, y: o.y + c.y };
}

/** Position, corners and rotation that put the middle of an outline at `centre`. */
function _about(centre: Pt, polygon: Pt[], rotation: number): Required<Pick<TmjObject, 'x' | 'y' | 'polygon'>> & CopyFields {
  const c = _turn(_middle(polygon), rotation);
  return { x: centre.x - c.x, y: centre.y - c.y, polygon, rotation: rotation || undefined };
}

/** Whether a plan can be placed: it has an outline (something on level 0). */
export function hasOutline(plan: FloorPlan): boolean {
  return (plan.outline?.[0]?.outer.length ?? 0) >= 3;
}

/**
 * A copy of `plan` with the middle of its outline at `centre` (map pixels), turned and
 * mirrored like `like`; null when the plan has no outline. `ppm`: the map's pixels per meter.
 */
export function planCopy(plan: FloorPlan, ppm: number, centre: Pt, like?: PlanCopy | null, others: TmjProperty[] = []): CopyFields | null {
  if (!hasOutline(plan)) return null;
  const mirror = !!like?.mirror;
  return {
    ..._about(centre, _ring(plan.outline![0].outer, ppm, mirror), normalTurn(like?.rotation ?? 0)),
    type: plan.type ?? '',
    properties: copyProperties(plan.name, mirror, others),
  };
}

/** The copy turned to `degrees` about the middle of its outline. */
export function turnedCopy(o: TmjObject, degrees: number): CopyFields {
  return _about(copyCentre(o), o.polygon!, normalTurn(degrees));
}

/** The copy flipped in place: mirrored, or not when it was. */
export function mirroredCopy(o: TmjObject): CopyFields {
  const copy = readCopy(o)!;
  const polygon = o.polygon!.map((p) => ({ x: -p.x || 0, y: p.y }));
  return { ..._about(copyCentre(o), polygon, copy.rotation), properties: copyProperties(copy.plan, !copy.mirror, o.properties) };
}

/**
 * A copy saved while there were two flips (`mirrorX`, `mirrorY`), as it's stored now: the same
 * shape in the same place. Top to bottom becomes left to right and a half turn.
 */
function _withOneMirror(o: TmjObject): TmjObject {
  const x = _prop(o, 'mirrorX') === true, y = _prop(o, 'mirrorY') === true;
  if (planOf(o) === null || (!x && !y)) return o;
  const others = o.properties!.filter((p) => p.name !== 'mirrorX' && p.name !== 'mirrorY');
  const next = { ...o, properties: copyProperties(planOf(o)!, x !== y, others) };
  return y ? { ...next, polygon: o.polygon!.map((p) => ({ x: -p.x || 0, y: -p.y || 0 })), rotation: normalTurn((o.rotation ?? 0) + 180) || undefined } : next;
}

/** Objects changed by `change` in every object layer; the same map when none did. */
function _mapObjects(map: TmjMap, change: (o: TmjObject) => TmjObject): TmjMap {
  let changed = false;
  const layers = map.layers.map((layer) => {
    if (!isObjectLayer(layer)) return layer;
    let here = false;
    const objects = layer.objects.map((o) => {
      const next = change(o);
      if (next !== o) here = true;
      return next;
    });
    if (!here) return layer;
    changed = true;
    return { ...layer, objects };
  });
  return changed ? { ...map, layers } : map;
}

/**
 * The map with its copies' corners and types as their plans have them now; the same map when
 * they all match. Copies of plans that are missing, or have no outline, keep what they have.
 * Older copies are brought up to date (_withOneMirror).
 */
export function refreshedCopies(map: TmjMap, plans: FloorPlan[], ppm: number | null): TmjMap {
  if (!plans.length || !ppm) return map;
  const byName = new Map(plans.map((p) => [p.name, p]));
  return _mapObjects(map, (saved) => {
    const o = _withOneMirror(saved);
    const copy = readCopy(o), plan = copy && byName.get(copy.plan);
    if (!copy || !plan || !hasOutline(plan)) return o;
    const polygon = _ring(plan.outline![0].outer, ppm, copy.mirror), type = plan.type ?? '';
    const same = polygon.length === o.polygon!.length
      && polygon.every((p, i) => Math.abs(p.x - o.polygon![i].x) < 1e-3 && Math.abs(p.y - o.polygon![i].y) < 1e-3);
    return same && o.type === type ? o : { ...o, polygon: same ? o.polygon : polygon, type };
  });
}

/** The map with one object's fields changed (a copy being dragged). */
export function withCopyFields(map: TmjMap, id: number, fields: CopyFields): TmjMap {
  return _mapObjects(map, (o) => (o.id === id ? { ...o, ...fields } : o));
}

/** The map with its copies of plan `from` made copies of `to` (a renamed plan); the same map when it has none. */
export function renamedCopies(map: TmjMap, from: string, to: string): TmjMap {
  return _mapObjects(map, (o) => (planOf(o) === from
    ? { ...o, properties: o.properties!.map((p) => (p.name === FLOORPLAN_PROPERTY ? { ...p, value: to } : p)) } : o));
}

/** How many copies of each plan a map has. */
export function countCopies(map: TmjMap): Record<string, number> {
  const out: Record<string, number> = {};
  for (const layer of map.layers) {
    if (!isObjectLayer(layer)) continue;
    for (const o of layer.objects) {
      const plan = planOf(o);
      if (plan !== null) out[plan] = (out[plan] ?? 0) + 1;
    }
  }
  return out;
}

/**
 * The rings to draw for a copy, in map pixels: every piece of its plan's outline and their
 * holes (courtyards), or the object's own corners when the plan is missing.
 */
export function copyRings(o: TmjObject, plan: FloorPlan | undefined, ppm: number | null): Pt[][] {
  const copy = readCopy(o);
  if (!copy || !plan || !ppm || !hasOutline(plan)) return [polygonPoints(o)];
  return plan.outline!.flatMap((piece) => [piece.outer, ...piece.holes]).map((ring) => _placed(o, copy, ring, ppm));
}

/** A ring of plan meters as map pixels, where the copy `o` puts it. */
function _placed(o: TmjObject, copy: PlanCopy, ring: PlanPoint[], ppm: number): Pt[] {
  return _ring(ring, ppm, copy.mirror).map((p) => {
    const t = _turn(p, copy.rotation);
    return { x: o.x + t.x, y: o.y + t.y };
  });
}

/**
 * Shapes with the separate pieces of those that are copies of floor plans: their objects hold
 * only the largest one, and a click on any, or a highlight, means the whole building.
 */
export function withPieces(shapes: FreeShape[], plans: FloorPlan[], ppm: number | null): FreeShape[] {
  if (!ppm) return shapes;
  return shapes.map((s) => {
    const copy = readCopy(s.object), more = copy && plans.find((p) => p.name === copy.plan)?.outline?.slice(1);
    return more?.length ? { ...s, pieces: more.map((piece) => _placed(s.object, copy!, piece.outer, ppm)) } : s;
  });
}

/** Copies of each plan by map: `{ plan: { map: count } }`, as the server counts saved maps. */
export type PlanUses = Record<string, Record<string, number>>;

/**
 * Where a plan is used: its copies on each map. The open map (`open`) counts as it is now,
 * saved or not.
 */
export function planUses(uses: PlanUses, plan: string, open?: { name: string; map: TmjMap }): { total: number; maps: Record<string, number> } {
  const maps = { ...(uses[plan] ?? {}) };
  if (open) {
    const here = countCopies(open.map)[plan] ?? 0;
    if (here) maps[open.name] = here; else delete maps[open.name];
  }
  return { total: Object.values(maps).reduce((a, n) => a + n, 0), maps };
}

/** "not used yet", "used once", "used 37 times". */
export function describeUses(total: number): string {
  return total === 0 ? 'not used yet' : total === 1 ? 'used once' : `used ${total} times`;
}

/** A name for a copy of a plan that isn't taken: "House A 2", "House A 3"… */
export function freePlanName(name: string, plans: FloorPlan[]): string {
  const taken = new Set(plans.map((p) => p.name.toLowerCase()));
  const base = name.replace(/ \d+$/, '');
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}
