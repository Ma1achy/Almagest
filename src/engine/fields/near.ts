/** The shared fields of one piece of ground, with the present ground as owner of what no kind owns yet. The same in a worker, where things are placed, and on the page. */
import { CELLS, faceOf } from '../../core/cube';
import { groundHeight, groundSample, sheet, world, type Land, type Sheet, type World } from '../../kinds/planet/land/relief';
import { A, lapse, readAt } from '../../kinds/planet/living/globe';
import { DEEP_M, globeOf, type LivingSheet } from '../../kinds/planet/living/relief';
import { wet } from '../../kinds/planet/living/record';
import type { AnyKind, Cell } from '../kind';
import type { Fields, FieldTypes } from './index';
import { materialRow, type V3 } from '../../core/matter-types';
import { substance } from '../matter/substances';
import { newFields } from './stubs';

/** What the present ground says of a place: metres over the sphere, and broken rock, 0 to 1. */
export interface GroundNow { matter?(d: V3): FieldTypes['land.matter']; height(d: V3): number; broken(d: V3): number; /** Level of the sea, a lake or a river over this place, m; null where it is dry. */ water?(d: V3): number | null; /** Of that water, m; 0 where it is dry. */ depth?(d: V3): number; /** Mean of the year: warmth, K, and rain, mm a day. */ climate?(d: V3): { kelvin: number; rainMm: number } }
/** Under this topic the workers that place things are told the maps of living planets (kinds/planet/living/relief.ts, MapNote). */
export const GROUND_MAP = 'ground map';
/** The solid rock of the present ground's worlds. Its loose cover is known to the ground's own shader only. */
const ROCK = materialRow({ sub: [substance('basalt'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.5 });
export const LEVEL_GROUND: GroundNow = { height: () => 0, broken: () => 0.3 };

/** `on`: the kinds switched on; those that own or change a field are asked. */
export function fieldsWith(on: readonly AnyKind[], ground: GroundNow): Fields {
  const f = newFields(), owned = new Set(on.flatMap(k => k.fields?.owns?.map(o => o.field) ?? []));
  if (!owned.has('land.height')) f.own({ id: 'present ground', field: 'land.height', value: p => ground.height(p.dir) });
  if (!owned.has('land.matter')) f.own({ id: 'present ground', field: 'land.matter', value: p => ground.matter?.(p.dir) ?? ({ material: ROCK, wet: 0, broken: ground.broken(p.dir) }) });
  if (ground.water && !owned.has('water.level')) f.own({ id: 'present ground', field: 'water.level', value: p => ground.water!(p.dir) });
  if (ground.depth && !owned.has('water.depth')) f.own({ id: 'present ground', field: 'water.depth', value: p => ground.depth!(p.dir) });
  // One mean for all twelve months: the planet's map has no seasons yet.
  if (ground.climate && !owned.has('climate')) f.own({ id: 'present ground', field: 'climate', value: p => { const m = { ...ground.climate!(p.dir), wind: [0, 0, 0] as V3 }; return Array.from({ length: 12 }, () => m); } });
  for (const k of on) { for (const o of k.fields?.owns ?? []) f.own(o); for (const c of k.fields?.changes ?? []) f.change(c); }
  return f.seal();
}

/** The last few worlds of this thread: making one takes a while. */
const worlds = new Map<string, World>();
export function worldFor(land: Land, radiusM: number): World {
  const key = JSON.stringify([land, radiusM]), w = worlds.get(key) ?? world(land, radiusM);
  worlds.delete(key); worlds.set(key, w);
  if (worlds.size > 4) worlds.delete(worlds.keys().next().value!);
  return w;
}
/**
 * The ground of one cell from a sheet of 65 x 65 places plus a node on each side, straight between them: some 40 times as quick as asking place by place. Between two of them, a 64th of the
 * cell apart, small bumps are missed: sink what stands there a little. Places outside the cell are worked out one by one.
 */
export function groundOfCell(land: Land | undefined, radiusM: number, cell: Cell): GroundNow {
  if (!land) return LEVEL_GROUND;
  const w = worldFor(land, radiusM), [face, i, j] = cell.at, nodes = CELLS / 2 * 2 ** cell.level, side = CELLS + 3;
  let s: Sheet | null = null, outside: ((d: [number, number, number]) => number) | null = null;
  const data = () => s ??= sheet(w, face, cell.level, CELLS * i - 1, CELLS * j - 1, side, side);
  const read = (d: V3, from: (s: Sheet) => ArrayLike<number>): number | null => {
    const at = faceOf([...d]), x = (at.u + 1) * nodes - CELLS * i, y = (at.v + 1) * nodes - CELLS * j;
    if (at.face !== face || x < -1e-6 || y < -1e-6 || x > CELLS + 1e-6 || y > CELLS + 1e-6) return null;
    const v = from(data()), a = Math.min(CELLS - 1, Math.max(0, Math.floor(x))), b = Math.min(CELLS - 1, Math.max(0, Math.floor(y))), p = x - a, q = y - b, o = (b + 1) * side + a + 1;
    return (v[o]! * (1 - p) + v[o + 1]! * p) * (1 - q) + (v[o + side]! * (1 - p) + v[o + side + 1]! * p) * q;
  };
  const height = (d: V3) => read(d, x => x.h) ?? (outside ??= groundHeight(w, cell.level))([...d]), broken = (d: V3) => data().rubble.length ? read(d, x => x.rubble) ?? matter(d).broken : 0;
  const matter = (d: V3) => {
    const at = faceOf([...d]);
    const x = Math.round((at.u + 1) * nodes), y = Math.round((at.v + 1) * nodes);
    const u = x - CELLS * i, v = y - CELLS * j;
    const here = face === at.face && u >= 0 && u <= CELLS && v >= 0 && v <= CELLS;
    const { rock, wet, broken, stoneCover } = here
      ? groundSample(w, face, cell.level, data(), u + 1, v + 1)
      : groundSample(w, at.face, cell.level, sheet(w, at.face, cell.level, x - 1, y - 1, 3, 3), 1, 1);
    const material = rock === 'basalt' ? ROCK : materialRow({ sub: [substance(rock), 0xffffffff, 0xffffffff, 0xffffffff], rough: ROCK.rough });
    return { material, wet, broken, stoneCover };
  };
  if (!land.planet || !wet(land.planet)) return { height, broken, matter };
  // Under the sea, or where fresh water covers a quarter of the place or more (LivingSheet.water).
  // The sheet keeps share and depth of fresh water in one number: 0 to 0.5 the share, on to 1 the root of the depth over DEEP_M.
  const depth = (d: V3) => { const h = height(d); if (h < 0) return -h; const v = read(d, x => (x as LivingSheet).water) ?? 0; return v <= 0.125 ? 0 : Math.max(0.05, DEEP_M * Math.max(0, 2 * v - 1) ** 2); };
  const globe = globeOf(land.planet, radiusM), cooler = lapse(land.planet), climate = (d: V3) => ({ kelvin: readAt(globe.warmth, A, [...d]) - cooler * Math.max(height(d), 0), rainMm: Math.max(readAt(globe.rain, A, [...d]), 0) * 1e3 / 365 });
  return { height, broken, matter, depth, climate, water: d => { const h = height(d); return h < 0 ? 0 : (read(d, x => (x as LivingSheet).water) ?? 0) > 0.125 ? h : null; } };
}
